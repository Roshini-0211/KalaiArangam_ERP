import { Module } from '@nestjs/common';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';
import { NotificationModule } from '@/app/v1/notification/notification.module';

@Module({
  imports: [NotificationModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
