import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { AuditAction, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { env } from '@/config';
import { AuditService } from '@/app/v1/security/audit.service';
import { CreateStudentDto } from './dto/create-student.dto';

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateStudentDto) {
    const existing = await this.prisma.student.findFirst({
      where: { tenantId: user.tenantId, phone: dto.phone },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A student with this phone number already exists in your tenant');
    }

    const data = await this.prisma.student.create({
      data: {
        tenantId: user.tenantId,
        name: dto.name,
        phone: dto.phone,
        ...(dto.email ? { email: dto.email } : {}),
      },
    });

    await this.auditService.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: AuditAction.CREATE,
      entity: 'Student',
      entityId: data.id,
      newValues: { name: dto.name, phone: dto.phone, email: dto.email },
    });

    return { message: 'Student created successfully', data };
  }

  async inviteStudent(user: AuthenticatedUser, studentId: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const student = await this.prisma.student.findFirst({
      where: { id: studentId, tenantId: user.tenantId },
      include: {
        enrollments: {
          where: { status: 'ACTIVE' },
          include: { batch: { select: { branchId: true } } },
          take: 1,
        },
      },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }

    const identifier = student.email || student.phone;
    if (!identifier) {
      throw new BadRequestException('Student must have an email or phone to be invited');
    }

    const existingUser = student.email
      ? await this.prisma.user.findFirst({
          where: { OR: [{ email: student.email }, { phone: student.phone }] },
        })
      : await this.prisma.user.findFirst({
          where: { phone: student.phone },
        });

    if (existingUser) {
      throw new ConflictException(
        existingUser.role === UserRole.STUDENT
          ? 'Student already has a login account'
          : 'A user with this email or phone already exists',
      );
    }

    const defaultPassword = randomBytes(8).toString('hex');
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    const verificationToken = randomBytes(32).toString('hex');

    const newUser = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          tenantId: user.tenantId,
          email: student.email || `${student.phone}@student.local`,
          passwordHash,
          name: student.name,
          phone: student.phone,
          role: UserRole.STUDENT,
          status: UserStatus.PENDING,
          verificationToken,
          verificationTokenExpiresAt: new Date(Date.now() + 86400000 * 7),
          passwordSet: false,
        },
      });

      const branchId = student.enrollments[0]?.batch?.branchId;
      if (branchId) {
        await tx.userBranch.create({
          data: { userId: created.id, branchId, isPrimary: true },
        });
      }

      return created;
    });

    const inviteLink = `${env.APP_URL || 'http://localhost:3000'}/auth/set-password?token=${verificationToken}`;

    await this.auditService.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: AuditAction.INVITATION,
      entity: 'Student',
      entityId: studentId,
      newValues: { userId: newUser.id, email: newUser.email },
    });

    return {
      message: 'Student invited successfully',
      data: {
        userId: newUser.id,
        email: newUser.email,
        status: newUser.status,
        inviteLink,
      },
    };
  }

  async findAll(
    user: AuthenticatedUser,
    query: { search?: string; branchId?: string; page?: number; pageSize?: number },
  ) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    // ── Query Student records ──
    const studentWhere: Record<string, unknown> = { tenantId: user.tenantId };

    if (query.search) {
      studentWhere.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.branchId) {
      studentWhere.enrollments = {
        some: {
          batch: {
            branchId: query.branchId,
          },
        },
      };
    }

    const [students, studentTotal] = await Promise.all([
      this.prisma.student.findMany({
        where: studentWhere,
        orderBy: { name: 'asc' },
        include: {
          enrollments: {
            include: {
              batch: {
                select: {
                  id: true,
                  name: true,
                  branchId: true,
                  branch: { select: { id: true, name: true } },
                  course: { select: { id: true, name: true, code: true } },
                },
              },
              feePlan: { select: { id: true, name: true, feeType: true, totalAmount: true } },
            },
          },
        },
      }),
      this.prisma.student.count({ where: studentWhere }),
    ]);

    // ── Also query User records with role STUDENT ──
    const userWhere: Record<string, unknown> = {
      tenantId: user.tenantId,
      role: 'STUDENT' as UserRole,
    };

    if (query.search) {
      userWhere.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.branchId) {
      userWhere.userBranches = {
        some: {
          branchId: query.branchId,
        },
      };
    }

    const studentUsers = await this.prisma.user.findMany({
      where: userWhere,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        status: true,
        createdAt: true,
        userBranches: {
          select: {
            branchId: true,
            isPrimary: true,
            branch: { select: { id: true, name: true } },
          },
        },
      },
    });

    // Deduplicate: skip users who already have a matching Student record (matched by phone)
    const studentPhones = new Set(students.map((s) => s.phone));
    const extraUsers = studentUsers.filter((u) => !u.phone || !studentPhones.has(u.phone));

    // Map User records to Student-like objects
    const mappedUsers = extraUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone ?? '',
      dateOfBirth: null,
      gender: null,
      parentName: null,
      parentPhone: null,
      address: null,
      city: null,
      state: null,
      pincode: null,
      photoUrl: u.avatarUrl,
      medicalNotes: null,
      isActive: u.status === 'ACTIVE',
      joinedAt: u.createdAt,
      createdAt: u.createdAt,
      enrollments: u.userBranches.length > 0
        ? u.userBranches.map((ub) => ({
            id: '',
            batchId: '',
            status: 'ACTIVE' as const,
            enrolledAt: u.createdAt.toISOString(),
            batch: {
              id: '',
              name: '',
              branchId: ub.branchId,
              branch: ub.branch
                ? { id: ub.branch.id, name: ub.branch.name }
                : null,
              course: null,
            },
            feePlan: null,
          }))
        : [],
    }));

    // Combine, sort by name, and paginate in memory
    const combined = [...students, ...mappedUsers];
    combined.sort((a, b) => a.name.localeCompare(b.name));

    const total = studentTotal + extraUsers.length;
    const paginatedData = combined.slice(skip, skip + take);

    return paginate(paginatedData, total, page, pageSize);
  }

  async findOne(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    // Try Student table first
    let student = await this.prisma.student.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        enrollments: {
          include: {
            batch: {
              select: {
                id: true,
                name: true,
                status: true,
                branchId: true,
                branch: { select: { id: true, name: true } },
                course: { select: { id: true, name: true, code: true } },
              },
            },
            feePlan: { select: { id: true, name: true, feeType: true, totalAmount: true } },
          },
        },
        progress: {
          orderBy: { assessedAt: 'desc' },
          take: 10,
          include: {
            batch: { select: { id: true, name: true } },
            trainer: { select: { id: true, name: true } },
          },
        },
        attendance: {
          orderBy: { session: { date: 'desc' } },
          take: 20,
          include: {
            session: {
              select: { id: true, date: true, batchId: true },
            },
          },
        },
        invoices: {
          orderBy: { issueDate: 'desc' },
          take: 10,
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            issueDate: true,
            dueDate: true,
            paidAt: true,
          },
        },
      },
    });

    // If not found in Student table, try User table (for users with STUDENT role)
    if (!student) {
      const userRecord = await this.prisma.user.findFirst({
        where: { id, tenantId: user.tenantId, role: UserRole.STUDENT },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatarUrl: true,
          status: true,
          createdAt: true,
          userBranches: {
            select: {
              branchId: true,
              isPrimary: true,
              branch: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (!userRecord) throw new NotFoundException('Student not found');

      return {
        message: 'Student retrieved successfully',
        data: {
          id: userRecord.id,
          name: userRecord.name,
          email: userRecord.email,
          phone: userRecord.phone ?? '',
          dateOfBirth: null,
          gender: null,
          parentName: null,
          parentPhone: null,
          address: null,
          city: null,
          state: null,
          pincode: null,
          photoUrl: userRecord.avatarUrl,
          medicalNotes: null,
          isActive: userRecord.status === 'ACTIVE',
          joinedAt: userRecord.createdAt,
          createdAt: userRecord.createdAt,
          enrollments: userRecord.userBranches.length > 0
            ? userRecord.userBranches.map((ub) => ({
                id: '',
                batchId: '',
                status: 'ACTIVE' as const,
                enrolledAt: userRecord.createdAt.toISOString(),
                batch: {
                  id: '',
                  name: '',
                  status: undefined,
                  branchId: ub.branchId,
                  branch: ub.branch
                    ? { id: ub.branch.id, name: ub.branch.name }
                    : null,
                  course: null,
                },
                feePlan: null,
              }))
            : [],
          progress: [],
          attendance: [],
          invoices: [],
          attendanceSummary: { total: 0, present: 0, absent: 0, rate: 0 },
        },
      };
    }

    // Calculate attendance summary
    const totalAttendance = student.attendance.length;
    const presentCount = student.attendance.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
    const attendanceRate = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 0;

    return {
      message: 'Student retrieved successfully',
      data: {
        ...student,
        attendanceSummary: {
          total: totalAttendance,
          present: presentCount,
          absent: totalAttendance - presentCount,
          rate: attendanceRate,
        },
      },
    };
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: {
      name?: string;
      email?: string;
      phone?: string;
      dateOfBirth?: string;
      gender?: string;
      parentName?: string;
      parentPhone?: string;
      address?: string;
      city?: string;
      state?: string;
      pincode?: string;
      medicalNotes?: string;
      isActive?: boolean;
    },
  ) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const existing = await this.prisma.student.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) throw new NotFoundException('Student not found');

    const updateData: Record<string, unknown> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.email !== undefined) updateData.email = dto.email;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.dateOfBirth !== undefined) updateData.dateOfBirth = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    if (dto.gender !== undefined) updateData.gender = dto.gender || null;
    if (dto.parentName !== undefined) updateData.parentName = dto.parentName;
    if (dto.parentPhone !== undefined) updateData.parentPhone = dto.parentPhone;
    if (dto.address !== undefined) updateData.address = dto.address;
    if (dto.city !== undefined) updateData.city = dto.city;
    if (dto.state !== undefined) updateData.state = dto.state;
    if (dto.pincode !== undefined) updateData.pincode = dto.pincode;
    if (dto.medicalNotes !== undefined) updateData.medicalNotes = dto.medicalNotes;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    const data = await this.prisma.student.update({
      where: { id },
      data: updateData,
    });

    await this.auditService.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: AuditAction.UPDATE,
      entity: 'Student',
      entityId: id,
      oldValues: existing,
      newValues: data,
    });

    return { message: 'Student updated successfully', data };
  }
}
