import { Module } from '@nestjs/common';
import { PrismaModule } from '@/database/prisma.module';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';
import { RazorpayService } from '../billing/razorpay.service';

@Module({
  imports: [PrismaModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService, RazorpayService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
