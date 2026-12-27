import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { paginationArgs } from '@/common/utils';
import { CreateFeePlanDto } from './dto/create-fee-plan.dto';
import { UpdateFeePlanDto } from './dto/update-fee-plan.dto';

@Injectable()
export class FeePlanService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateFeePlanDto) {
    return this.prisma.feePlan.create({
      data: {
        tenantId: dto.tenantId,
        courseId: dto.courseId,
        name: dto.name,
        template: dto.template,
        imageUrl: dto.imageUrl,
        pdfUrl: dto.pdfUrl,
        description: dto.description,
        features: dto.features as Prisma.InputJsonValue | undefined,
        benefits: dto.benefits ?? [],
        hookWords: dto.hookWords ?? [],
        highlightFields: dto.highlightFields as Prisma.InputJsonValue | undefined,
        feeType: dto.feeType as any,
        totalAmount: dto.totalAmount,
        currency: dto.currency ?? 'INR',
        installments: dto.installments ?? 1,
        durationMonths: dto.durationMonths,
        isPublic: dto.isPublic ?? false,
        greeting: dto.greeting,
      },
      include: {
        course: { select: { id: true, name: true } },
      },
    });
  }

  async findAll(query: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    courseId?: string;
    sortBy?: string;
    sortDir?: string;
  }) {
    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);
    const where: any = {};

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { course: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    if (query.status === 'active') where.isActive = true;
    if (query.status === 'inactive') where.isActive = false;
    if (query.courseId) where.courseId = query.courseId;

    const orderBy: any = {};
    if (query.sortBy) {
      orderBy[query.sortBy] = query.sortDir ?? 'desc';
    } else {
      orderBy.createdAt = 'desc';
    }

    const [data, total] = await Promise.all([
      this.prisma.feePlan.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          course: { select: { id: true, name: true } },
          _count: { select: { enrollments: true } },
        },
      }),
      this.prisma.feePlan.count({ where }),
    ]);

    const items = data.map((fp) => ({
      id: fp.id,
      tenantId: fp.tenantId,
      branchId: null,
      planName: fp.name,
      template: fp.template,
      imageUrl: fp.imageUrl,
      pdfUrl: fp.pdfUrl,
      courseId: fp.courseId,
      courseName: fp.course?.name ?? '',
      description: fp.description,
      features: fp.features,
      benefits: fp.benefits,
      hookWords: fp.hookWords,
      highlightFields: fp.highlightFields,
      feeType: fp.feeType,
      totalAmount: Number(fp.totalAmount),
      currency: fp.currency,
      installments: fp.installments,
      durationMonths: fp.durationMonths,
      status: fp.isActive ? 'active' : 'inactive',
      isPublic: fp.isPublic,
      greeting: fp.greeting,
      studentsAssigned: fp._count.enrollments,
      createdAt: fp.createdAt,
      updatedAt: fp.updatedAt,
    }));

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  }

  async findOne(id: string) {
    const fp = await this.prisma.feePlan.findUnique({
      where: { id },
      include: {
        course: { select: { id: true, name: true } },
        _count: { select: { enrollments: true } },
      },
    });

    if (!fp) throw new NotFoundException('Fee plan not found');

    return {
      id: fp.id,
      tenantId: fp.tenantId,
      branchId: null,
      planName: fp.name,
      template: fp.template,
      imageUrl: fp.imageUrl,
      pdfUrl: fp.pdfUrl,
      courseId: fp.courseId,
      courseName: fp.course?.name ?? '',
      description: fp.description,
      features: fp.features,
      benefits: fp.benefits,
      hookWords: fp.hookWords,
      highlightFields: fp.highlightFields,
      feeType: fp.feeType,
      totalAmount: Number(fp.totalAmount),
      currency: fp.currency,
      installments: fp.installments,
      durationMonths: fp.durationMonths,
      status: fp.isActive ? 'active' : 'inactive',
      isPublic: fp.isPublic,
      greeting: fp.greeting,
      studentsAssigned: fp._count.enrollments,
      createdAt: fp.createdAt,
      updatedAt: fp.updatedAt,
    };
  }

  async update(id: string, dto: UpdateFeePlanDto) {
    const data: Prisma.FeePlanUpdateInput = {};
    if (dto.courseId !== undefined) data.course = dto.courseId ? { connect: { id: dto.courseId } } : { disconnect: true };
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.template !== undefined) data.template = dto.template;
    if (dto.imageUrl !== undefined) data.imageUrl = dto.imageUrl;
    if (dto.pdfUrl !== undefined) data.pdfUrl = dto.pdfUrl;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.features !== undefined) data.features = dto.features as Prisma.InputJsonValue;
    if (dto.benefits !== undefined) data.benefits = dto.benefits;
    if (dto.hookWords !== undefined) data.hookWords = dto.hookWords;
    if (dto.highlightFields !== undefined) data.highlightFields = dto.highlightFields as Prisma.InputJsonValue;
    if (dto.feeType !== undefined) data.feeType = dto.feeType as any;
    if (dto.totalAmount !== undefined) data.totalAmount = dto.totalAmount;
    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.installments !== undefined) data.installments = dto.installments;
    if (dto.durationMonths !== undefined) data.durationMonths = dto.durationMonths;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.isPublic !== undefined) data.isPublic = dto.isPublic;
    if (dto.greeting !== undefined) data.greeting = dto.greeting;

    return this.prisma.feePlan.update({
      where: { id },
      data,
    });
  }

  async archive(id: string) {
    return this.prisma.feePlan.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async restore(id: string) {
    return this.prisma.feePlan.update({
      where: { id },
      data: { isActive: true },
    });
  }

  async duplicate(id: string) {
    const feePlan = await this.prisma.feePlan.findUnique({
      where: { id },
    });

    if (!feePlan) {
      throw new NotFoundException('Fee plan not found');
    }

    return this.prisma.feePlan.create({
      data: {
        tenantId: feePlan.tenantId,
        courseId: feePlan.courseId,
        name: feePlan.name + ' Copy',
        template: feePlan.template,
        imageUrl: feePlan.imageUrl,
        pdfUrl: feePlan.pdfUrl,
        description: feePlan.description,
        features: feePlan.features as Prisma.InputJsonValue | undefined,
        benefits: feePlan.benefits,
        hookWords: feePlan.hookWords,
        highlightFields: feePlan.highlightFields as Prisma.InputJsonValue | undefined,
        feeType: feePlan.feeType,
        totalAmount: feePlan.totalAmount,
        currency: feePlan.currency,
        installments: feePlan.installments,
        durationMonths: feePlan.durationMonths,
        isPublic: false,
        greeting: feePlan.greeting,
      },
    });
  }

  async togglePublic(id: string, isPublic: boolean) {
    return this.prisma.feePlan.update({
      where: { id },
      data: { isPublic },
    });
  }

  async remove(id: string) {
    return this.prisma.feePlan.delete({ where: { id } });
  }
}
