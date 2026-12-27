import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { NotificationModule } from './notification/notification.module';
import { TrainingModule } from './training/training.module';
import { RbacModule } from './rbac/rbac.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { ClassModule } from './class/class.module';
import { SecurityModule } from './security/security.module';
import { DashboardModule } from './dashboard/dashboard.module';

import { ReportsModule } from './reports/reports.module';
import { BulkModule } from './bulk/bulk.module';
import { LeadModule } from './lead/lead.module';
import { InvoiceModule } from './invoice/invoice.module';
import { FeePlanModule } from './fee-plan/fee-plan.module';
import { SearchModule } from './reporting/search/search.module';
import { StudentsModule } from './students/students.module';
import { SeedModule } from './seed/seed.module';
import { AttendanceModule } from './attendance/attendance.module';
import { SupportModule } from './support/support.module';
import { CatalogModule } from './catalog/catalog.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { BillingModule } from './billing/billing.module';
import { RevenueModule } from './revenue/revenue.module';

@Module({
  imports: [
    AuthModule,
    MailModule,
    NotificationModule,
    TrainingModule,
    RbacModule,
    OnboardingModule,
    ClassModule,
    AttendanceModule,
    SecurityModule,
    SupportModule,
    InvoiceModule,
    FeePlanModule,
    DashboardModule,
    ReportsModule,
    BulkModule,
    SearchModule,
    StudentsModule,
    LeadModule,
    SeedModule,
    CatalogModule,
    SubscriptionModule,
    BillingModule,
    RevenueModule,
  ],
})
export class V1Module { }