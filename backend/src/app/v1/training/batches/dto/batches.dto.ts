import { IsBoolean, IsDate, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min, MinLength, ValidateNested, ArrayMinSize } from 'class-validator';
import { Type } from 'class-transformer';
import { BatchStatus, DayOfWeek } from '@prisma/client';

export class CreateBatchDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateBatchScheduleDto)
  schedules?: CreateBatchScheduleDto[];
}

export class UpdateBatchDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class UpdateBatchStatusDto {
  @IsEnum(BatchStatus)
  status!: BatchStatus;
}

export class AssignTrainerDto {
  @IsUUID()
  trainerId!: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class QueryBatchDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(BatchStatus)
  status?: BatchStatus;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsString()
  sortBy?: string;

  @IsOptional()
  @IsString()
  sortDir?: 'asc' | 'desc';
}

export class RemoveTrainerDto {
  @IsUUID()
  trainerId!: string;
}

export class DuplicateBatchDto {
  @IsString()
  @MinLength(2)
  name!: string;
}

export class CreateBatchScheduleDto {
  @IsEnum(DayOfWeek)
  dayOfWeek!: DayOfWeek;

  @IsString()
  @MinLength(4)
  startTime!: string;

  @IsString()
  @MinLength(4)
  endTime!: string;

  @IsOptional()
  @IsString()
  room?: string;
}

export class UpdateBatchScheduleDto {
  @IsOptional()
  @IsEnum(DayOfWeek)
  dayOfWeek?: DayOfWeek;

  @IsOptional()
  @IsString()
  @MinLength(4)
  startTime?: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  endTime?: string;

  @IsOptional()
  @IsString()
  room?: string;
}

export class BulkEnrollStudentDto {
  @IsUUID('4', { each: true })
  @ArrayMinSize(1)
  studentIds!: string[];
}

export class EnrollStudentDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;
}

export class GenerateSessionsDto {
  @Type(() => Date)
  @IsDate()
  dateFrom!: Date;

  @Type(() => Date)
  @IsDate()
  dateTo!: Date;
}
