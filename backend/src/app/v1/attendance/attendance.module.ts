import { Module } from '@nestjs/common';
import { AttendanceModule as ClassAttendanceModule } from '@/app/v1/class/attendance/attendance.module';
import { AttendanceController } from './attendance.controller';

@Module({
  imports: [ClassAttendanceModule],
  controllers: [AttendanceController],
})
export class AttendanceModule {}
