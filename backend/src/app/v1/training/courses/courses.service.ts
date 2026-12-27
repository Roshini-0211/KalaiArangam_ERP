import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { CreateCourseDto, UpdateCourseDto, QueryCourseDto } from './dto/courses.dto';

@Injectable()
export class CoursesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateCourseDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const type = dto.type ?? 'SHORT_TERM';

    const createData: Record<string, unknown> = {
      tenantId: user.tenantId,
      name: dto.name,
      type,
      description: dto.description,
      startDate: type === 'SHORT_TERM' ? new Date(dto.startDate!) : null,
      endDate: type === 'SHORT_TERM' ? new Date(dto.endDate!) : null,
      fee: dto.fee,
    };

    if (dto.categoryId) {
      createData.categoryId = dto.categoryId;
    }

    const course = await this.prisma.course.create({
      data: createData as any,
      include: { category: true },
    });

    // Auto-create a FeePlan for this course if a fee is set
    if (course.fee != null && Number(course.fee) > 0) {
      await this.prisma.feePlan.create({
        data: {
          tenantId: user.tenantId,
          courseId: course.id,
          name: `${course.name} - Default Fee`,
          feeType: 'ONE_TIME',
          totalAmount: course.fee,
          currency: 'INR',
          installments: 1,
          isActive: true,
        },
      });
    }

    return { message: 'Course created successfully', data: course };
  }

  async findAll(user: AuthenticatedUser, query: QueryCourseDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    const where: Record<string, unknown> = {
      tenantId: user.tenantId,
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.status === 'active') {
      where.isActive = true;
    } else if (query.status === 'archived') {
      where.isActive = false;
    }

    const orderBy = query.sortBy
      ? { [query.sortBy]: query.sortDir === 'asc' ? 'asc' as const : 'desc' as const }
      : { createdAt: 'desc' as const };

    const [data, total] = await Promise.all([
      this.prisma.course.findMany({
        where,
        skip,
        take,
        orderBy,
        include: { category: true },
      }),
      this.prisma.course.count({ where }),
    ]);

    return paginate(data, total, page, pageSize);
  }

  async findOne(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const course = await this.prisma.course.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { category: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return { message: 'Course fetched successfully', data: course };
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateCourseDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const existing = await this.prisma.course.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { feePlans: { where: { isActive: true } } },
    });

    if (!existing) {
      throw new NotFoundException('Course not found');
    }

    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.startDate) data.startDate = new Date(dto.startDate);
    if (dto.endDate) data.endDate = new Date(dto.endDate);
    if (dto.fee !== undefined) data.fee = dto.fee;
    if (dto.categoryId !== undefined) data.categoryId = dto.categoryId;

    const type = dto.type ?? existing.type;
    if (type === 'LONG_TERM') {
      data.startDate = null;
      data.endDate = null;
    } else if (type === 'SHORT_TERM') {
      const startDate = dto.startDate ? new Date(dto.startDate) : existing.startDate;
      const endDate = dto.endDate ? new Date(dto.endDate) : existing.endDate;
      if (!startDate || !endDate) {
        throw new BadRequestException('Start date and end date are required for short-term courses');
      }
      if (startDate > endDate) {
        throw new BadRequestException('Start date cannot be after end date');
      }
    }

    const course = await this.prisma.course.update({
      where: { id },
      data,
      include: { category: true },
    });

    // Propagate fee changes to associated FeePlans
    if (dto.fee !== undefined) {
      const newFee = dto.fee;
      if (newFee != null && Number(newFee) > 0) {
        if (existing.feePlans.length > 0) {
          // Update all active fee plans for this course with the new amount
          await this.prisma.feePlan.updateMany({
            where: { courseId: id, isActive: true },
            data: { totalAmount: newFee },
          });
        } else {
          // Create a default fee plan if none exists
          await this.prisma.feePlan.create({
            data: {
              tenantId: user.tenantId,
              courseId: id,
              name: `${course.name} - Default Fee`,
              feeType: 'ONE_TIME',
              totalAmount: newFee,
              currency: 'INR',
              installments: 1,
              isActive: true,
            },
          });
        }
      } else {
        // Fee removed — deactivate all active fee plans for this course
        await this.prisma.feePlan.updateMany({
          where: { courseId: id, isActive: true },
          data: { isActive: false },
        });
      }
    }

    return { message: 'Course updated successfully', data: course };
  }

  async archive(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const existing = await this.prisma.course.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Course not found');
    }

    await this.prisma.course.update({
      where: { id },
      data: { isActive: false },
    });

    return { message: 'Course archived successfully' };
  }

  async restore(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const existing = await this.prisma.course.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Course not found');
    }

    await this.prisma.course.update({
      where: { id },
      data: { isActive: true },
    });

    return { message: 'Course restored successfully' };
  }

  async duplicate(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const original = await this.prisma.course.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { category: true },
    });

    if (!original) {
      throw new NotFoundException('Course not found');
    }

    const course = await this.prisma.course.create({
      data: {
        tenantId: user.tenantId,
        name: `${original.name} (Copy)`,
        type: original.type,
        description: original.description,
        startDate: original.startDate,
        endDate: original.endDate,
        fee: original.fee,
        categoryId: original.categoryId,
        isActive: true,
      },
      include: { category: true },
    });

    return { message: 'Course duplicated successfully', data: course };
  }

  async getCategories(user: AuthenticatedUser) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const categories = await this.prisma.courseCategory.findMany({
      where: { tenantId: user.tenantId, isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, name: true, description: true },
    });

    return { message: 'Categories fetched successfully', data: categories };
  }

  async stats(user: AuthenticatedUser) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const [total, active, totalBatches, categoriesCount] = await Promise.all([
      this.prisma.course.count({ where: { tenantId: user.tenantId } }),
      this.prisma.course.count({ where: { tenantId: user.tenantId, isActive: true } }),
      this.prisma.batch.count({ where: { tenantId: user.tenantId } }),
      this.prisma.courseCategory.count({ where: { tenantId: user.tenantId, isActive: true } }),
    ]);

    return {
      message: 'Course stats fetched successfully',
      data: { total, active, archived: total - active, totalBatches, categoriesCount },
    };
  }
}
