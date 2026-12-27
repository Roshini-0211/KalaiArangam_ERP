import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, MinLength, IsNotEmpty, IsPhoneNumber, MaxLength, Matches } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { LeadSource, LeadStatus } from '@prisma/client';

export class CreateLeadDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsEmail()
  @Transform(({ value }) => value || undefined)
  email?: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @Matches(/^\d+$/, { message: 'phone must contain only digits' })
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  course?: string;

  @IsOptional()
  @IsUUID()
  @Transform(({ value }) => value || undefined)
  branchId?: string;

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  @Transform(({ value }) => value || undefined)
  assignedTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  nextFollowUp?: string;
}

export class UpdateLeadDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsEmail()
  @Transform(({ value }) => value || undefined)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @Matches(/^\d+$/, { message: 'phone must contain only digits' })
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  course?: string;

  @IsOptional()
  @IsUUID()
  @Transform(({ value }) => value || undefined)
  branchId?: string;

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  @Transform(({ value }) => value || undefined)
  assignedTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  nextFollowUp?: string;
}

export class QueryLeadDto {
  @IsOptional()
  @Type(() => Number)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  pageSize?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  assignedTo?: string;

  @IsOptional()
  @IsString()
  sortBy?: string;

  @IsOptional()
  @IsString()
  sortDir?: 'asc' | 'desc';
}

export class CreateFollowupDto {
  @IsString()
  @MaxLength(5000)
  notes!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  outcome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  nextDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactedVia?: string;
}

export class UpdateFollowupDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  outcome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  nextDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactedVia?: string;
}

export class AssignLeadDto {
  @IsUUID()
  assignedTo!: string;
}

export class ConvertLeadDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  studentName!: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  studentPhone?: string;

  @IsOptional()
  @IsEmail()
  studentEmail?: string;

  @IsOptional()
  @IsString()
  batchId?: string;
}

export class BulkAssignDto {
  @IsUUID('4', { each: true })
  leadIds!: string[];

  @IsUUID()
  assignedTo!: string;
}

export class BulkActionDto {
  @IsUUID('4', { each: true })
  leadIds!: string[];
}
