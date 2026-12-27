import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { CreateRenewalDto } from './dto/create-renewal.dto';
import { AuditService } from '@/app/v1/security/audit.service';

interface EnrollmentQueryParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  batchId?: string;
  courseId?: string;
  studentId?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}


@Injectable()
export class EnrollmentService {
  private readonly logger = new Logger(EnrollmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) { }

  private async logActivity(
    activity: string,
    tenantId?: string,
    resourceId?: string,
  ) {
    await this.auditService.recordActivity({
      tenantId,
      activity,
      details: { resourceId },
    });
  }

  // ==========================================
  // 3.1 ENROLLMENTS LOGIC + VALIDATIONS
  // ==========================================
  async createEnrollment(user: AuthenticatedUser, dto: CreateEnrollmentDto) {
    const tenantId = user.tenantId;

    const existingEnrollment = await this.prisma.enrollment.findFirst({
      where: {
        studentId: dto.studentId,
        batchId: dto.batchId,
        status: 'ACTIVE',
      },
    });

    if (existingEnrollment) {
      throw new BadRequestException('Student is already actively enrolled');
    }

    const batch = await this.prisma.batch.findUnique({
      where: { id: dto.batchId },
      include: { course: { select: { id: true, name: true, fee: true } } },
    });

    if (!batch) {
      throw new NotFoundException(`Batch with ID ${dto.batchId} not found`);
    }

    const currentEnrolledCount = await this.prisma.enrollment.count({
      where: {
        batchId: dto.batchId,
        status: 'ACTIVE',
      },
    });

    if (currentEnrolledCount >= batch.capacity) {
      throw new BadRequestException(`Batch is full! Max limit of ${batch.capacity} reached.`);
    }

    // Resolve fee plan: use provided one, or find from course, or auto-create
    let resolvedFeePlanId = dto.feePlanId ?? null;
    if (!resolvedFeePlanId && batch.course) {
      const existingFeePlan = await this.prisma.feePlan.findFirst({
        where: { courseId: batch.course.id, isActive: true },
        orderBy: { createdAt: 'desc' },
      });
      if (existingFeePlan) {
        resolvedFeePlanId = existingFeePlan.id;
      } else if (batch.course.fee != null && Number(batch.course.fee) > 0) {
        const newFeePlan = await this.prisma.feePlan.create({
          data: {
            tenantId,
            courseId: batch.course.id,
            name: `${batch.course.name} - Default Fee`,
            feeType: 'ONE_TIME',
            totalAmount: batch.course.fee,
            currency: 'INR',
            installments: 1,
            isActive: true,
          },
        });
        resolvedFeePlanId = newFeePlan.id;
      }
    }

    const newEnrollment = await this.prisma.enrollment.create({
      data: {
        studentId: dto.studentId,
        batchId: dto.batchId,
        tenantId,
        feePlanId: resolvedFeePlanId,
        status: 'ACTIVE',
      },
    });
    await this.logActivity('ENROLLMENT_CREATED', tenantId, newEnrollment.id);

    // Always try to generate invoice if a fee plan exists
    if (resolvedFeePlanId) {
      try {
        await this.generateInvoiceForEnrollment(tenantId, newEnrollment, resolvedFeePlanId);
      } catch (err) {
        this.logger.error(`Failed to auto-generate invoice for enrollment ${newEnrollment.id}: ${(err as Error).message}`);
      }
    }

    return { message: 'Enrollment created successfully', data: newEnrollment };
  }

  private async generateInvoiceForEnrollment(
    tenantId: string,
    enrollment: { id: string; studentId: string; batchId: string },
    feePlanId: string,
  ) {
    const feePlan = await this.prisma.feePlan.findUnique({
      where: { id: feePlanId },
    });
    if (!feePlan) {
      this.logger.warn(`Fee plan ${feePlanId} not found for enrollment ${enrollment.id}`);
      return;
    }

    const billingConfig = await this.prisma.billingConfig.findUnique({
      where: { tenantId },
    });
    const dueDays = billingConfig?.paymentDueDays ?? 15;
    const prefix = billingConfig?.invoicePrefix ?? 'INV';

    const count = await this.prisma.invoice.count({ where: { tenantId } });
    const invoiceNumber = `${prefix}-${String(count + 1).padStart(5, '0')}`;
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + dueDays);

    await this.prisma.invoice.create({
      data: {
        tenantId,
        studentId: enrollment.studentId,
        invoiceNumber,
        description: `Fee for enrollment - ${feePlan.name}`,
        subtotal: feePlan.totalAmount,
        discount: new Prisma.Decimal(0),
        tax: new Prisma.Decimal(0),
        totalAmount: feePlan.totalAmount,
        currency: feePlan.currency,
        dueDate,
        status: 'SENT' as any,
      },
    });

