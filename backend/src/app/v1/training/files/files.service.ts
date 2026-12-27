import { Injectable, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { CreateFileDto, QueryFileDto } from './dto/files.dto';

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, file: Express.Multer.File, dto: CreateFileDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const record = await this.prisma.trainingFile.create({
      data: {
        tenantId: user.tenantId,
        originalName: file.originalname,
        storagePath: file.path,
        mimeType: file.mimetype,
        size: file.size,
        category: dto.category || null,
        uploadedBy: user.id,
      },
    });

    return { message: 'File uploaded successfully', data: record };
  }

  async findAll(user: AuthenticatedUser, query: QueryFileDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    const where: Record<string, unknown> = { tenantId: user.tenantId };

    if (query.category) where.category = query.category;
    if (query.isArchived !== undefined) where.isArchived = query.isArchived;

    if (query.search) {
      where.OR = [
        { originalName: { contains: query.search, mode: 'insensitive' } },
        { category: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.trainingFile.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.prisma.trainingFile.count({ where }),
    ]);

    return paginate(data, total, page, pageSize);
  }

  async findOne(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const file = await this.prisma.trainingFile.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    return { message: 'File fetched successfully', data: file };
  }

  async download(user: AuthenticatedUser, id: string, res: Response) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const file = await this.prisma.trainingFile.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    if (file.storagePath && fs.existsSync(file.storagePath)) {
      const stream = fs.createReadStream(file.storagePath);
      res.set({
        'Content-Type': file.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${file.originalName}"`,
      });
      stream.pipe(res);
    } else {
      throw new NotFoundException('File not found on disk');
    }
  }

  async archive(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const file = await this.prisma.trainingFile.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const updated = await this.prisma.trainingFile.update({
      where: { id },
      data: { isArchived: true },
    });

    return { message: 'File archived successfully', data: updated };
  }

  async restore(user: AuthenticatedUser, id: string) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const file = await this.prisma.trainingFile.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const updated = await this.prisma.trainingFile.update({
      where: { id },
      data: { isArchived: false },
    });

    return { message: 'File restored successfully', data: updated };
  }
}
