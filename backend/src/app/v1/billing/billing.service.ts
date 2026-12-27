import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils/pagination.util';
import { RazorpayService } from './razorpay.service';
import { AuditService } from '@/app/v1/security/audit.service';
import { NotificationService } from '@/app/v1/notification/notification.service';
import {
  CreatePaymentOrderDto,
  VerifyPaymentDto,
  InitiateRefundDto,
  RecordManualPaymentDto,
  UpdateBillingConfigDto,
  PaymentListQueryDto,
} from './billing.dto';
import {
  RazorpayOrderStatus,
  PaymentOrderStatus,
  RefundStatus,
  AuditPaymentEvent,
  WebhookEventStatus,
} from './billing.enums';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayService,
    private readonly notificationService: NotificationService,
    private readonly audit: AuditService,
  ) {}

  async createPaymentOrder(user: AuthenticatedUser, dto: CreatePaymentOrderDto) {
    const tenantId = user.tenantId;

    let amountPaise: number;
    let invoiceId: string | undefined = dto.invoiceId;
    let installmentId: string | undefined = dto.installmentId;

    // Auto-create invoice from enrollment when no invoiceId is provided
    if (!invoiceId && !installmentId && dto.enrollmentId) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: { id: dto.enrollmentId },
        include: {
          student: { select: { id: true, name: true } },
          batch: { select: { id: true, name: true, branchId: true } },
          feePlan: { select: { id: true, name: true, totalAmount: true } },
        },
      });
      if (!enrollment) throw new NotFoundException('Enrollment not found');
      if (!enrollment.feePlan || !enrollment.feePlan.totalAmount || Number(enrollment.feePlan.totalAmount) <= 0) {
        throw new BadRequestException('Enrollment has no fee plan with a configured amount');
      }
      const feeAmount = enrollment.feePlan.totalAmount;
      const invNumber = `ENR-${tenantId.slice(0, 6)}-${Date.now()}`;
      const invoice = await this.prisma.invoice.create({
        data: {
          tenantId,
          branchId: enrollment.batch.branchId,
          studentId: enrollment.studentId,
          invoiceNumber: invNumber,
          description: dto.description ?? `Fee for ${enrollment.batch.name}${enrollment.feePlan ? ` - ${enrollment.feePlan.name}` : ''}`,
          subtotal: feeAmount as any,
          discount: 0,
          tax: 0,
          totalAmount: feeAmount as any,
          currency: 'INR',
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          status: 'SENT',
        },
      });
      invoiceId = invoice.id;
    }

    if (dto.amountOverridePaise) {
      amountPaise = dto.amountOverridePaise;
    } else if (invoiceId) {
      const invoice = await this.prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: { totalAmount: true, paidAmount: true, status: true },
      });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.status === 'PAID') throw new BadRequestException('Invoice is already paid');
      const due = Number(invoice.totalAmount) - Number(invoice.paidAmount);
      if (due <= 0) throw new BadRequestException('Invoice has no outstanding amount');
      amountPaise = this.razorpay.rupeesToPaise(due);
    } else if (installmentId) {
      const installment = await this.prisma.paymentInstallment.findUnique({
        where: { id: installmentId },
        select: { amount: true, paidAmount: true, status: true },
      });
      if (!installment) throw new NotFoundException('Installment not found');
      if (installment.status === 'PAID') throw new BadRequestException('Installment is already paid');
      const due = Number(installment.amount) - Number(installment.paidAmount);
      if (due <= 0) throw new BadRequestException('Installment has no outstanding amount');
      amountPaise = this.razorpay.rupeesToPaise(due);
    } else {
      throw new BadRequestException('Invoice ID, enrollment ID, installment ID, or amount override is required');
    }

    const receipt = `rcpt_${user.tenantId.slice(0, 8)}_${Date.now()}`;

    const razorpayOrder = await this.razorpay.createOrder({
      amount: amountPaise,
      receipt,
      notes: {
        tenantId: user.tenantId,
        userId: user.id,
        paymentType: dto.paymentType,
      },
    });

    return this.prisma.$transaction(async (tx) => {
      const createdRazorpayOrder = await tx.razorpayOrder.create({
        data: {
          tenantId,
          razorpayOrderId: razorpayOrder.id,
          amount: amountPaise,
          currency: razorpayOrder.currency ?? 'INR',
          receipt,
          status: RazorpayOrderStatus.CREATED,
          razorpayResponse: razorpayOrder,
          notes: (dto.metadata ?? {}) as any,
          paymentType: dto.paymentType as any,
          referenceId: invoiceId ?? installmentId ?? null,
          userId: user.id,
        },
      });

      const amountInRupees = this.razorpay.paiseToRupees(amountPaise);

      const paymentOrder = await tx.paymentOrder.create({
        data: {
          tenantId,
          branchId: user.branchId ?? null,
          userId: user.id,
          invoiceId: invoiceId ?? null,
          installmentId: installmentId ?? null,
          razorpayOrderId: createdRazorpayOrder.id,
          paymentType: dto.paymentType as any,
          amount: new Prisma.Decimal(amountInRupees),
          currency: 'INR',
          status: PaymentOrderStatus.PENDING,
          description: dto.description ?? null,
          metadata: (dto.metadata ?? {}) as any,
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId,
          branchId: user.branchId ?? null,
          userId: user.id,
          paymentOrderId: paymentOrder.id,
          event: AuditPaymentEvent.ORDER_CREATED,
          newStatus: PaymentOrderStatus.PENDING,
          razorpayId: razorpayOrder.id,
          amount: amountPaise,
          description: `Payment order created for ${dto.paymentType}`,
          metadata: (dto.metadata ?? {}) as any,
        },
      });

      return {
        paymentOrder: {
          id: paymentOrder.id,
          amount: paymentOrder.amount,
          currency: paymentOrder.currency,
          status: paymentOrder.status,
          paymentType: paymentOrder.paymentType,
          description: paymentOrder.description,
          invoiceId: paymentOrder.invoiceId,
          installmentId: paymentOrder.installmentId,
          createdAt: paymentOrder.createdAt,
        },
        razorpayOrder: {
          id: razorpayOrder.id,
          amount: razorpayOrder.amount,
          currency: razorpayOrder.currency,
          receipt: razorpayOrder.receipt,
          status: razorpayOrder.status,
        },
        keyId: this.razorpay.getPublicKeyId(),
      };
    });
  }

  async verifyPayment(user: AuthenticatedUser, dto: VerifyPaymentDto) {
    const paymentOrder = await this.prisma.paymentOrder.findUnique({
      where: { id: dto.paymentOrderId },
      include: { razorpayOrder: true },
    });
    if (!paymentOrder) throw new NotFoundException('Payment order not found');
    if (paymentOrder.tenantId !== user.tenantId) throw new ForbiddenException('Access denied');
    if (paymentOrder.status !== PaymentOrderStatus.PENDING) {
      throw new BadRequestException(`Payment order is already ${paymentOrder.status}`);
    }

    const isValid = this.razorpay.verifyPaymentSignature(
      dto.razorpayOrderId,
      dto.razorpayPaymentId,
      dto.razorpaySignature,
    );
    if (!isValid) {
      throw new BadRequestException('Invalid payment signature');
    }

    let razorpayPayment: any;
    try {
      razorpayPayment = await this.razorpay.fetchPayment(dto.razorpayPaymentId);
    } catch {
      throw new InternalServerErrorException('Failed to verify payment with Razorpay');
    }

    return this.prisma.$transaction(async (tx) => {
      const existingTransaction = await tx.razorpayTransaction.findUnique({
        where: { razorpayPaymentId: dto.razorpayPaymentId },
      });
      if (existingTransaction) {
        throw new BadRequestException('Payment already verified');
      }

      const updatedPaymentOrder = await tx.paymentOrder.update({
        where: { id: dto.paymentOrderId },
        data: {
          status: PaymentOrderStatus.SUCCESS,
          metadata: { ...(paymentOrder.metadata as Record<string, unknown> ?? {}), verifiedAt: new Date().toISOString() },
        },
      });

      const transaction = await tx.razorpayTransaction.create({
        data: {
          tenantId: user.tenantId,
          paymentOrderId: dto.paymentOrderId,
          razorpayPaymentId: dto.razorpayPaymentId,
          razorpayOrderId: dto.razorpayOrderId,
          razorpaySignature: dto.razorpaySignature,
          amount: razorpayPayment.amount ?? this.razorpay.rupeesToPaise(Number(paymentOrder.amount)),
          currency: razorpayPayment.currency ?? 'INR',
          status: 'SUCCESS' as any,
          method: razorpayPayment.method ?? null,
          email: razorpayPayment.email ?? null,
          contact: razorpayPayment.contact ?? null,
          description: razorpayPayment.description ?? null,
          razorpayResponse: razorpayPayment,
          paidAt: razorpayPayment.created_at ? new Date(razorpayPayment.created_at * 1000) : new Date(),
        },
      });

      const paymentAmount = Number(paymentOrder.amount);
      const netAmount = paymentAmount;

      await tx.revenueLedger.create({
        data: {
          tenantId: user.tenantId,
          branchId: paymentOrder.branchId ?? null,
          paymentOrderId: dto.paymentOrderId,
          paymentType: paymentOrder.paymentType as any,
          amount: new Prisma.Decimal(paymentAmount),
          currency: 'INR',
          refundAmount: new Prisma.Decimal(0),
          netAmount: new Prisma.Decimal(netAmount),
          payerId: user.id,
          payerType: user.role === 'STUDENT' ? 'STUDENT' : user.role === 'CLIENT' ? 'CLIENT' : null,
          description: `Payment received - ${paymentOrder.paymentType}`,
          period: new Date().toISOString().slice(0, 7),
        },
      });

      if (paymentOrder.invoiceId) {
        const invoice = await tx.invoice.findUnique({
          where: { id: paymentOrder.invoiceId },
          select: { totalAmount: true, paidAmount: true, status: true },
        });
        if (invoice) {
          const updatedPaid = Number(invoice.paidAmount) + paymentAmount;
          const total = Number(invoice.totalAmount);
          const newStatus = updatedPaid >= total ? 'PAID' : 'PARTIALLY_PAID';
          await tx.invoice.update({
            where: { id: paymentOrder.invoiceId },
            data: {
              paidAmount: new Prisma.Decimal(updatedPaid),
              status: newStatus as any,
              paidAt: newStatus === 'PAID' ? new Date() : undefined,
            },
          });
        }
      }

      if (paymentOrder.installmentId) {
        const installment = await tx.paymentInstallment.findUnique({
          where: { id: paymentOrder.installmentId },
          select: { amount: true, paidAmount: true },
        });
        if (installment) {
          const updatedPaid = Number(installment.paidAmount) + paymentAmount;
          const total = Number(installment.amount);
          const newStatus = updatedPaid >= total ? 'PAID' : 'PAID';
          await tx.paymentInstallment.update({
            where: { id: paymentOrder.installmentId },
            data: {
              paidAmount: new Prisma.Decimal(updatedPaid),
              status: newStatus as any,
              paidAt: newStatus === 'PAID' ? new Date() : undefined,
            },
          });
        }
      }

      if (paymentOrder.paymentType === 'TENANT_SUBSCRIPTION') {
        const subscription = await tx.subscription.findFirst({
          where: { tenantId: user.tenantId },
          orderBy: { createdAt: 'desc' },
          include: { plan: { select: { name: true } } },
        });
        if (subscription) {
          const invNumber = `SUB-${user.tenantId.slice(0, 6)}-${Date.now()}`;
          await tx.subscriptionInvoice.create({
            data: {
              subscriptionId: subscription.id,
              invoiceNumber: invNumber,
              amount: new Prisma.Decimal(paymentAmount),
              tax: new Prisma.Decimal(0),
              totalAmount: new Prisma.Decimal(paymentAmount),
              currency: 'INR',
              status: 'PAID' as any,
              dueDate: new Date(),
              paidAt: new Date(),
              pdfUrl: null,
            },
          });

          const subInvoice = await tx.subscriptionInvoice.findFirst({
            where: { subscriptionId: subscription.id },
            orderBy: { createdAt: 'desc' },
          });

          await tx.subscriptionPayment.create({
            data: {
              subscriptionId: subscription.id,
              invoiceId: subInvoice?.id ?? null,
              amount: new Prisma.Decimal(paymentAmount),
              currency: 'INR',
              status: 'SUCCESS',
              gatewayRef: dto.razorpayPaymentId,
              paidAt: new Date(),
            },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: subscription.id,
              action: 'PAYMENT_RECEIVED',
              previousStatus: subscription.status as any,
              newStatus: 'ACTIVE' as any,
              metadata: {
                amount: paymentAmount,
                invoiceNumber: invNumber,
                razorpayPaymentId: dto.razorpayPaymentId,
                planName: subscription.plan?.name ?? 'Standard',
              },
            },
          });
        }
      }

      await tx.razorpayOrder.update({
        where: { id: paymentOrder.razorpayOrderId! },
        data: {
          status: RazorpayOrderStatus.PAID,
          attempts: { increment: 1 },
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          branchId: paymentOrder.branchId ?? null,
          userId: user.id,
          paymentOrderId: dto.paymentOrderId,
          event: AuditPaymentEvent.PAYMENT_VERIFIED,
          previousStatus: PaymentOrderStatus.PENDING,
          newStatus: PaymentOrderStatus.SUCCESS,
          razorpayId: dto.razorpayPaymentId,
          amount: transaction.amount,
          description: `Payment verified for order ${dto.razorpayOrderId}`,
        },
      });

      // Send notification to staff/manager/owner about payment
      try {
        const invoice = paymentOrder.invoiceId
          ? await tx.invoice.findUnique({ where: { id: paymentOrder.invoiceId }, select: { invoiceNumber: true, studentId: true } })
          : null;
        const student = invoice?.studentId
          ? await tx.student.findUnique({ where: { id: invoice.studentId }, select: { name: true } })
          : null;
        const studentName = student?.name ?? 'A student';
        const invoiceNum = invoice?.invoiceNumber ?? 'invoice';
        const staffUsers = await tx.user.findMany({
          where: {
            tenantId: user.tenantId,
            role: { in: ['STAFF', 'BRANCH_MANAGER', 'OWNER', 'SUPER_ADMIN'] },
          },
          select: { id: true },
        });
        const notifications = staffUsers.map((u) => ({
          userId: u.id,
          tenantId: user.tenantId,
          title: `Payment Received`,
          body: `${studentName} paid $${Number(paymentOrder.amount).toFixed(2)} for ${invoiceNum}`,
          link: '/owner/payments',
        }));
        if (notifications.length > 0) {
          await tx.notification.createMany({ data: notifications as any });
        }
      } catch (err) {
        this.logger.error(`Failed to send payment notification: ${(err as Error).message}`);
      }

      return {
        paymentOrder: {
          id: updatedPaymentOrder.id,
          status: updatedPaymentOrder.status,
          amount: updatedPaymentOrder.amount,
          currency: updatedPaymentOrder.currency,
          invoiceId: updatedPaymentOrder.invoiceId,
        },
        transaction: {
          id: transaction.id,
          razorpayPaymentId: transaction.razorpayPaymentId,
          razorpayOrderId: transaction.razorpayOrderId,
          amount: transaction.amount,
          currency: transaction.currency,
          method: transaction.method,
          status: transaction.status,
          paidAt: transaction.paidAt,
        },
      };
    });
  }

  async listPayments(user: AuthenticatedUser, query: PaymentListQueryDto) {
    const { skip, take, page, pageSize } = paginationArgs(query.page, query.limit);

    const where: Prisma.PaymentOrderWhereInput = {
      tenantId: user.tenantId,
    };

    if (user.role === 'STUDENT' || user.role === 'CLIENT') {
      where.userId = user.id;
    }

    if (query.status) {
      where.status = query.status as any;
    }
    if (query.paymentType) {
      where.paymentType = query.paymentType as any;
    }
    if (query.branchId) {
      where.branchId = query.branchId;
    }
    if (query.studentId) {
      where.invoice = { studentId: query.studentId };
    }
    if (query.fromDate || query.toDate) {
      where.createdAt = {};
      if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
      if (query.toDate) where.createdAt.lte = new Date(query.toDate);
    }
    if (query.search) {
      where.description = { contains: query.search, mode: 'insensitive' };
    }

    const [data, total] = await Promise.all([
      this.prisma.paymentOrder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          invoice: { select: { id: true, invoiceNumber: true, totalAmount: true } },
          razorpayOrder: { select: { razorpayOrderId: true, status: true } },
          transactions: {
            select: { id: true, razorpayPaymentId: true, amount: true, status: true, method: true, paidAt: true },
            take: 1,
            orderBy: { createdAt: 'desc' },
          },
          refunds: {
            select: { id: true, amount: true, status: true, reason: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      this.prisma.paymentOrder.count({ where }),
    ]);

    return paginate(data, total, page, pageSize);
  }

  async getPaymentDetails(user: AuthenticatedUser, id: string) {
    const paymentOrder = await this.prisma.paymentOrder.findUnique({
      where: { id },
      include: {
        invoice: {
          select: { id: true, invoiceNumber: true, totalAmount: true, paidAmount: true, status: true, dueDate: true },
        },
        razorpayOrder: true,
        transactions: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
        auditLogs: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!paymentOrder) throw new NotFoundException('Payment order not found');
    if (paymentOrder.tenantId !== user.tenantId) throw new ForbiddenException('Access denied');

    if ((user.role === 'STUDENT' || user.role === 'CLIENT') && paymentOrder.userId !== user.id) {
      throw new ForbiddenException('Access denied');
    }

    return paymentOrder;
  }

  async recordManualPayment(user: AuthenticatedUser, dto: RecordManualPaymentDto) {
    let invoiceId = dto.invoiceId;

    // Auto-create invoice from enrollment when no invoiceId is provided
    if (!invoiceId && dto.enrollmentId) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: { id: dto.enrollmentId },
        include: {
          student: { select: { id: true, name: true } },
          batch: { select: { id: true, name: true, branchId: true } },
          feePlan: { select: { id: true, name: true, totalAmount: true } },
        },
      });
      if (!enrollment) throw new NotFoundException('Enrollment not found');
      if (!enrollment.feePlan || !enrollment.feePlan.totalAmount || Number(enrollment.feePlan.totalAmount) <= 0) {
        throw new BadRequestException('Enrollment has no fee plan with a configured amount');
      }
      const invNumber = `ENR-${user.tenantId!.slice(0, 6)}-${Date.now()}`;
      const invoice = await this.prisma.invoice.create({
        data: {
          tenantId: user.tenantId!,
          branchId: enrollment.batch.branchId,
          studentId: enrollment.studentId,
          invoiceNumber: invNumber,
          description: dto.description ?? `Fee for ${enrollment.batch.name}${enrollment.feePlan ? ` - ${enrollment.feePlan.name}` : ''}`,
          subtotal: enrollment.feePlan.totalAmount as any,
          discount: 0,
          tax: 0,
          totalAmount: enrollment.feePlan.totalAmount as any,
          currency: 'INR',
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          status: 'SENT',
        },
      });
      invoiceId = invoice.id;
    }

    if (!invoiceId) {
      throw new BadRequestException('Invoice ID or enrollment ID is required');
    }

    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { id: true, totalAmount: true, paidAmount: true, status: true, tenantId: true, studentId: true, invoiceNumber: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.tenantId !== user.tenantId) throw new ForbiddenException('Access denied');
    if (invoice.status === 'PAID') throw new BadRequestException('Invoice is already paid');

    const updatedPaid = Number(invoice.paidAmount) + dto.amount;
    const total = Number(invoice.totalAmount);
    const newStatus = updatedPaid >= total ? 'PAID' : 'PARTIALLY_PAID';

    return this.prisma.$transaction(async (tx) => {
      const paymentOrder = await tx.paymentOrder.create({
        data: {
          tenantId: user.tenantId,
          branchId: user.branchId ?? null,
          userId: user.id,
          invoiceId: invoice.id,
          paymentType: 'STUDENT_FEE' as any,
          amount: new Prisma.Decimal(dto.amount),
          currency: 'INR',
          status: 'SUCCESS' as any,
          description: dto.description ?? `Manual payment: ${dto.paymentMode}`,
          metadata: { paymentMode: dto.paymentMode, reference: dto.reference, recordedBy: user.id } as any,
        },
      });

      const transaction = await tx.transaction.create({
        data: {
          tenantId: user.tenantId,
          invoiceId: invoice.id,
          type: 'INCOME' as any,
          amount: new Prisma.Decimal(dto.amount),
          currency: 'INR',
          mode: dto.paymentMode as any,
          reference: dto.reference ?? null,
          description: dto.description ?? `Manual payment for ${invoice.invoiceNumber}`,
          transactionDate: new Date(),
        },
      });

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: new Prisma.Decimal(updatedPaid),
          status: newStatus as any,
          paidAt: newStatus === 'PAID' ? new Date() : undefined,
        },
      });

      await tx.revenueLedger.create({
        data: {
          tenantId: user.tenantId,
          branchId: user.branchId ?? null,
          paymentOrderId: paymentOrder.id,
          paymentType: 'STUDENT_FEE' as any,
          amount: new Prisma.Decimal(dto.amount),
          currency: 'INR',
          refundAmount: new Prisma.Decimal(0),
          netAmount: new Prisma.Decimal(dto.amount),
          payerId: user.id,
          payerType: 'STAFF',
          description: dto.description ?? `Manual payment: ${dto.paymentMode}`,
          period: new Date().toISOString().slice(0, 7),
        },
      });

      // Send notification to staff/manager/owner about manual payment
      try {
        const student = invoice.studentId
          ? await tx.student.findUnique({ where: { id: invoice.studentId }, select: { name: true } })
          : null;
        const studentName = student?.name ?? 'A student';
        const staffUsers = await tx.user.findMany({
          where: {
            tenantId: user.tenantId,
            role: { in: ['STAFF', 'BRANCH_MANAGER', 'OWNER', 'SUPER_ADMIN'] },
          },
          select: { id: true },
        });
        const notifications = staffUsers.map((u) => ({
          userId: u.id,
          tenantId: user.tenantId,
          title: `Manual Payment Received`,
          body: `${studentName} paid \u20B9${Number(dto.amount).toFixed(2)} via ${dto.paymentMode} for ${invoice.invoiceNumber}`,
          link: '/owner/payments',
        }));
        if (notifications.length > 0) {
          await tx.notification.createMany({ data: notifications as any });
        }
      } catch (err) {
        this.logger.error(`Failed to send manual payment notification: ${(err as Error).message}`);
      }

      return {
        paymentOrder: { id: paymentOrder.id, status: paymentOrder.status, amount: paymentOrder.amount },
        transaction: { id: transaction.id, mode: transaction.mode, reference: transaction.reference },
        invoice: { id: invoice.id, invoiceNumber: invoice.invoiceNumber, paidAmount: updatedPaid, status: newStatus },
      };
    });
  }

  async initiateRefund(user: AuthenticatedUser, dto: InitiateRefundDto) {
    const paymentOrder = await this.prisma.paymentOrder.findUnique({
      where: { id: dto.paymentOrderId },
      include: { transactions: { take: 1, orderBy: { createdAt: 'desc' } } },
    });

    if (!paymentOrder) throw new NotFoundException('Payment order not found');
    if (paymentOrder.tenantId !== user.tenantId) throw new ForbiddenException('Access denied');
    if (paymentOrder.status !== PaymentOrderStatus.SUCCESS) {
      throw new BadRequestException('Can only refund successful payments');
    }

    const transaction = paymentOrder.transactions[0];
    if (!transaction) throw new BadRequestException('No payment transaction found for this order');

    const totalRefunded = await this.prisma.paymentRefund.aggregate({
      where: { paymentOrderId: dto.paymentOrderId, status: { in: ['PROCESSED', 'PENDING'] } },
      _sum: { amount: true },
    });

    const alreadyRefunded = totalRefunded._sum.amount ?? 0;
    const maxRefundable = transaction.amount - alreadyRefunded;

    if (dto.amountPaise > maxRefundable) {
      throw new BadRequestException(
        `Refund amount exceeds refundable amount. Max refundable: ${maxRefundable} paise`,
      );
    }

    let razorpayRefund: any;
    try {
      razorpayRefund = await this.razorpay.createRefund(
        transaction.razorpayPaymentId,
        dto.amountPaise,
        dto.speed ?? 'normal',
        { initiatedBy: user.id, reason: dto.reason ?? '' },
      );
    } catch {
      throw new InternalServerErrorException('Failed to process refund via Razorpay');
    }

    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.paymentRefund.create({
        data: {
          tenantId: user.tenantId,
          paymentOrderId: dto.paymentOrderId,
          razorpayRefundId: razorpayRefund.id,
          amount: dto.amountPaise,
          currency: 'INR',
          reason: dto.reason ?? null,
          status: RefundStatus.PROCESSED,
          speed: dto.speed ?? 'normal',
          razorpayResponse: razorpayRefund,
          processedAt: new Date(),
          initiatedBy: user.id,
        },
      });

      const refundAmount = this.razorpay.paiseToRupees(dto.amountPaise);
      const existingRevenue = await tx.revenueLedger.findFirst({
        where: { paymentOrderId: dto.paymentOrderId },
        orderBy: { createdAt: 'desc' },
      });

      if (existingRevenue) {
        const newRefundAmount = Number(existingRevenue.refundAmount) + refundAmount;
        const newNetAmount = Number(existingRevenue.amount) - newRefundAmount;
        await tx.revenueLedger.create({
          data: {
            tenantId: user.tenantId,
            branchId: existingRevenue.branchId,
            paymentOrderId: dto.paymentOrderId,
            paymentType: existingRevenue.paymentType,
            amount: new Prisma.Decimal(0),
            currency: existingRevenue.currency,
            refundAmount: new Prisma.Decimal(refundAmount),
            netAmount: new Prisma.Decimal(Math.max(0, newNetAmount)),
            payerId: user.id,
            payerType: user.role === 'STUDENT' ? 'STUDENT' : user.role === 'CLIENT' ? 'CLIENT' : null,
            description: `Refund: ${dto.reason ?? 'No reason provided'}`,
            period: new Date().toISOString().slice(0, 7),
          },
        });
      }

      const newStatus = dto.amountPaise >= transaction.amount
        ? PaymentOrderStatus.REFUNDED
        : PaymentOrderStatus.PARTIALLY_REFUNDED;

      await tx.paymentOrder.update({
        where: { id: dto.paymentOrderId },
        data: { status: newStatus },
      });

      if (paymentOrder.invoiceId) {
        const refundAmountDecimal = new Prisma.Decimal(refundAmount);
        const invoice = await tx.invoice.findUnique({
          where: { id: paymentOrder.invoiceId },
          select: { paidAmount: true, totalAmount: true, status: true },
        });
        if (invoice) {
          const newPaidAmount = Math.max(0, Number(invoice.paidAmount) - refundAmount);
          const total = Number(invoice.totalAmount);
          const newInvoiceStatus = newPaidAmount <= 0 ? 'SENT' : newPaidAmount >= total ? 'PAID' : 'PARTIALLY_PAID';
          await tx.invoice.update({
            where: { id: paymentOrder.invoiceId },
            data: {
              paidAmount: new Prisma.Decimal(newPaidAmount),
              status: newInvoiceStatus as any,
            },
          });
        }
      }

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          branchId: paymentOrder.branchId ?? null,
          userId: user.id,
          paymentOrderId: dto.paymentOrderId,
          event: AuditPaymentEvent.REFUND_INITIATED,
          previousStatus: PaymentOrderStatus.SUCCESS,
          newStatus,
          razorpayId: razorpayRefund.id,
          amount: dto.amountPaise,
          description: `Refund initiated: ${dto.reason ?? 'No reason'}`,
        },
      });

      return refund;
    });
  }

  async getBillingConfig(user: AuthenticatedUser) {
    let config = await this.prisma.billingConfig.findUnique({
      where: { tenantId: user.tenantId },
    });

    if (!config) {
      config = await this.prisma.billingConfig.create({
        data: { tenantId: user.tenantId },
      });
    }

    return config;
  }

  async updateBillingConfig(user: AuthenticatedUser, dto: UpdateBillingConfigDto) {
    const data: Prisma.BillingConfigUpdateInput = {};

    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.taxPercent !== undefined) data.taxPercent = new Prisma.Decimal(dto.taxPercent);
    if (dto.lateFeeType !== undefined) data.lateFeeType = dto.lateFeeType;
    if (dto.lateFeeValue !== undefined) data.lateFeeValue = new Prisma.Decimal(dto.lateFeeValue);
    if (dto.lateFeeGraceDays !== undefined) data.lateFeeGraceDays = dto.lateFeeGraceDays;
    if (dto.autoLateFee !== undefined) data.autoLateFee = dto.autoLateFee;
    if (dto.allowPartialPayment !== undefined) data.allowPartialPayment = dto.allowPartialPayment;
    if (dto.allowInstallments !== undefined) data.allowInstallments = dto.allowInstallments;
    if (dto.invoicePrefix !== undefined) data.invoicePrefix = dto.invoicePrefix;
    if (dto.paymentDueDays !== undefined) data.paymentDueDays = dto.paymentDueDays;
    if (dto.autoSendInvoice !== undefined) data.autoSendInvoice = dto.autoSendInvoice;
    if (dto.autoSendReceipt !== undefined) data.autoSendReceipt = dto.autoSendReceipt;

    const config = await this.prisma.billingConfig.upsert({
      where: { tenantId: user.tenantId },
      create: { tenantId: user.tenantId, ...data } as any,
      update: data,
    });

    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: 'BILLING_CHANGE',
      entity: 'BillingConfig',
      entityId: config.id,
      oldValues: undefined,
      newValues: data as unknown as Record<string, unknown>,
    });

    return config;
  }

  async getPaymentSummary(user: AuthenticatedUser) {
    const tenantId = user.tenantId;

    const [
      totalRevenue,
      totalRefunded,
      paymentCount,
      pendingCount,
      successCount,
      failedCount,
      refundedCount,
      recentPayments,
    ] = await Promise.all([
      this.prisma.revenueLedger.aggregate({
        where: { tenantId },
        _sum: { netAmount: true },
      }),
      this.prisma.paymentRefund.aggregate({
        where: { tenantId, status: 'PROCESSED' },
        _sum: { amount: true },
      }),
      this.prisma.paymentOrder.count({ where: { tenantId } }),
      this.prisma.paymentOrder.count({ where: { tenantId, status: PaymentOrderStatus.PENDING } }),
      this.prisma.paymentOrder.count({ where: { tenantId, status: PaymentOrderStatus.SUCCESS } }),
      this.prisma.paymentOrder.count({ where: { tenantId, status: PaymentOrderStatus.FAILED } }),
      this.prisma.paymentOrder.count({
        where: { tenantId, status: { in: [PaymentOrderStatus.REFUNDED, PaymentOrderStatus.PARTIALLY_REFUNDED] } },
      }),
      this.prisma.paymentOrder.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          invoice: { select: { invoiceNumber: true } },
          transactions: { select: { method: true, paidAt: true }, take: 1, orderBy: { createdAt: 'desc' } },
        },
      }),
    ]);

    return {
      summary: {
        totalRevenue: totalRevenue._sum.netAmount ?? 0,
        totalRefundedPaise: totalRefunded._sum.amount ?? 0,
        totalPayments: paymentCount,
        pendingPayments: pendingCount,
        successfulPayments: successCount,
        failedPayments: failedCount,
        refundedPayments: refundedCount,
      },
      recentPayments,
    };
  }

  async handleWebhook(
    eventId: string,
    eventType: string,
    payload: any,
    signature: string | null,
    ipAddress: string | null,
  ) {
    const existing = await this.prisma.webhookEvent.findUnique({
      where: { eventId },
    });
    if (existing) {
      this.logger.warn(`Duplicate webhook event ignored: ${eventId}`);
      return { status: 'ignored', eventId };
    }

    return this.prisma.$transaction(async (tx) => {
      const webhookEvent = await tx.webhookEvent.create({
        data: {
          provider: 'razorpay',
          eventId,
          eventType,
          payload: payload as any,
          status: WebhookEventStatus.PROCESSING,
          ipAddress,
          signature,
        },
      });

      try {
        await this.processWebhookEvent(tx, eventType, payload, webhookEvent.id);

        await tx.webhookEvent.update({
          where: { id: webhookEvent.id },
          data: { status: WebhookEventStatus.PROCESSED, processedAt: new Date() },
        });

        return { status: 'processed', eventId };
      } catch (err) {
        const errorMessage = (err as Error).message;
        this.logger.error(`Webhook processing failed: ${eventType} ${eventId} - ${errorMessage}`);

        await tx.webhookEvent.update({
          where: { id: webhookEvent.id },
          data: {
            status: WebhookEventStatus.FAILED,
            errorMessage,
            retryCount: { increment: 1 },
          },
        });

        throw err;
      }
    });
  }

  private async processWebhookEvent(
    tx: Prisma.TransactionClient,
    eventType: string,
    payload: any,
    webhookEventId: string,
  ) {
    switch (eventType) {
      case 'payment.authorized':
        await this.handlePaymentAuthorized(tx, payload);
        break;
      case 'payment.captured':
        await this.handlePaymentCaptured(tx, payload);
        break;
      case 'payment.failed':
        await this.handlePaymentFailed(tx, payload);
        break;
      case 'order.paid':
        await this.handleOrderPaid(tx, payload);
        break;
      case 'subscription.charged':
        await this.handleSubscriptionCharged(tx, payload);
        break;
      case 'subscription.cancelled':
        await this.handleSubscriptionStatusChange(tx, payload, 'CANCELLED');
        break;
      case 'subscription.paused':
        await this.handleSubscriptionStatusChange(tx, payload, 'PAUSED');
        break;
      case 'subscription.resumed':
        await this.handleSubscriptionStatusChange(tx, payload, 'ACTIVE');
        break;
      case 'subscription.completed':
        await this.handleSubscriptionStatusChange(tx, payload, 'COMPLETED');
        break;
      default:
        this.logger.warn(`Unhandled webhook event type: ${eventType}`);
        await tx.webhookEvent.update({
          where: { id: webhookEventId },
          data: { status: WebhookEventStatus.IGNORED },
        });
    }
  }

  private async handlePaymentAuthorized(tx: Prisma.TransactionClient, payload: any) {
    const payment = payload.payment?.entity;
    if (!payment) return;
    const orderId = payment.order_id;
    if (!orderId) return;

    const razorpayOrder = await tx.razorpayOrder.findUnique({
      where: { razorpayOrderId: orderId },
    });
    if (!razorpayOrder) return;

    await tx.paymentAuditLog.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        paymentOrderId: razorpayOrder.id,
        event: AuditPaymentEvent.PAYMENT_INITIATED,
        newStatus: PaymentOrderStatus.INITIATED,
        razorpayId: payment.id,
        amount: payment.amount,
        description: `Payment authorized: ${payment.id}`,
      },
    });
  }

  private async handlePaymentCaptured(tx: Prisma.TransactionClient, payload: any) {
    const payment = payload.payment?.entity;
    if (!payment) return;
    const orderId = payment.order_id;
    if (!orderId) return;

    const razorpayOrder = await tx.razorpayOrder.findUnique({
      where: { razorpayOrderId: orderId },
      include: { paymentOrders: { where: { status: PaymentOrderStatus.PENDING }, take: 1 } },
    });
    if (!razorpayOrder || razorpayOrder.paymentOrders.length === 0) return;

    const paymentOrder = razorpayOrder.paymentOrders[0];

    const existingTx = await tx.razorpayTransaction.findUnique({
      where: { razorpayPaymentId: payment.id },
    });
    if (existingTx) return;

    await tx.paymentOrder.update({
      where: { id: paymentOrder.id },
      data: { status: PaymentOrderStatus.SUCCESS },
    });

    await tx.razorpayTransaction.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        paymentOrderId: paymentOrder.id,
        razorpayPaymentId: payment.id,
        razorpayOrderId: orderId,
        amount: payment.amount,
        currency: payment.currency ?? 'INR',
        status: 'SUCCESS' as any,
        method: payment.method ?? null,
        email: payment.email ?? null,
        contact: payment.contact ?? null,
        description: payment.description ?? null,
        razorpayResponse: payment,
        paidAt: new Date(),
      },
    });

    await tx.razorpayOrder.update({
      where: { id: razorpayOrder.id },
      data: { status: RazorpayOrderStatus.PAID },
    });

    await tx.activityLog.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        userId: paymentOrder.userId,
        activity: 'PAYMENT_CAPTURED',
        details: {
          paymentOrderId: paymentOrder.id,
          razorpayPaymentId: payment.id,
          amount: payment.amount,
          paymentType: paymentOrder.paymentType,
          invoiceId: paymentOrder.invoiceId,
        },
      },
    });

    if (paymentOrder.paymentType === 'TENANT_SUBSCRIPTION') {
      const subscription = await tx.subscription.findFirst({
        where: { tenantId: razorpayOrder.tenantId },
        orderBy: { createdAt: 'desc' },
        include: { plan: { select: { name: true } } },
      });
      if (subscription) {
        const subAmount = payment.amount ? this.razorpay.paiseToRupees(payment.amount) : Number(paymentOrder.amount);
        const invNumber = `SUB-${razorpayOrder.tenantId.slice(0, 6)}-${Date.now()}`;
        await tx.subscriptionInvoice.create({
          data: {
            subscriptionId: subscription.id,
            invoiceNumber: invNumber,
            amount: new Prisma.Decimal(subAmount),
            tax: new Prisma.Decimal(0),
            totalAmount: new Prisma.Decimal(subAmount),
            currency: payment.currency ?? 'INR',
            status: 'PAID' as any,
            dueDate: new Date(),
            paidAt: new Date(),
          },
        });

        await tx.subscriptionPayment.create({
          data: {
            subscriptionId: subscription.id,
            amount: new Prisma.Decimal(subAmount),
            currency: payment.currency ?? 'INR',
            status: 'SUCCESS',
            gatewayRef: payment.id,
            paidAt: new Date(),
          },
        });

        await tx.subscriptionHistory.create({
          data: {
            subscriptionId: subscription.id,
            action: 'PAYMENT_RECEIVED',
            previousStatus: subscription.status as any,
            newStatus: 'ACTIVE' as any,
            metadata: {
              amount: subAmount,
              invoiceNumber: invNumber,
              razorpayPaymentId: payment.id,
              source: 'webhook',
            },
          },
        });
      }
    }

    await tx.paymentAuditLog.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        paymentOrderId: paymentOrder.id,
        event: AuditPaymentEvent.PAYMENT_SUCCESS,
        previousStatus: PaymentOrderStatus.PENDING,
        newStatus: PaymentOrderStatus.SUCCESS,
        razorpayId: payment.id,
        amount: payment.amount,
        description: `Payment captured: ${payment.id}`,
      },
    });
  }

  private async handlePaymentFailed(tx: Prisma.TransactionClient, payload: any) {
    const payment = payload.payment?.entity;
    if (!payment) return;
    const orderId = payment.order_id;
    if (!orderId) return;

    const razorpayOrder = await tx.razorpayOrder.findUnique({
      where: { razorpayOrderId: orderId },
      include: { paymentOrders: { where: { status: PaymentOrderStatus.PENDING }, take: 1 } },
    });
    if (!razorpayOrder || razorpayOrder.paymentOrders.length === 0) return;

    const paymentOrder = razorpayOrder.paymentOrders[0];

    await tx.paymentOrder.update({
      where: { id: paymentOrder.id },
      data: { status: PaymentOrderStatus.FAILED },
    });

    await tx.razorpayOrder.update({
      where: { id: razorpayOrder.id },
      data: { status: RazorpayOrderStatus.ATTEMPTED, attempts: { increment: 1 } },
    });

    await tx.paymentAuditLog.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        paymentOrderId: paymentOrder.id,
        event: AuditPaymentEvent.PAYMENT_FAILED,
        previousStatus: PaymentOrderStatus.PENDING,
        newStatus: PaymentOrderStatus.FAILED,
        razorpayId: payment.id,
        amount: payment.amount,
        description: `Payment failed: ${payment.error_description ?? 'Unknown error'}`,
        metadata: { errorCode: payment.error_code, errorDescription: payment.error_description },
      },
    });
  }

  private async handleOrderPaid(tx: Prisma.TransactionClient, payload: any) {
    const order = payload.order?.entity;
    if (!order) return;

    const razorpayOrder = await tx.razorpayOrder.findUnique({
      where: { razorpayOrderId: order.id },
    });
    if (!razorpayOrder) return;

    await tx.razorpayOrder.update({
      where: { id: razorpayOrder.id },
      data: {
        status: RazorpayOrderStatus.PAID,
        razorpayResponse: order,
      },
    });

    await tx.paymentAuditLog.create({
      data: {
        tenantId: razorpayOrder.tenantId,
        event: AuditPaymentEvent.PAYMENT_SUCCESS,
        newStatus: RazorpayOrderStatus.PAID,
        razorpayId: order.id,
        amount: order.amount,
        description: `Order paid: ${order.id}`,
      },
    });
  }

  private async handleSubscriptionCharged(tx: Prisma.TransactionClient, payload: any) {
    const subscription = payload.subscription?.entity;
    if (!subscription) return;

    const record = await tx.razorpaySubscriptionRecord.findUnique({
      where: { razorpaySubscriptionId: subscription.id },
    });
    if (!record) return;

    await tx.razorpaySubscriptionRecord.update({
      where: { id: record.id },
      data: {
        paidCount: { increment: 1 },
        currentStart: subscription.current_start ? new Date(subscription.current_start * 1000) : undefined,
        currentEnd: subscription.current_end ? new Date(subscription.current_end * 1000) : undefined,
        chargeAt: subscription.charge_at ? new Date(subscription.charge_at * 1000) : undefined,
      },
    });

    await tx.paymentAuditLog.create({
      data: {
        tenantId: record.tenantId,
        event: AuditPaymentEvent.SUBSCRIPTION_RENEWED,
        razorpayId: subscription.id,
        description: `Subscription charged: ${subscription.id}`,
      },
    });
  }

  private async handleSubscriptionStatusChange(
    tx: Prisma.TransactionClient,
    payload: any,
    newStatus: string,
  ) {
    const subscription = payload.subscription?.entity;
    if (!subscription) return;

    const record = await tx.razorpaySubscriptionRecord.findUnique({
      where: { razorpaySubscriptionId: subscription.id },
    });
    if (!record) return;

    const eventMap: Record<string, AuditPaymentEvent> = {
      CANCELLED: AuditPaymentEvent.SUBSCRIPTION_CANCELLED,
      PAUSED: AuditPaymentEvent.SUBSCRIPTION_PAUSED,
      ACTIVE: AuditPaymentEvent.SUBSCRIPTION_RESUMED,
      COMPLETED: AuditPaymentEvent.SUBSCRIPTION_EXPIRED,
    };

    const auditEvent = eventMap[newStatus] ?? AuditPaymentEvent.WEBHOOK_RECEIVED;

    await tx.razorpaySubscriptionRecord.update({
      where: { id: record.id },
      data: {
        status: newStatus as any,
        endedAt: ['CANCELLED', 'COMPLETED', 'EXPIRED'].includes(newStatus) ? new Date() : undefined,
      },
    });

    let subscriptionStatus: string | undefined;
    if (newStatus === 'CANCELLED') subscriptionStatus = 'CANCELLED';
    else if (newStatus === 'PAUSED') subscriptionStatus = 'PAST_DUE';
    else if (newStatus === 'ACTIVE') subscriptionStatus = 'ACTIVE';
    else if (newStatus === 'COMPLETED') subscriptionStatus = 'EXPIRED';

    if (subscriptionStatus) {
      await tx.subscription.update({
        where: { id: record.subscriptionId },
        data: { status: subscriptionStatus as any },
      });
    }

    await tx.paymentAuditLog.create({
      data: {
        tenantId: record.tenantId,
        event: auditEvent,
        razorpayId: subscription.id,
        description: `Subscription ${newStatus.toLowerCase()}: ${subscription.id}`,
      },
    });
  }
}
