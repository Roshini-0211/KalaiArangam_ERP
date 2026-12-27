import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '@/database';
import { NotificationService } from '../notification/notification.service';
import { CatalogInquiryDto } from './dto/catalog.dto';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async getTenantBySlug(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        industry: true,
        logoUrl: true,
        phone: true,
        email: true,
        address: true,
        city: true,
        state: true,
        brand: {
          select: {
            primaryColor: true,
            secondaryColor: true,
            tagline: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Institution not found');
    }

    return tenant;
  }

  async getPublicFeePlans(slug: string) {
    const tenant = await this.getTenantBySlug(slug);

    const feePlans = await this.prisma.feePlan.findMany({
      where: {
        tenantId: tenant.id,
        isPublic: true,
        isActive: true,
      },
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
          },
        },
        discounts: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            type: true,
            value: true,
            code: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      message: 'Public fee plans retrieved',
      data: {
        tenant: {
          name: tenant.name,
          slug: tenant.slug,
          industry: tenant.industry,
          logoUrl: tenant.logoUrl,
          phone: tenant.phone,
          email: tenant.email,
          address: tenant.address,
          city: tenant.city,
          state: tenant.state,
          brand: tenant.brand,
        },
        feePlans: feePlans.map((fp) => ({
          id: fp.id,
          name: fp.name,
          description: fp.description,
          features: fp.features,
          feeType: fp.feeType,
          totalAmount: Number(fp.totalAmount),
          currency: fp.currency,
          installments: fp.installments,
          durationMonths: fp.durationMonths,
          greeting: fp.greeting,
          course: fp.course,
          discounts: fp.discounts.map((d) => ({
            ...d,
            value: Number(d.value),
          })),
        })),
      },
    };
  }

  async getPublicFeePlanDetail(slug: string, planId: string) {
    const tenant = await this.getTenantBySlug(slug);

    const feePlan = await this.prisma.feePlan.findFirst({
      where: {
        id: planId,
        tenantId: tenant.id,
        isPublic: true,
        isActive: true,
      },
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
          },
        },
        discounts: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            type: true,
            value: true,
            code: true,
          },
        },
      },
    });

    if (!feePlan) {
      throw new NotFoundException('Fee plan not found');
    }

    return {
      message: 'Public fee plan retrieved',
      data: {
        tenant: {
          name: tenant.name,
          slug: tenant.slug,
          industry: tenant.industry,
          logoUrl: tenant.logoUrl,
          phone: tenant.phone,
          email: tenant.email,
          brand: tenant.brand,
        },
        feePlan: {
          id: feePlan.id,
          name: feePlan.name,
          description: feePlan.description,
          features: feePlan.features,
          feeType: feePlan.feeType,
          totalAmount: Number(feePlan.totalAmount),
          currency: feePlan.currency,
          installments: feePlan.installments,
          durationMonths: feePlan.durationMonths,
          greeting: feePlan.greeting,
          course: feePlan.course,
          discounts: feePlan.discounts.map((d) => ({
            ...d,
            value: Number(d.value),
          })),
        },
      },
    };
  }

  async submitInquiry(slug: string, dto: CatalogInquiryDto) {
    const tenant = await this.getTenantBySlug(slug);

    const feePlan = await this.prisma.feePlan.findFirst({
      where: {
        id: dto.feePlanId,
        tenantId: tenant.id,
        isPublic: true,
        isActive: true,
      },
      include: {
        course: { select: { name: true } },
      },
    });

    if (!feePlan) {
      throw new NotFoundException('Fee plan not found');
    }

    const lead = await this.prisma.lead.create({
      data: {
        tenantId: tenant.id,
        name: dto.name,
        phone: dto.phone,
        email: dto.email,
        course: feePlan.course?.name || feePlan.name,
        source: 'PUBLIC_INQUIRY',
        status: 'NEW',
        notes: dto.message
          ? `Inquiry for plan: ${feePlan.name}\nMessage: ${dto.message}`
          : `Inquiry for plan: ${feePlan.name}`,
      },
    });

    try {
      await this.notificationService.sendNotification(
        {
          title: 'New Public Inquiry',
          body: `${dto.name} inquired about "${feePlan.name}" (₹${Number(feePlan.totalAmount)})`,
          link: '/owner/leads',
        },
        tenant.id,
      );
    } catch (err) {
      this.logger.warn(`Notification failed for inquiry: ${(err as Error).message}`);
    }

    return {
      message: 'Inquiry submitted successfully',
      data: {
        leadId: lead.id,
        planName: feePlan.name,
        tenantName: tenant.name,
      },
    };
  }
}
