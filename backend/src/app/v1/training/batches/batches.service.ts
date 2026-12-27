import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { AssignTrainerDto, BulkEnrollStudentDto, CreateBatchDto, CreateBatchScheduleDto, DuplicateBatchDto, EnrollStudentDto, GenerateSessionsDto, QueryBatchDto, RemoveTrainerDto, UpdateBatchDto, UpdateBatchScheduleDto, UpdateBatchStatusDto } from './dto/batches.dto';
import { DayOfWeek } from '@prisma/client';

@Injectable()
export class BatchesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateBatchDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { schedules, ...batchData } = dto;

    const batch = await this.prisma.batch.create({
      data: {
        tenantId: user.tenantId,
        name: batchData.name,
        code: batchData.code,
        courseId: batchData.courseId,
        branchId: batchData.branchId,
        capacity: batchData.capacity ?? 30,
        startDate: batchData.startDate ? new Date(batchData.startDate) : null,
        endDate: batchData.endDate ? new Date(batchData.endDate) : null,
        ...(schedules && schedules.length > 0
          ? { schedules: { create: schedules.map((s) => ({ dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, room: s.room })) } }
          : {}),
      },
      include: { schedules: true },
    });

    return { message: 'Batch created successfully', data: batch };
  }

  async findAll(user: AuthenticatedUser, query: QueryBatchDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    const where: Record<string, unknown> = { tenantId: user.tenantId };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.status) where.status = query.status;
    if (query.courseId) where.courseId = query.courseId;
    if (query.branchId) where.branchId = query.branchId;

    const orderBy = query.sortBy
      ? { [query.sortBy]: query.sortDir === 'asc' ? 'asc' as const : 'desc' as const }
      : { createdAt: 'desc' as const };

    const [data, total] = await Promise.all([
      this.prisma.batch.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          _count: { select: { enrollments: true, trainers: true, sessions: true } },
        },
      }),
      this.prisma.batch.count({ where }),
    ]);

    return paginate(data, total, page, pageSize);
  }

  async statistics(user: AuthenticatedUser) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const all = await this.prisma.batch.findMany({
      where: { tenantId: user.tenantId },
      select: { status: true, capacity: true, enrolled: true },
    });

    const statusCounts: Record<string, number> = {};
    let totalCapacity = 0;
    let totalEnrolled = 0;

    for (const b of all) {
      statusCounts[b.status] = (statusCounts[b.status] ?? 0) + 1;
      totalCapacity += b.capacity;
      totalEnrolled += (b.enrolled ?? 0);
    }

    return {
      message: 'Statistics retrieved successfully',
      data: {
        total: all.length,
        statusCounts,
        totalCapacity,
        totalEnrolled,
        enrollmentRate: totalCapacity > 0 ? Math.round((totalEnrolled / totalCapacity) * 100) : 0,
      },
    };
  }

  async findOne(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        trainers: { include: { trainer: { select: { id: true, name: true, email: true } } } },
        schedules: true,
        _count: { select: { enrollments: true, sessions: true, tasks: true } },
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    return { message: 'Batch retrieved successfully', data: batch };
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateBatchDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const updated = await this.prisma.batch.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.courseId !== undefined && { courseId: dto.courseId }),
        ...(dto.branchId !== undefined && { branchId: dto.branchId }),
        ...(dto.capacity !== undefined && { capacity: dto.capacity }),
        ...(dto.startDate !== undefined && { startDate: dto.startDate ? new Date(dto.startDate) : null }),
        ...(dto.endDate !== undefined && { endDate: dto.endDate ? new Date(dto.endDate) : null }),
      },
    });

    return { message: 'Batch updated successfully', data: updated };
  }

  async updateStatus(user: AuthenticatedUser, id: string, dto: UpdateBatchStatusDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const updated = await this.prisma.batch.update({
      where: { id },
      data: { status: dto.status },
    });

    return { message: 'Batch status updated successfully', data: updated };
  }

  async archive(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const updated = await this.prisma.batch.update({
      where: { id },
      data: { isActive: false },
    });

    return { message: 'Batch archived successfully', data: updated };
  }

  async restore(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const updated = await this.prisma.batch.update({
      where: { id },
      data: { isActive: true },
    });

    return { message: 'Batch restored successfully', data: updated };
  }

  async duplicate(user: AuthenticatedUser, id: string, dto: DuplicateBatchDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const source = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { schedules: true },
    });

    if (!source) {
      throw new NotFoundException('Batch not found');
    }

    const batch = await this.prisma.batch.create({
      data: {
        tenantId: user.tenantId,
        name: dto.name,
        code: source.code ? `${source.code}-copy` : undefined,
        courseId: source.courseId,
        branchId: source.branchId,
        capacity: source.capacity,
        startDate: source.startDate,
        endDate: source.endDate,
        schedules: {
          create: source.schedules.map((s) => ({
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            room: s.room,
          })),
        },
      },
      include: { schedules: true },
    });

    return { message: 'Batch duplicated successfully', data: batch };
  }

  async assignTrainer(user: AuthenticatedUser, id: string, dto: AssignTrainerDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const trainer = await this.prisma.user.findFirst({
      where: { id: dto.trainerId, tenantId: user.tenantId, role: 'STAFF' },
    });

    if (!trainer) {
      throw new NotFoundException('Trainer not found');
    }

    const result = await this.prisma.batchTrainer.upsert({
      where: { batchId_trainerId: { batchId: id, trainerId: dto.trainerId } },
      create: {
        batchId: id,
        trainerId: dto.trainerId,
        isPrimary: dto.isPrimary ?? false,
      },
      update: {
        isPrimary: dto.isPrimary,
      },
      include: {
        trainer: { select: { id: true, name: true, email: true } },
      },
    });

    return { message: 'Trainer assigned successfully', data: result };
  }

  async removeTrainer(user: AuthenticatedUser, id: string, dto: RemoveTrainerDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const existing = await this.prisma.batchTrainer.findUnique({
      where: { batchId_trainerId: { batchId: id, trainerId: dto.trainerId } },
    });

    if (!existing) {
      throw new NotFoundException('Trainer assignment not found');
    }

    await this.prisma.batchTrainer.delete({
      where: { batchId_trainerId: { batchId: id, trainerId: dto.trainerId } },
    });

    return { message: 'Trainer removed from batch successfully' };
  }

  async findStudents(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: { batchId: id },
      include: {
        student: true,
      },
      orderBy: { enrolledAt: 'desc' },
    });

    return { message: 'Students retrieved successfully', data: enrollments };
  }

  async findSchedules(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const schedules = await this.prisma.batchSchedule.findMany({
      where: { batchId: id },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });

    return { message: 'Schedules retrieved successfully', data: schedules };
  }

  async findAttendance(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const sessions = await this.prisma.attendanceSession.findMany({
      where: { batchId: id, tenantId: user.tenantId },
      include: {
        records: true,
        classSession: { select: { id: true, topic: true, date: true, startTime: true, endTime: true } },
      },
      orderBy: { date: 'desc' },
    });

    return { message: 'Attendance records retrieved successfully', data: sessions };
  }

  async findProgress(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const progress = await this.prisma.studentProgress.findMany({
      where: { batchId: id },
      include: {
        student: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { assessedAt: 'desc' },
    });

    return { message: 'Progress records retrieved successfully', data: progress };
  }

  async findWaitlist(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const waitlist = await this.prisma.enrollment.findMany({
      where: { batchId: id, status: 'WAITING' },
      include: { student: true },
      orderBy: [{ waitlistPosition: 'asc' }, { enrolledAt: 'asc' }],
    });

    return { message: 'Waitlist retrieved successfully', data: waitlist };
  }

  async createSchedule(user: AuthenticatedUser, id: string, dto: CreateBatchScheduleDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const schedule = await this.prisma.batchSchedule.create({
      data: {
        batchId: id,
        dayOfWeek: dto.dayOfWeek,
        startTime: dto.startTime,
        endTime: dto.endTime,
        room: dto.room,
      },
    });

    return { message: 'Schedule added successfully', data: schedule };
  }

  async updateSchedule(user: AuthenticatedUser, batchId: string, scheduleId: string, dto: UpdateBatchScheduleDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id: batchId, tenantId: user.tenantId },
    });
    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const existing = await this.prisma.batchSchedule.findFirst({
      where: { id: scheduleId, batchId },
    });
    if (!existing) {
      throw new NotFoundException('Schedule not found');
    }

    const schedule = await this.prisma.batchSchedule.update({
      where: { id: scheduleId },
      data: {
        ...(dto.dayOfWeek !== undefined && { dayOfWeek: dto.dayOfWeek }),
        ...(dto.startTime !== undefined && { startTime: dto.startTime }),
        ...(dto.endTime !== undefined && { endTime: dto.endTime }),
        ...(dto.room !== undefined && { room: dto.room }),
      },
    });

    return { message: 'Schedule updated successfully', data: schedule };
  }

  async removeSchedule(user: AuthenticatedUser, batchId: string, scheduleId: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id: batchId, tenantId: user.tenantId },
    });
    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const existing = await this.prisma.batchSchedule.findFirst({
      where: { id: scheduleId, batchId },
    });
    if (!existing) {
      throw new NotFoundException('Schedule not found');
    }

    await this.prisma.batchSchedule.delete({
      where: { id: scheduleId },
    });

    return { message: 'Schedule removed successfully' };
  }

  async generateSessions(user: AuthenticatedUser, id: string, dto: GenerateSessionsDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { schedules: { where: { isActive: true } } },
    });
    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    if (batch.schedules.length === 0) {
      throw new BadRequestException('No active schedules defined for this batch');
    }

    const dayMap: Record<number, DayOfWeek> = {
      0: 'SUNDAY', 1: 'MONDAY', 2: 'TUESDAY', 3: 'WEDNESDAY',
      4: 'THURSDAY', 5: 'FRIDAY', 6: 'SATURDAY',
    };

    const startDate = new Date(dto.dateFrom);
    const endDate = new Date(dto.dateTo);

    const existingSessions = await this.prisma.classSession.findMany({
      where: {
        batchId: id,
        date: { gte: startDate, lte: endDate },
      },
      select: { date: true, startTime: true },
    });

    const existingKeys = new Set(
      existingSessions.map((s) => {
        const dStr = s.date instanceof Date ? s.date.toISOString().slice(0, 10) : new Date(s.date).toISOString().slice(0, 10);
        return `${dStr}_${s.startTime}`;
      })
    );

    const sessionsToCreate: Array<{ batchId: string; date: Date; startTime: string; endTime: string }> = [];
    const created: Array<{ date: string; startTime: string; endTime: string }> = [];

    for (const schedule of batch.schedules) {
      const current = new Date(startDate);
      while (current <= endDate) {
        const dayOfWeekNum = current.getUTCDay();
        if (dayMap[dayOfWeekNum] === schedule.dayOfWeek) {
          const currentDateStr = current.toISOString().slice(0, 10);
          const key = `${currentDateStr}_${schedule.startTime}`;
          if (!existingKeys.has(key)) {
            sessionsToCreate.push({
              batchId: id,
              date: new Date(current),
              startTime: schedule.startTime,
              endTime: schedule.endTime,
            });
            created.push({
              date: currentDateStr,
              startTime: schedule.startTime,
              endTime: schedule.endTime,
            });
            existingKeys.add(key);
          }
        }
        current.setUTCDate(current.getUTCDate() + 1);
      }
    }

    if (sessionsToCreate.length > 0) {
      await this.prisma.classSession.createMany({
        data: sessionsToCreate,
      });
    }

    return { message: `Generated ${created.length} session(s)`, data: created };
  }

  async capacity(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const batch = await this.prisma.batch.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const [enrolled, waitlistCount] = await Promise.all([
      this.prisma.enrollment.count({ where: { batchId: id, status: 'ACTIVE' } }),
      this.prisma.enrollment.count({ where: { batchId: id, status: 'WAITING' } }),
    ]);

    return {
      message: 'Capacity retrieved successfully',
      data: {
        capacity: batch.capacity,
        enrolled,
        available: Math.max(0, batch.capacity - enrolled),
        waitlistCount,
      },
    };
  }

  async enrollStudent(user: AuthenticatedUser, batchId: string, dto: EnrollStudentDto) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');

    const result = await this.prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findFirst({
        where: { id: batchId, tenantId: user.tenantId! },
      });
      if (!batch) throw new NotFoundException('Batch not found');

      let studentId = dto.studentId;

      if (!studentId) {
        if (!dto.name || !dto.phone) {
          throw new BadRequestException('Provide studentId or name + phone to create a new student');
        }

        const existingStudent = await tx.student.findFirst({
          where: { tenantId: user.tenantId!, phone: dto.phone },
        });

        if (existingStudent) {
          studentId = existingStudent.id;
        } else {
          const newStudent = await tx.student.create({
            data: {
              tenantId: user.tenantId!,
              name: dto.name,
              phone: dto.phone,
              ...(dto.email ? { email: dto.email } : {}),
            },
          });
          studentId = newStudent.id;
        }
      } else {
        await this.ensureStudentRecord(tx, studentId, user.tenantId!);
      }

      const existingEnrollment = await tx.enrollment.findUnique({
        where: { studentId_batchId: { studentId, batchId } },
      });

      if (existingEnrollment) {
        if (existingEnrollment.status === 'ACTIVE') {
          throw new ConflictException('Student is already enrolled in this batch');
        }
        if (existingEnrollment.status === 'CANCELLED' || existingEnrollment.status === 'DROPPED') {
          const updated = await tx.enrollment.update({
            where: { id: existingEnrollment.id },
            data: { status: 'ACTIVE', enrolledAt: new Date() },
          });
          await tx.batch.update({
            where: { id: batchId },
            data: { enrolled: { increment: 1 } },
          });
          return { message: 'Student re-enrolled successfully', data: updated };
        }
      }

      const enrollment = await tx.enrollment.create({
        data: {
          tenantId: user.tenantId!,
          studentId,
          batchId,
          status: 'ACTIVE',
          enrolledAt: new Date(),
        },
        include: {
          student: { select: { id: true, name: true, phone: true, email: true } },
          batch: { select: { id: true, name: true } },
        },
      });

      await tx.batch.update({
        where: { id: batchId },
        data: { enrolled: { increment: 1 } },
      });

      return { message: 'Student enrolled successfully', data: enrollment };
    });

    return result;
  }

  private async ensureStudentRecord(tx: any, studentId: string, tenantId: string): Promise<{ name: string }> {
    const existing = await tx.student.findUnique({ where: { id: studentId }, select: { id: true, name: true } });
    if (existing) return existing;

    const user = await tx.user.findFirst({
      where: { id: studentId, role: 'STUDENT' },
      select: { name: true, phone: true, email: true },
    });
    if (!user) throw new NotFoundException(`Student with id ${studentId} not found`);

    await tx.student.create({
      data: {
        id: studentId,
        tenantId,
        name: user.name,
        phone: user.phone || '',
        email: user.email,
      },
    });
    return { name: user.name };
  }

  async bulkEnroll(user: AuthenticatedUser, batchId: string, dto: BulkEnrollStudentDto) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');

    const batch = await this.prisma.batch.findFirst({
      where: { id: batchId, tenantId: user.tenantId },
    });
    if (!batch) throw new NotFoundException('Batch not found');

    const results = await this.prisma.$transaction(async (tx) => {
      const enrolled: Array<{ studentId: string; name: string; status: string }> = [];
      const skipped: Array<{ studentId: string; reason: string }> = [];

      for (const studentId of dto.studentIds) {
        const existing = await tx.enrollment.findUnique({
          where: { studentId_batchId: { studentId, batchId } },
        });
        if (existing) {
          if (existing.status === 'ACTIVE') {
            skipped.push({ studentId, reason: 'Already active' });
            continue;
          }
          if (existing.status === 'CANCELLED' || existing.status === 'DROPPED') {
            await tx.enrollment.update({
              where: { id: existing.id },
              data: { status: 'ACTIVE', enrolledAt: new Date() },
            });
            enrolled.push({ studentId, name: '', status: 'RE_ENROLLED' });
            continue;
          }
        }

        const student = await this.ensureStudentRecord(tx, studentId, user.tenantId!);
        await tx.enrollment.create({
          data: {
            tenantId: user.tenantId!,
            studentId,
            batchId,
            status: 'ACTIVE',
            enrolledAt: new Date(),
          },
        });
        enrolled.push({ studentId, name: student.name, status: 'ENROLLED' });
      }

      if (enrolled.length > 0) {
        await tx.batch.update({
          where: { id: batchId },
          data: { enrolled: { increment: enrolled.length } },
        });
      }

      return { enrolled, skipped };
    });

    return {
      message: `${results.enrolled.length} student(s) enrolled, ${results.skipped.length} skipped`,
      data: results,
    };
  }

  async removeStudent(user: AuthenticatedUser, batchId: string, studentId: string) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');

    const result = await this.prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.findUnique({
        where: { studentId_batchId: { studentId, batchId } },
      });
      if (!enrollment) throw new NotFoundException('Enrollment not found');

      if (enrollment.status === 'ACTIVE') {
        await tx.enrollment.update({
          where: { id: enrollment.id },
          data: { status: 'CANCELLED' },
        });

        await tx.batch.update({
          where: { id: batchId },
          data: { enrolled: { decrement: 1 } },
        });
      }

      return { message: 'Student removed from batch successfully' };
    });

    return result;
  }
}
