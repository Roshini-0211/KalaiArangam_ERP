import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { RazorpayService } from '../billing/razorpay.service';
import {
  RAZORPAY_SUBSCRIPTION_INTERVALS,
  RAZORPAY_SUBSCRIPTION_COUNTS,
  DEFAULT_CURRENCY,
} from '../billing/billing.constants';
import { RazorpaySubscriptionStatus, AuditPaymentEvent } from '../billing/billing.enums';
import { AuditService } from '@/app/v1/security/audit.service';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayService,
    private readonly audit: AuditService,
  ) {}

  async getCurrent(user: AuthenticatedUser) {
    if (!user.tenantId) return null;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { createdAt: true },
    });
    if (!tenant) return null;

    const accountCreated = new Date(tenant.createdAt);
    accountCreated.setHours(0, 0, 0, 0);

    let subscription = await this.prisma.subscription.findFirst({
      where: { tenantId: user.tenantId },
      include: {
        plan: {
          include: {
            features: true,
            modules: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!subscription) {
      const defaultPlan = await this.prisma.plan.findFirst({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      });

      if (defaultPlan) {
        const now = new Date();
        const trialDays = defaultPlan.trialDays ?? 15;
        const trialEndsAt = trialDays > 0
          ? new Date(accountCreated.getTime() + trialDays * 86_400_000)
          : null;
        const endDate = new Date(accountCreated.getTime() + trialDays * 86_400_000);

        const trialExpired = trialEndsAt && now > trialEndsAt;

        subscription = await this.prisma.subscription.create({
          data: {
            tenantId: user.tenantId,
            planId: defaultPlan.id,
            status: trialExpired ? 'EXPIRED' : (trialDays > 0 ? 'TRIAL' : 'ACTIVE'),
            startDate: accountCreated,
            endDate,
            trialEndsAt,
            cancelledAt: trialExpired ? now : null,
          },
          include: {
            plan: {
              include: {
                features: true,
                modules: true,
              },
            },
          },
        });
      }
    }

    if (!subscription) return null;

    const now = new Date();
    const trialDays = subscription.plan.trialDays ?? 15;
    const effectiveEndDate = new Date(accountCreated.getTime() + trialDays * 86_400_000);
    const effectiveTrialEndsAt = trialDays > 0 ? effectiveEndDate : null;

    const daysRemaining =
      subscription.status === 'TRIAL' && effectiveTrialEndsAt
        ? Math.max(0, Math.ceil((effectiveTrialEndsAt.getTime() - now.getTime()) / 86_400_000))
        : null;

    return {
      id: subscription.id,
      tenantId: subscription.tenantId,
      planId: subscription.planId,
      status: subscription.status,
      startDate: accountCreated,
      endDate: effectiveEndDate,
      trialEndsAt: effectiveTrialEndsAt,
      cancelledAt: subscription.cancelledAt,
      autoRenew: subscription.autoRenew,
      daysRemaining,
      plan: {
        id: subscription.plan.id,
        name: subscription.plan.name,
        slug: subscription.plan.slug,
        description: subscription.plan.description,
        interval: subscription.plan.interval,
        price: Number(subscription.plan.price),
        currency: subscription.plan.currency,
        trialDays: subscription.plan.trialDays,
        maxUsers: subscription.plan.maxUsers,
        maxBranches: subscription.plan.maxBranches,
        maxStudents: subscription.plan.maxStudents,
        isActive: subscription.plan.isActive,
        sortOrder: subscription.plan.sortOrder,
        features: subscription.plan.features.map((f) => ({
          id: f.id,
          feature: f.feature,
          value: f.value,
          isEnabled: f.isEnabled,
        })),
        modules: subscription.plan.modules.map((m) => ({
          id: m.id,
          module: m.module,
          isActive: m.isActive,
        })),
      },
    };
  }

  async getPlans() {
    const plans = await this.prisma.plan.findMany({
      where: { isActive: true },
      include: {
        features: true,
        modules: true,
      },
      orderBy: { sortOrder: 'asc' },
    });

    return plans.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      interval: p.interval,
      price: Number(p.price),
      currency: p.currency,
      trialDays: p.trialDays,
      maxUsers: p.maxUsers,
      maxBranches: p.maxBranches,
      maxStudents: p.maxStudents,
      isActive: p.isActive,
      sortOrder: p.sortOrder,
      features: p.features.map((f) => ({
        id: f.id,
        feature: f.feature,
        value: f.value,
        isEnabled: f.isEnabled,
      })),
      modules: p.modules.map((m) => ({
        id: m.id,
        module: m.module,
        isActive: m.isActive,
      })),
    }));
  }

  async activate(user: AuthenticatedUser, planId: string) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const [plan, tenant] = await Promise.all([
      this.prisma.plan.findUnique({ where: { id: planId } }),
      this.prisma.tenant.findUnique({
        where: { id: user.tenantId },
        select: { createdAt: true },
      }),
    ]);
    if (!plan) throw new NotFoundException('Plan not found');
    if (!tenant) throw new NotFoundException('Tenant not found');

    const accountCreated = new Date(tenant.createdAt);
    accountCreated.setHours(0, 0, 0, 0);

    const trialDays = plan.trialDays ?? 15;
    const trialEndsAt = trialDays > 0
      ? new Date(accountCreated.getTime() + trialDays * 86_400_000)
      : null;
    const endDate = new Date(accountCreated.getTime() + trialDays * 86_400_000);
    const now = new Date();

    const subscription = await this.prisma.subscription.create({
      data: {
        tenantId: user.tenantId,
        planId,
        status: trialDays > 0 ? 'TRIAL' : 'ACTIVE',
        startDate: accountCreated,
        endDate,
        trialEndsAt,
      },
      include: {
        plan: {
          include: {
            features: true,
            modules: true,
          },
        },
      },
    });

    const daysRemaining =
      subscription.status === 'TRIAL' && trialEndsAt
        ? Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / 86_400_000))
        : null;

    return {
      id: subscription.id,
      tenantId: subscription.tenantId,
      planId: subscription.planId,
      status: subscription.status,
      startDate: accountCreated,
      endDate,
      trialEndsAt,
      cancelledAt: subscription.cancelledAt,
      autoRenew: subscription.autoRenew,
      daysRemaining,
      plan: {
        id: subscription.plan.id,
        name: subscription.plan.name,
        slug: subscription.plan.slug,
        description: subscription.plan.description,
        interval: subscription.plan.interval,
        price: Number(subscription.plan.price),
        currency: subscription.plan.currency,
        trialDays: subscription.plan.trialDays,
        maxUsers: subscription.plan.maxUsers,
        maxBranches: subscription.plan.maxBranches,
        maxStudents: subscription.plan.maxStudents,
        isActive: subscription.plan.isActive,
        sortOrder: subscription.plan.sortOrder,
        features: subscription.plan.features.map((f) => ({
          id: f.id,
          feature: f.feature,
          value: f.value,
          isEnabled: f.isEnabled,
        })),
        modules: subscription.plan.modules.map((m) => ({
          id: m.id,
          module: m.module,
          isActive: m.isActive,
        })),
      },
    };
  }

  async createRazorpaySubscription(
    user: AuthenticatedUser,
    planId: string,
  ): Promise<{ subscriptionId: string; razorpaySubscriptionId: string; shortUrl: string | null; keyId: string }> {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan not found');

    const existingRazorpayRecord = await this.prisma.razorpaySubscriptionRecord.findFirst({
      where: {
        tenantId: user.tenantId,
        status: { in: [RazorpaySubscriptionStatus.CREATED, RazorpaySubscriptionStatus.AUTHENTICATED, RazorpaySubscriptionStatus.ACTIVE] },
      },
    });
    if (existingRazorpayRecord) {
      throw new BadRequestException('An active Razorpay subscription already exists for this tenant');
    }

    const amountPaise = this.razorpay.rupeesToPaise(Number(plan.price));
    const period = RAZORPAY_SUBSCRIPTION_INTERVALS[plan.interval];
    if (!period) {
      throw new BadRequestException(`Unsupported plan interval: ${plan.interval}`);
    }

    let razorpayPlanId: string;

    try {
      const razorpayPlan = await this.razorpay.createPlan({
        period: period as 'monthly' | 'yearly',
        interval: 1,
        item: {
          name: plan.name,
          amount: amountPaise,
          currency: plan.currency ?? DEFAULT_CURRENCY,
          description: plan.description ?? undefined,
        },
      });
      razorpayPlanId = razorpayPlan.id;
      this.logger.log(`Razorpay plan created: ${razorpayPlanId} for plan ${planId}`);
    } catch (err) {
      this.logger.error(`Failed to create Razorpay plan for plan ${planId}`, err);
      throw new BadRequestException('Failed to create plan on Razorpay');
    }

    const totalCount = RAZORPAY_SUBSCRIPTION_COUNTS[plan.interval];

    let razorpaySubscription: any;
    try {
      razorpaySubscription = await this.razorpay.createSubscription({
        planId: razorpayPlanId,
        totalCount,
        quantity: 1,
        customer_notify: false,
        notes: {
          tenantId: user.tenantId,
          planId,
          planName: plan.name,
        },
      });
      this.logger.log(`Razorpay subscription created: ${razorpaySubscription.id}`);
    } catch (err) {
      this.logger.error(`Failed to create Razorpay subscription for plan ${planId}`, err);
      throw new BadRequestException('Failed to create subscription on Razorpay');
    }

    const rzpStatus = this.mapRazorpayStatus(razorpaySubscription.status);

    const result = await this.prisma.$transaction(async (tx) => {
      let subscription = await tx.subscription.findFirst({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: 'desc' },
      });

      if (!subscription) {
        const now = new Date();
        subscription = await tx.subscription.create({
          data: {
            tenantId: user.tenantId,
            planId,
            status: 'ACTIVE',
            startDate: now,
            endDate: new Date(now.getTime() + 365 * 86_400_000),
          },
        });
      }

      await tx.subscription.update({
        where: { id: subscription.id },
        data: { planId },
      });

      const record = await tx.razorpaySubscriptionRecord.upsert({
        where: { razorpaySubscriptionId: razorpaySubscription.id },
        create: {
          tenantId: user.tenantId,
          subscriptionId: subscription.id,
          razorpaySubscriptionId: razorpaySubscription.id,
          razorpayPlanId,
          status: rzpStatus,
          shortUrl: razorpaySubscription.short_url ?? null,
          totalCount,
          paidCount: razorpaySubscription.paid_count ?? 0,
          remainingCount: razorpaySubscription.remaining_count ?? totalCount,
          startAt: razorpaySubscription.start_at ? new Date(razorpaySubscription.start_at * 1000) : null,
          chargeAt: razorpaySubscription.charge_at ? new Date(razorpaySubscription.charge_at * 1000) : null,
          currentStart: razorpaySubscription.current_start ? new Date(razorpaySubscription.current_start * 1000) : null,
          currentEnd: razorpaySubscription.current_end ? new Date(razorpaySubscription.current_end * 1000) : null,
          razorpayResponse: razorpaySubscription,
        },
        update: {
          status: rzpStatus,
          shortUrl: razorpaySubscription.short_url ?? null,
          totalCount,
          paidCount: razorpaySubscription.paid_count ?? 0,
          remainingCount: razorpaySubscription.remaining_count ?? totalCount,
          razorpayResponse: razorpaySubscription,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: subscription.id,
          action: 'RAZORPAY_SUBSCRIPTION_CREATED',
          newStatus: 'ACTIVE',
          metadata: {
            razorpaySubscriptionId: razorpaySubscription.id,
            razorpayPlanId,
            shortUrl: razorpaySubscription.short_url,
          },
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          event: AuditPaymentEvent.SUBSCRIPTION_CREATED,
          razorpayId: razorpaySubscription.id,
          description: `Razorpay subscription created for plan ${plan.name}`,
          metadata: {
            subscriptionId: subscription.id,
            planId,
            razorpayPlanId,
          },
        },
      });

      return {
        subscriptionId: subscription.id,
        razorpaySubscriptionId: record.razorpaySubscriptionId,
        shortUrl: record.shortUrl,
        keyId: this.razorpay.getPublicKeyId(),
      };
    });

    this.logger.log(`Razorpay subscription setup complete for tenant ${user.tenantId}: ${result.razorpaySubscriptionId}`);
    return result;
  }

  async cancelSubscription(user: AuthenticatedUser, subscriptionId: string, reason?: string): Promise<void> {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const record = await this.prisma.razorpaySubscriptionRecord.findFirst({
      where: { subscriptionId, tenantId: user.tenantId },
    });
    if (!record) throw new NotFoundException('Razorpay subscription record not found');

    const terminalStates: string[] = ['CANCELLED', 'COMPLETED', 'EXPIRED'];
    if (terminalStates.includes(record.status)) {
      throw new BadRequestException(`Subscription is already ${record.status.toLowerCase()}`);
    }

    await this.razorpay.cancelSubscription(record.razorpaySubscriptionId, false);

    await this.prisma.$transaction(async (tx) => {
      await tx.razorpaySubscriptionRecord.update({
        where: { id: record.id },
        data: { status: 'CANCELLED' },
      });

      await tx.subscription.update({
        where: { id: subscriptionId },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          autoRenew: false,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId,
          action: 'CANCELLED',
          previousStatus: 'ACTIVE',
          newStatus: 'CANCELLED',
          metadata: { reason, razorpaySubscriptionId: record.razorpaySubscriptionId },
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          event: AuditPaymentEvent.SUBSCRIPTION_CANCELLED,
          razorpayId: record.razorpaySubscriptionId,
          description: reason ?? 'Subscription cancelled by user',
        },
      });
    });

    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: 'SUBSCRIPTION_CHANGE',
      entity: 'Subscription',
      entityId: subscriptionId,
      oldValues: { status: record.status },
      newValues: { status: 'CANCELLED' },
    });

    this.logger.log(`Subscription ${subscriptionId} cancelled for tenant ${user.tenantId}`);
  }

  async pauseSubscription(user: AuthenticatedUser, subscriptionId: string): Promise<void> {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const record = await this.prisma.razorpaySubscriptionRecord.findFirst({
      where: { subscriptionId, tenantId: user.tenantId },
    });
    if (!record) throw new NotFoundException('Razorpay subscription record not found');

    if (record.status !== 'ACTIVE') {
      throw new BadRequestException(`Cannot pause subscription in ${record.status.toLowerCase()} state`);
    }

    await this.razorpay.pauseSubscription(record.razorpaySubscriptionId);

    await this.prisma.$transaction(async (tx) => {
      await tx.razorpaySubscriptionRecord.update({
        where: { id: record.id },
        data: { status: 'PAUSED' },
      });

      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: 'PAST_DUE' },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId,
          action: 'PAUSED',
          previousStatus: 'ACTIVE',
          newStatus: 'PAST_DUE',
          metadata: { razorpaySubscriptionId: record.razorpaySubscriptionId },
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          event: AuditPaymentEvent.SUBSCRIPTION_PAUSED,
          razorpayId: record.razorpaySubscriptionId,
          description: 'Subscription paused by user',
        },
      });
    });

    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: 'SUBSCRIPTION_CHANGE',
      entity: 'Subscription',
      entityId: subscriptionId,
      oldValues: { status: record.status },
      newValues: { status: 'PAUSED' },
    });

    this.logger.log(`Subscription ${subscriptionId} paused for tenant ${user.tenantId}`);
  }

  async resumeSubscription(user: AuthenticatedUser, subscriptionId: string): Promise<void> {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const record = await this.prisma.razorpaySubscriptionRecord.findFirst({
      where: { subscriptionId, tenantId: user.tenantId },
    });
    if (!record) throw new NotFoundException('Razorpay subscription record not found');

    if (record.status !== 'PAUSED') {
      throw new BadRequestException(`Cannot resume subscription in ${record.status.toLowerCase()} state`);
    }

    await this.razorpay.resumeSubscription(record.razorpaySubscriptionId);

    await this.prisma.$transaction(async (tx) => {
      await tx.razorpaySubscriptionRecord.update({
        where: { id: record.id },
        data: { status: 'ACTIVE' },
      });

      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: 'ACTIVE' },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId,
          action: 'RESUMED',
          previousStatus: 'PAST_DUE',
          newStatus: 'ACTIVE',
          metadata: { razorpaySubscriptionId: record.razorpaySubscriptionId },
        },
      });

      await tx.paymentAuditLog.create({
        data: {
          tenantId: user.tenantId,
          event: AuditPaymentEvent.SUBSCRIPTION_RESUMED,
          razorpayId: record.razorpaySubscriptionId,
          description: 'Subscription resumed by user',
        },
      });
    });

    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId,
      action: 'SUBSCRIPTION_CHANGE',
      entity: 'Subscription',
      entityId: subscriptionId,
      oldValues: { status: record.status },
      newValues: { status: 'ACTIVE' },
    });

    this.logger.log(`Subscription ${subscriptionId} resumed for tenant ${user.tenantId}`);
  }

  async getSubscriptionHistory(user: AuthenticatedUser, subscriptionId?: string) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        id: subscriptionId ?? undefined,
        tenantId: user.tenantId,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!subscription) throw new NotFoundException('Subscription not found');

    const history = await this.prisma.subscriptionHistory.findMany({
      where: { subscriptionId: subscription.id },
      orderBy: { createdAt: 'desc' },
    });

    return history.map((h) => ({
      id: h.id,
      action: h.action,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      metadata: h.metadata,
      createdAt: h.createdAt,
    }));
  }

  async getSubscriptionInvoices(user: AuthenticatedUser, subscriptionId?: string) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        id: subscriptionId ?? undefined,
        tenantId: user.tenantId,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!subscription) throw new NotFoundException('Subscription not found');

    const invoices = await this.prisma.subscriptionInvoice.findMany({
      where: { subscriptionId: subscription.id },
      include: { payments: true },
      orderBy: { createdAt: 'desc' },
    });

    return invoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      amount: Number(inv.amount),
      tax: Number(inv.tax),
      totalAmount: Number(inv.totalAmount),
      currency: inv.currency,
      status: inv.status,
      dueDate: inv.dueDate,
      paidAt: inv.paidAt,
      pdfUrl: inv.pdfUrl,
      payments: inv.payments.map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        status: p.status,
        gatewayRef: p.gatewayRef,
        paidAt: p.paidAt,
      })),
      createdAt: inv.createdAt,
    }));
  }

  async synchronizeSubscriptionStatus(user: AuthenticatedUser): Promise<void> {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');
    const record = await this.prisma.razorpaySubscriptionRecord.findFirst({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new NotFoundException('No Razorpay subscription record found for this tenant');
    }

    const razorpaySubscription = await this.razorpay.fetchSubscription(record.razorpaySubscriptionId);
    const remoteStatus = this.mapRazorpayStatus(razorpaySubscription.status);

    if (remoteStatus !== record.status) {
      this.logger.log(
        `Status mismatch for subscription ${record.razorpaySubscriptionId}: local=${record.status}, remote=${remoteStatus}. Syncing...`,
      );

      await this.prisma.$transaction(async (tx) => {
        const prevStatus = record.status;

        await tx.razorpaySubscriptionRecord.update({
          where: { id: record.id },
          data: {
            status: remoteStatus,
            currentStart: razorpaySubscription.current_start
              ? new Date(razorpaySubscription.current_start * 1000)
              : undefined,
            currentEnd: razorpaySubscription.current_end
              ? new Date(razorpaySubscription.current_end * 1000)
              : undefined,
            paidCount: razorpaySubscription.paid_count ?? record.paidCount,
            remainingCount: razorpaySubscription.remaining_count ?? record.remainingCount,
            razorpayResponse: razorpaySubscription,
          },
        });

        let localStatus: string;
        switch (remoteStatus) {
          case RazorpaySubscriptionStatus.ACTIVE:
            localStatus = 'ACTIVE';
            break;
          case RazorpaySubscriptionStatus.PAUSED:
          case RazorpaySubscriptionStatus.HALTED:
            localStatus = 'PAST_DUE';
            break;
          case RazorpaySubscriptionStatus.CANCELLED:
            localStatus = 'CANCELLED';
            break;
          case RazorpaySubscriptionStatus.COMPLETED:
          case RazorpaySubscriptionStatus.EXPIRED:
            localStatus = 'EXPIRED';
            break;
          default:
            localStatus = 'ACTIVE';
        }

        await tx.subscription.update({
          where: { id: record.subscriptionId },
          data: { status: localStatus as any },
        });

        await tx.subscriptionHistory.create({
          data: {
            subscriptionId: record.subscriptionId,
            action: 'SYNCED',
            previousStatus: prevStatus as any,
            newStatus: remoteStatus as any,
            metadata: { razorpaySubscriptionId: record.razorpaySubscriptionId },
          },
        });
      });
    }

    this.logger.log(`Subscription status synchronized for tenant ${user.tenantId}: ${remoteStatus}`);
  }

  async handleSubscriptionWebhook(razorpaySubscriptionId: string, eventType: string): Promise<void> {
    const record = await this.prisma.razorpaySubscriptionRecord.findUnique({
      where: { razorpaySubscriptionId },
    });
    if (!record) {
      this.logger.warn(`Webhook received for unknown subscription: ${razorpaySubscriptionId}`);
      return;
    }

    this.logger.log(`Processing webhook event ${eventType} for subscription ${razorpaySubscriptionId}`);

    const razorpaySubscription = await this.razorpay.fetchSubscription(razorpaySubscriptionId);

    switch (eventType) {
      case 'subscription.activated': {
        await this.prisma.$transaction(async (tx) => {
          const prevStatus = record.status;
          const updated = await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              status: RazorpaySubscriptionStatus.ACTIVE,
              currentStart: razorpaySubscription.current_start
                ? new Date(razorpaySubscription.current_start * 1000)
                : undefined,
              currentEnd: razorpaySubscription.current_end
                ? new Date(razorpaySubscription.current_end * 1000)
                : undefined,
              razorpayResponse: razorpaySubscription,
            },
          });

          await tx.subscription.update({
            where: { id: record.subscriptionId },
            data: { status: 'ACTIVE', autoRenew: true },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'ACTIVATED',
              previousStatus: prevStatus as any,
              newStatus: RazorpaySubscriptionStatus.ACTIVE as any,
              metadata: { razorpaySubscriptionId, eventType },
            },
          });

          await tx.paymentAuditLog.create({
            data: {
              tenantId: record.tenantId,
              event: AuditPaymentEvent.SUBSCRIPTION_CREATED,
              razorpayId: razorpaySubscriptionId,
              description: `AutoPay subscription activated via Razorpay mandate`,
              metadata: {
                subscriptionId: record.subscriptionId,
                razorpayPlanId: record.razorpayPlanId,
                previousStatus: prevStatus,
              },
            },
          });
        });
        break;
      }

      case 'subscription.completed': {
        await this.prisma.$transaction(async (tx) => {
          await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              status: RazorpaySubscriptionStatus.COMPLETED,
              endedAt: new Date(),
              razorpayResponse: razorpaySubscription,
            },
          });

          await tx.subscription.update({
            where: { id: record.subscriptionId },
            data: { status: 'EXPIRED' },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'COMPLETED',
              previousStatus: record.status as any,
              newStatus: RazorpaySubscriptionStatus.COMPLETED as any,
              metadata: { razorpaySubscriptionId, eventType },
            },
          });
        });
        break;
      }

      case 'subscription.cancelled': {
        await this.prisma.$transaction(async (tx) => {
          await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              status: RazorpaySubscriptionStatus.CANCELLED,
              endedAt: new Date(),
              razorpayResponse: razorpaySubscription,
            },
          });

          await tx.subscription.update({
            where: { id: record.subscriptionId },
            data: { status: 'CANCELLED', autoRenew: false },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'CANCELLED',
              previousStatus: record.status as any,
              newStatus: RazorpaySubscriptionStatus.CANCELLED as any,
              metadata: { razorpaySubscriptionId, eventType },
            },
          });
        });
        break;
      }

      case 'subscription.paused': {
        await this.prisma.$transaction(async (tx) => {
          await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: { status: RazorpaySubscriptionStatus.PAUSED, razorpayResponse: razorpaySubscription },
          });

          await tx.subscription.update({
            where: { id: record.subscriptionId },
            data: { status: 'PAST_DUE' },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'PAUSED',
              previousStatus: record.status as any,
              newStatus: RazorpaySubscriptionStatus.PAUSED as any,
              metadata: { razorpaySubscriptionId, eventType },
            },
          });
        });
        break;
      }

      case 'subscription.resumed': {
        await this.prisma.$transaction(async (tx) => {
          await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              status: RazorpaySubscriptionStatus.ACTIVE,
              razorpayResponse: razorpaySubscription,
            },
          });

          await tx.subscription.update({
            where: { id: record.subscriptionId },
            data: { status: 'ACTIVE' },
          });

          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'RESUMED',
              previousStatus: record.status as any,
              newStatus: RazorpaySubscriptionStatus.ACTIVE as any,
              metadata: { razorpaySubscriptionId, eventType },
            },
          });
        });
        break;
      }

      case 'subscription.charged': {
        const payment = razorpaySubscription?.payment ?? null;
        const amountPaise = payment?.amount ?? 0;
        const amountRupees = this.razorpay.paiseToRupees(amountPaise);

        await this.prisma.$transaction(async (tx) => {
          await tx.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              paidCount: { increment: 1 },
              remainingCount: record.remainingCount != null
                ? { decrement: 1 }
                : undefined,
              razorpayResponse: razorpaySubscription,
            },
          });

          const subscription = await tx.subscription.findUnique({
            where: { id: record.subscriptionId },
            include: { plan: { select: { name: true, price: true, interval: true } } },
          });

          const invNumber = `SUB-${record.tenantId.slice(0, 6)}-${Date.now()}`;
          const invoice = await tx.subscriptionInvoice.create({
            data: {
              subscriptionId: record.subscriptionId,
              invoiceNumber: invNumber,
              amount: amountRupees,
              tax: new Prisma.Decimal(0),
              totalAmount: new Prisma.Decimal(amountRupees),
              currency: payment?.currency ?? 'INR',
              status: 'PAID' as any,
              dueDate: new Date(),
              paidAt: new Date(),
            },
          });

          await tx.subscriptionPayment.create({
            data: {
              subscriptionId: record.subscriptionId,
              invoiceId: invoice.id,
              amount: amountRupees,
              currency: payment?.currency ?? 'INR',
              status: 'SUCCESS',
              gatewayRef: payment?.id ?? null,
              gatewayResponse: payment ?? {},
              paidAt: new Date(),
            },
          });

          const planName = subscription?.plan?.name ?? 'Standard';
          await tx.subscriptionHistory.create({
            data: {
              subscriptionId: record.subscriptionId,
              action: 'PAYMENT_RECEIVED',
              previousStatus: subscription?.status as any ?? 'ACTIVE',
              newStatus: 'ACTIVE' as any,
              metadata: {
                amount: amountRupees,
                invoiceNumber: invNumber,
                razorpayPaymentId: payment?.id,
                planName,
              },
            },
          });

          await tx.paymentAuditLog.create({
            data: {
              tenantId: record.tenantId,
              event: AuditPaymentEvent.SUBSCRIPTION_RENEWED,
              razorpayId: razorpaySubscriptionId,
              amount: amountPaise,
              description: `Subscription charge of ${amountRupees} for ${planName}`,
              metadata: {
                invoiceId: invoice.id,
                invoiceNumber: invNumber,
              },
            },
          });
        });
        break;
      }

      case 'subscription.updated': {
        const rzpStatus = this.mapRazorpayStatus(razorpaySubscription.status);
        if (rzpStatus !== record.status) {
          await this.prisma.razorpaySubscriptionRecord.update({
            where: { id: record.id },
            data: {
              status: rzpStatus,
              currentStart: razorpaySubscription.current_start
                ? new Date(razorpaySubscription.current_start * 1000)
                : undefined,
              currentEnd: razorpaySubscription.current_end
                ? new Date(razorpaySubscription.current_end * 1000)
                : undefined,
              paidCount: razorpaySubscription.paid_count ?? record.paidCount,
              remainingCount: razorpaySubscription.remaining_count ?? record.remainingCount,
              razorpayResponse: razorpaySubscription,
            },
          });
        }
        break;
      }

      default:
        this.logger.log(`Unhandled webhook event type: ${eventType} for subscription ${razorpaySubscriptionId}`);
    }
  }

  private mapRazorpayStatus(razorpayStatus: string): RazorpaySubscriptionStatus {
    const normalized = razorpayStatus.toUpperCase();
    switch (normalized) {
      case 'CREATED':
        return RazorpaySubscriptionStatus.CREATED;
      case 'AUTHENTICATED':
        return RazorpaySubscriptionStatus.AUTHENTICATED;
      case 'ACTIVE':
        return RazorpaySubscriptionStatus.ACTIVE;
      case 'PENDING':
        return RazorpaySubscriptionStatus.PENDING;
      case 'HALTED':
        return RazorpaySubscriptionStatus.HALTED;
      case 'CANCELLED':
        return RazorpaySubscriptionStatus.CANCELLED;
      case 'COMPLETED':
        return RazorpaySubscriptionStatus.COMPLETED;
      case 'EXPIRED':
        return RazorpaySubscriptionStatus.EXPIRED;
      case 'PAUSED':
        return RazorpaySubscriptionStatus.PAUSED;
      default:
        this.logger.warn(`Unknown Razorpay subscription status: ${razorpayStatus}, defaulting to PENDING`);
        return RazorpaySubscriptionStatus.PENDING;
    }
  }
}