    this.logger.log(`Auto-generated invoice ${invoiceNumber} for enrollment ${enrollment.id}`);
  }

  private async resolveFeePlanForEnrollment(enrollment: any) {
    if (enrollment.feePlanId && enrollment.feePlan) return enrollment;

    const courseId = enrollment.batch?.course?.id;
    if (!courseId) return enrollment;

    const feePlan = await this.prisma.feePlan.findFirst({
      where: { courseId, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, totalAmount: true, currency: true },
    });

    if (!feePlan) return enrollment;

    // Auto-link the enrollment to the fee plan
    await this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { feePlanId: feePlan.id },
    });

    return { ...enrollment, feePlanId: feePlan.id, feePlan };
  }

  async findAll(params?: EnrollmentQueryParams) {
    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 100;
    const skip = (page - 1) * pageSize;

    const where: any = {};

    if (params?.status) {
      where.status = params.status.toUpperCase();
    }
    if (params?.batchId) {
      where.batchId = params.batchId;
    }
    if (params?.courseId) {
      where.batch = { courseId: params.courseId };
    }
    if (params?.studentId) {
      where.studentId = params.studentId;
    }
    if (params?.search) {
      where.OR = [
        { student: { name: { contains: params.search, mode: 'insensitive' } } },
        { batch: { name: { contains: params.search, mode: 'insensitive' } } },
        { batch: { course: { name: { contains: params.search, mode: 'insensitive' } } } },
      ];
    }

    const orderBy: any = {};
    if (params?.sortBy) {
      orderBy[params.sortBy] = params.sortDir ?? 'asc';
    } else {
      orderBy.createdAt = 'desc';
    }

    let data = await this.prisma.enrollment.findMany({
      where,
      include: {
        student: { select: { id: true, name: true, email: true, phone: true } },
        batch: { select: { id: true, name: true, course: { select: { id: true, name: true } } } },
        feePlan: { select: { id: true, name: true, totalAmount: true, currency: true } },
      },
      skip,
      take: pageSize,
      orderBy,
    });

    // Resolve fee plans for enrollments that have none but batch has a course
    data = await Promise.all(data.map((e) => this.resolveFeePlanForEnrollment(e)));

    const total = await this.prisma.enrollment.count({ where });

    return {
      message: 'Enrollments retrieved',
      data: data ?? [],
      meta: { total, page, pageSize, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async findOne(id: string) {
    let enrollment = await this.prisma.enrollment.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, name: true, email: true, phone: true } },
        batch: { select: { id: true, name: true, course: { select: { id: true, name: true } } } },
        feePlan: { select: { id: true, name: true, totalAmount: true, currency: true } },
      },
    });
    if (!enrollment) throw new NotFoundException(`Enrollment ${id} not found`);

    enrollment = await this.resolveFeePlanForEnrollment(enrollment);

    return { message: 'Enrollment retrieved', data: enrollment };
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateEnrollmentDto) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Enrollment not found');

    const updateData: Prisma.EnrollmentUpdateInput = {};
    if (dto.batchId !== undefined) updateData.batch = { connect: { id: dto.batchId } };
    if (dto.feePlanId !== undefined) {
      updateData.feePlan = dto.feePlanId
        ? { connect: { id: dto.feePlanId } }
        : { disconnect: true };
    }

    // Auto-map fee from fee plan if feePlanId is set but fee is not explicitly provided
    if (dto.feePlanId) {
      const feePlan = await this.prisma.feePlan.findUnique({ where: { id: dto.feePlanId } });
      if (!feePlan) throw new NotFoundException(`Fee plan ${dto.feePlanId} not found`);
    }

    const data = await this.prisma.enrollment.update({
      where: { id },
      data: updateData,
      include: {
        student: { select: { id: true, name: true, email: true, phone: true } },
        batch: { select: { id: true, name: true, course: { select: { id: true, name: true } } } },
        feePlan: { select: { id: true, name: true, totalAmount: true, currency: true } },
      },
    });

    // Generate invoice if feePlanId was newly set or changed
    if (dto.feePlanId && dto.feePlanId !== existing.feePlanId) {
      try {
        await this.generateInvoiceForEnrollment(user.tenantId, data, dto.feePlanId);
      } catch (err) {
        this.logger.error(`Failed to auto-generate invoice on enrollment update ${id}: ${(err as Error).message}`);
      }
    }

    return { message: 'Enrollment updated successfully', data };
  }

  async pause(id: string) {
    await this.findOne(id);

    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: { status: 'PAUSED' },
    });

    await this.logActivity(
      'ENROLLMENT_PAUSED',
      enrollment.tenantId,
      enrollment.id,
    );

    return enrollment;
  }
  async resume(id: string) {
    await this.findOne(id);

    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: { status: 'ACTIVE' },
    });

    await this.logActivity(
      'ENROLLMENT_RESUMED',
      enrollment.tenantId,
      enrollment.id,
    );

    return enrollment;
  }

  async reactivate(id: string) {
    await this.findOne(id);

    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: { status: 'ACTIVE' },
    });

    await this.logActivity(
      'ENROLLMENT_REACTIVATED',
      enrollment.tenantId,
      enrollment.id,
    );

    return enrollment;
  }

  async cancel(id: string) {
    await this.findOne(id);

    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.logActivity(
      'ENROLLMENT_CANCELLED',
      enrollment.tenantId,
      enrollment.id,
    );

    return enrollment;
  }

  async initiateTransfer(id: string) {
    await this.findOne(id);

    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: { status: 'PAUSED' },
    });

    await this.logActivity(
      'TRANSFER_INITIATED',
      enrollment.tenantId,
      enrollment.id,
    );

    return enrollment;
  }

  // ==========================================
  // 3.2 TRANSFERS LOGIC
  async handleBatchTransfer(dto: CreateTransferDto) {
    const transfer = await this.prisma.transfer.create({
      data: {
        enrollmentId: dto.enrollmentId,
        tenantId: dto.tenantId,
        fromBatchId: dto.fromBatchId,
        toBatchId: dto.toBatchId,
        status: 'PENDING',
      },
    });

    await this.logActivity(
      'TRANSFER_CREATED',
      dto.tenantId,
      transfer.id,
    );

    return transfer;
  }

  async findAllTransfers() {
    return this.prisma.transfer.findMany();
  }

  async findTransferById(id: string) {
    const record = await this.prisma.transfer.findUnique({ where: { id } });
    if (!record) throw new NotFoundException(`Transfer record ${id} not found`);
    return record;
  }

  async approveTransfer(id: string) {
    const transfer = await this.findTransferById(id);

    await this.prisma.enrollment.update({
      where: { id: transfer.enrollmentId },
      data: { status: 'CANCELLED' },
    });

    const updatedTransfer = await this.prisma.transfer.update({
      where: { id },
      data: { status: 'APPROVED' },
    });

    await this.logActivity(
      'TRANSFER_APPROVED',
      transfer.tenantId,
      transfer.id,
    );

    return updatedTransfer;
  }

  async rejectTransfer(id: string) {
    const transfer = await this.findTransferById(id);

    await this.prisma.enrollment.update({
      where: { id: transfer.enrollmentId },
      data: { status: 'ACTIVE' },
    });

    const updatedTransfer = await this.prisma.transfer.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.logActivity(
      'TRANSFER_REJECTED',
      transfer.tenantId,
      transfer.id,
    );

    return updatedTransfer;
  }

  async cancelTransfer(id: string) {
    const transfer = await this.prisma.transfer.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.logActivity(
      'TRANSFER_CANCELLED',
      transfer.tenantId,
      transfer.id,
    );

    return transfer;
  }


  // ==========================================
  // 3.3 RENEWALS LOGIC
  // ==========================================
  async handleContractRenewal(dto: CreateRenewalDto) {
    const renewal = await this.prisma.renewal.create({
      data: {
        enrollmentId: dto.enrollmentId,
        tenantId: dto.tenantId,
        currentEndDate: new Date(dto.currentEndDate),
        extendedEndDate: new Date(dto.extendedEndDate),
        status: 'PENDING',
        notes: dto.notes,
      },
    });

    await this.logActivity(
      'RENEWAL_CREATED',
      dto.tenantId,
      renewal.id,
    );

    return renewal;
  }

  async findAllRenewals() {
    return this.prisma.renewal.findMany();
  }

  async findRenewalById(id: string) {
    const record = await this.prisma.renewal.findUnique({ where: { id } });
    if (!record) throw new NotFoundException(`Renewal record ${id} not found`);
    return record;
  }

  async approveRenewal(id: string) {
    const renewal = await this.prisma.renewal.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });

    await this.logActivity(
      'RENEWAL_APPROVED',
      renewal.tenantId,
      renewal.id,
    );

    return renewal;
  }

  async rejectRenewal(id: string) {
    const renewal = await this.prisma.renewal.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.logActivity(
      'RENEWAL_REJECTED',
      renewal.tenantId,
      renewal.id,
    );

    return renewal;
  }

  async cancelRenewal(id: string) {
    const renewal = await this.prisma.renewal.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.logActivity(
      'RENEWAL_CANCELLED',
      renewal.tenantId,
      renewal.id,
    );

    return renewal;
  }
}