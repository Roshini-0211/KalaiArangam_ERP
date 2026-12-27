import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsUUID,
  IsEnum,
  IsOptional,
  IsNumber,
  IsPositive,
  Min,
  Max,
  IsBoolean,
  IsDateString,
  IsObject,
  IsArray,
  ValidateNested,
  IsInt,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { BillingPaymentType } from './billing.enums';

// ─── Create Payment Order ────────────────────────────────────────────────────

export class CreatePaymentOrderDto {
  @ApiProperty({ description: 'Invoice ID to pay', example: 'uuid' })
  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @ApiProperty({ description: 'Installment ID to pay', example: 'uuid' })
  @IsOptional()
  @IsUUID()
  installmentId?: string;

  @ApiProperty({ description: 'Enrollment ID (auto-creates invoice if no invoiceId)', example: 'uuid' })
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @ApiProperty({ enum: BillingPaymentType })
  @IsEnum(BillingPaymentType)
  paymentType!: BillingPaymentType;

  @ApiPropertyOptional({ description: 'Override amount in paise (for partial/advance)' })
  @IsOptional()
  @IsInt()
  @IsPositive()
  amountOverridePaise?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

// ─── Verify Payment ─────────────────────────────────────────────────────────

export class VerifyPaymentDto {
  @ApiProperty({ description: 'Razorpay payment ID' })
  @IsString()
  @MinLength(1)
  razorpayPaymentId!: string;

  @ApiProperty({ description: 'Razorpay order ID' })
  @IsString()
  @MinLength(1)
  razorpayOrderId!: string;

  @ApiProperty({ description: 'Razorpay signature for HMAC verification' })
  @IsString()
  @MinLength(1)
  razorpaySignature!: string;

  @ApiProperty({ description: 'Internal payment order ID' })
  @IsUUID()
  paymentOrderId!: string;
}

// ─── Create Invoice ──────────────────────────────────────────────────────────

export class InvoiceItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  description!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  price!: number;
}

export class CreateInvoiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ type: [InvoiceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items!: InvoiceItemDto[];

  @ApiPropertyOptional({ description: 'Discount amount', example: 500 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({ description: 'Tax percentage', example: 18 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taxPercent?: number;

  @ApiPropertyOptional({ description: 'Due date (ISO string)' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ description: 'Number of installments (1 = full payment)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36)
  installments?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

// ─── Installment ─────────────────────────────────────────────────────────────

export class PayInstallmentDto {
  @ApiProperty()
  @IsUUID()
  installmentId!: string;
}

// ─── Initiate Refund ─────────────────────────────────────────────────────────

export class InitiateRefundDto {
  @ApiProperty({ description: 'Internal payment order ID' })
  @IsUUID()
  paymentOrderId!: string;

  @ApiProperty({ description: 'Refund amount in paise' })
  @IsInt()
  @IsPositive()
  amountPaise!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ enum: ['normal', 'optimum'], default: 'normal' })
  @IsOptional()
  @IsEnum(['normal', 'optimum'])
  speed?: 'normal' | 'optimum';
}

// ─── Manual Payment ────────────────────────────────────────────────────────────

export class RecordManualPaymentDto {
  @ApiProperty({ description: 'Invoice ID to pay', example: 'uuid' })
  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @ApiProperty({ description: 'Enrollment ID (auto-creates invoice if no invoiceId)', example: 'uuid' })
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @ApiProperty({ description: 'Payment amount in rupees', example: 5000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @ApiProperty({ enum: ['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE'], default: 'CASH' })
  @IsEnum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE'])
  paymentMode!: 'CASH' | 'BANK_TRANSFER' | 'UPI' | 'CHEQUE';

  @ApiPropertyOptional({ description: 'Reference number (cheque no, transfer ref, etc.)' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

// ─── Billing Config ───────────────────────────────────────────────────────────

export class UpdateBillingConfigDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taxPercent?: number;

  @ApiPropertyOptional({ enum: ['FLAT', 'PERCENTAGE'] })
  @IsOptional()
  @IsEnum(['FLAT', 'PERCENTAGE'])
  lateFeeType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lateFeeValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  lateFeeGraceDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoLateFee?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowPartialPayment?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowInstallments?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  invoicePrefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  paymentDueDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoSendInvoice?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoSendReceipt?: boolean;
}

// ─── Subscription ─────────────────────────────────────────────────────────────

export class CreateTenantSubscriptionDto {
  @ApiProperty({ description: 'Plan ID' })
  @IsUUID()
  planId!: string;
}

export class UpdateSubscriptionStatusDto {
  @ApiProperty({ enum: ['pause', 'resume', 'cancel'] })
  @IsEnum(['pause', 'resume', 'cancel'])
  action!: 'pause' | 'resume' | 'cancel';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

// ─── Query / Filter DTOs ─────────────────────────────────────────────────────

export class PaymentListQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value, obj }) => value ?? obj?.pageSize ?? 20)
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  paymentType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;
}

export class RevenueQueryDto extends PaymentListQueryDto {
  @ApiPropertyOptional({ description: 'YYYY-MM for monthly filter' })
  @IsOptional()
  @IsString()
  period?: string;

  @ApiPropertyOptional({ enum: ['day', 'week', 'month', 'year'] })
  @IsOptional()
  @IsEnum(['day', 'week', 'month', 'year'])
  groupBy?: 'day' | 'week' | 'month' | 'year';
}
