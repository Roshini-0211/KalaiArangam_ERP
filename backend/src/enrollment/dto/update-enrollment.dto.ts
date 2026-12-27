import { IsOptional, IsUUID, IsString, IsNumber } from 'class-validator';

export class UpdateEnrollmentDto {
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsNumber()
  fee?: number;

  @IsOptional()
  @IsUUID()
  feePlanId?: string;
}
