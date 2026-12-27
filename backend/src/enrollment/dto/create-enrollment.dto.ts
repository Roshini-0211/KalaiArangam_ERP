import { IsNotEmpty, IsUUID, IsOptional, IsString, IsNumber, Allow } from 'class-validator';

export class CreateEnrollmentDto {
  @IsNotEmpty()
  @IsUUID()
  studentId!: string;

  @IsNotEmpty()
  @IsUUID()
  batchId!: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @Allow()
  @IsOptional()
  @IsString()
  startDate?: string;

  @Allow()
  @IsOptional()
  @IsString()
  endDate?: string;

  @Allow()
  @IsOptional()
  @IsNumber()
  fee?: number;

  @Allow()
  @IsOptional()
  @IsUUID()
  feePlanId?: string;

  @IsOptional()
  @IsString()
  remarks?: string;
}
