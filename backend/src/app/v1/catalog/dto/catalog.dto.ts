import { IsString, IsNotEmpty, IsOptional, IsEmail } from 'class-validator';

export class CatalogInquiryDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @IsNotEmpty()
  feePlanId!: string;

  @IsOptional()
  @IsString()
  message?: string;
}
