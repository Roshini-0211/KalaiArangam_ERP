import { IsString, IsOptional, IsNumber, IsInt, IsBoolean, IsArray } from 'class-validator';

export class UpdateFeePlanDto {
  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsOptional()
  @IsString()
  courseId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  template?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  pdfUrl?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  features?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  benefits?: string[];

  @IsOptional()
  @IsArray()
  hookWords?: string[];

  @IsOptional()
  highlightFields?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  feeType?: string;

  @IsOptional()
  @IsNumber()
  totalAmount?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsInt()
  installments?: number;

  @IsOptional()
  @IsInt()
  durationMonths?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsString()
  greeting?: string;
}
