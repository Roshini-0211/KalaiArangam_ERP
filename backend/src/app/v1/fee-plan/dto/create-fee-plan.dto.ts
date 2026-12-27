import { IsString, IsNumber, IsOptional, IsInt, IsBoolean, IsArray } from 'class-validator';

export class CreateFeePlanDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsString()
  courseId?: string;

  @IsString()
  name!: string;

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

  @IsString()
  feeType!: string;

  @IsNumber()
  totalAmount!: number;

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
  isPublic?: boolean;

  @IsOptional()
  @IsString()
  greeting?: string;
}
