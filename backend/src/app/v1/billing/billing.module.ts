import { Module } from '@nestjs/common';
import { PrismaModule } from '@/database/prisma.module';
import { NotificationModule } from '@/app/v1/notification/notification.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaymentsController } from './payments.controller';
import { RazorpayService } from './razorpay.service';
import { WebhookController } from './webhook.controller';

@Module({
  imports: [PrismaModule, NotificationModule],
  controllers: [BillingController, PaymentsController, WebhookController],
  providers: [BillingService, RazorpayService],
  exports: [BillingService, RazorpayService],
})
export class BillingModule {}
