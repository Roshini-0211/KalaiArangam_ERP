import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { CreateInvoiceDto, UpdateInvoiceDto, InvoiceQueryDto } from './dto/invoice.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class InvoiceService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateInvoiceDto) {
    return this.prisma.invoice.create({
      data: {
        tenantId: dto.tenantId,
        branchId: dto.branchId,
        studentId: dto.studentId,
        invoiceNumber: dto.invoiceNumber,
        description: dto.description,
        subtotal: dto.subtotal,
        discount: dto.discount ?? 0,
        tax: dto.tax ?? 0,
        totalAmount: dto.totalAmount,
        currency: dto.currency ?? 'INR',
        dueDate: dto.dueDate,
        notes: dto.notes,
      },
    });
  }

  async findAll(query: InvoiceQueryDto) {
    const {
      page = 1,
      pageSize = 10,
      search,
      status,
      courseId,
      dateFrom,
      dateTo,
      studentId,
      sortBy = 'createdAt',
      sortDir = 'desc',
    } = query;

    const skip = (page - 1) * pageSize;

    const where: Prisma.InvoiceWhereInput = {};

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { student: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    if (status) {
      const statusMap: Record<string, string> = {
        paid: 'PAID',
        partial: 'PARTIALLY_PAID',
        overdue: 'OVERDUE',
        pending: 'SENT',
        draft: 'DRAFT',
        cancelled: 'CANCELLED',
      };
      where.status = (statusMap[status.toLowerCase()] ?? status) as any;
    }

    if (dateFrom || dateTo) {
      where.dueDate = {};
      if (dateFrom) where.dueDate.gte = new Date(dateFrom);
      if (dateTo) where.dueDate.lte = new Date(dateTo);
    }

    if (studentId) {
      where.studentId = studentId;
    }

    if (courseId) {
      where.items = {
        some: { description: { contains: courseId } },
      };
    }

    const allowSortKeys = ['invoiceNumber', 'totalAmount', 'dueDate', 'createdAt', 'status'];
    const orderKey = allowSortKeys.includes(sortBy) ? sortBy : 'createdAt';

    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { [orderKey]: sortDir },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              enrollments: {
                take: 1,
                include: {
                  batch: {
                    select: {
                      name: true,
                      course: { select: { id: true, name: true } },
                    },
                  },
                  feePlan: { select: { id: true, name: true } },
                },
              },
            },
          },
          paymentOrders: {
            where: { status: 'SUCCESS' },
            select: { id: true, amount: true, createdAt: true },
          },
        },
      }),
      this.prisma.invoice.count({ where }),
    ]);

    const items = data.map((inv) => {
      const totalAmount = Number(inv.totalAmount);
      const paidAmount = Number(inv.paidAmount);
      const dueAmount = Math.max(0, totalAmount - paidAmount);
      const enrollment = inv.student?.enrollments?.[0];
      const now = new Date();
      const dueDate = new Date(inv.dueDate);
      const isOverdue = inv.status !== 'PAID' && inv.status !== 'CANCELLED' && dueDate < now;

      return {
        id: inv.id,
        tenantId: inv.tenantId,
        branchId: inv.branchId,
        invoiceNumber: inv.invoiceNumber,
        studentId: inv.studentId ?? '',
        studentName: inv.student?.name ?? 'Unknown',
        courseId: enrollment?.batch?.course?.id ?? '',
        courseName: enrollment?.batch?.course?.name ?? 'General',
        batchName: enrollment?.batch?.name ?? '',
        feePlanId: enrollment?.feePlan?.id ?? '',
        feePlanName: enrollment?.feePlan?.name ?? 'Standard',
        totalAmount,
        paidAmount,
        dueAmount,
        issueDate: inv.issueDate.toISOString(),
        dueDate: inv.dueDate.toISOString(),
        status: isOverdue ? 'overdue' : inv.status === 'PAID' ? 'paid' : inv.status === 'PARTIALLY_PAID' ? 'partial' : 'pending',
        notes: inv.notes,
        createdAt: inv.createdAt.toISOString(),
        updatedAt: inv.updatedAt.toISOString(),
        payments: inv.paymentOrders.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          createdAt: p.createdAt.toISOString(),
        })),
      };
    });

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async findOne(id: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, name: true, email: true } },
        paymentOrders: {
          where: { status: 'SUCCESS' },
          select: { id: true, amount: true, createdAt: true },
        },
        items: true,
        installments: { orderBy: { installmentNo: 'asc' } },
      },
    });

    if (!invoice) throw new NotFoundException('Invoice not found');

    return invoice;
  }

  async send(id: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status !== 'DRAFT') throw new NotFoundException('Only draft invoices can be sent');

    return this.prisma.invoice.update({
      where: { id },
      data: { status: 'SENT' as any },
    });
  }

  async cancel(id: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID') throw new NotFoundException('Cannot cancel a paid invoice');

    return this.prisma.invoice.update({
      where: { id },
      data: { status: 'CANCELLED' as any },
    });
  }

  async markPaid(id: string) {
    return this.prisma.invoice.update({
      where: { id },
      data: {
        status: 'PAID' as any,
        paidAt: new Date(),
        paidAmount: (await this.prisma.invoice.findUnique({ where: { id }, select: { totalAmount: true } }))?.totalAmount ?? 0,
      },
    });
  }

  async markPartial(id: string, paidAmount: number) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const total = Number(invoice.totalAmount);
    const updatedPaid = Number(invoice.paidAmount) + paidAmount;
    const status = updatedPaid >= total ? 'PAID' : 'PARTIALLY_PAID';

    return this.prisma.invoice.update({
      where: { id },
      data: {
        paidAmount: new Prisma.Decimal(updatedPaid),
        status: status as any,
        paidAt: updatedPaid >= total ? new Date() : null,
      },
    });
  }

  async download(id: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        student: {
          select: {
            name: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        tenant: {
          select: {
            name: true,
            email: true,
            phone: true,
            address: true,
            city: true,
            state: true,
            brand: { select: { primaryColor: true, tagline: true } },
          },
        },
        items: true,
        paymentOrders: {
          where: { status: 'SUCCESS' },
          select: { amount: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  async update(id: string, dto: UpdateInvoiceDto) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('Invoice not found');

    return this.prisma.invoice.update({
      where: { id },
      data: {
        invoiceNumber: dto.invoiceNumber,
        description: dto.description,
        subtotal: dto.subtotal,
        discount: dto.discount,
        tax: dto.tax,
        totalAmount: dto.totalAmount,
        currency: dto.currency,
        dueDate: dto.dueDate,
        notes: dto.notes,
      },
    });
  }

  async getBalance(id: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const total = Number(invoice.totalAmount);
    const paid = Number(invoice.paidAmount);

    return { total, paid, balance: total - paid, status: invoice.status };
  }
}
