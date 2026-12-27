import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser, Permissions, Public } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { BillingService } from './billing.service';
import {
  CreatePaymentOrderDto,
  VerifyPaymentDto,
  InitiateRefundDto,
  RecordManualPaymentDto,
  UpdateBillingConfigDto,
  PaymentListQueryDto,
} from './billing.dto';
import { RazorpayService } from './razorpay.service';
import { BILLING_PERMISSIONS } from './billing.constants';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly razorpayService: RazorpayService,
  ) {}

  @Post('payments/orders')
  @ApiOperation({ summary: 'Create a payment order' })
  async createPaymentOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePaymentOrderDto,
  ) {
    const data = await this.billingService.createPaymentOrder(user, dto);
    return { message: 'Payment order created', data };
  }

  @Post('payments/verify')
  @ApiOperation({ summary: 'Verify payment' })
  async verifyPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyPaymentDto,
  ) {
    const data = await this.billingService.verifyPayment(user, dto);
    return { message: 'Payment verified', data };
  }

  @Get('payments')
  @ApiOperation({ summary: 'List payments' })
  async listPayments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaymentListQueryDto,
  ) {
    const data = await this.billingService.listPayments(user, query);
    return { message: 'Payments retrieved', ...data };
  }

  @Get('payments/summary')
  @ApiOperation({ summary: 'Get payment summary stats' })
  async getPaymentSummary(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.billingService.getPaymentSummary(user);
    return { message: 'Payment summary retrieved', data };
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'Get payment details' })
  async getPaymentDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const data = await this.billingService.getPaymentDetails(user, id);
    return { message: 'Payment details retrieved', data };
  }

  @Post('payments/manual')
  @Permissions(BILLING_PERMISSIONS.MANAGE_PAYMENTS)
  @ApiOperation({ summary: 'Record a manual payment (cash, cheque, bank transfer)' })
  async recordManualPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecordManualPaymentDto,
  ) {
    const data = await this.billingService.recordManualPayment(user, dto);
    return { message: 'Manual payment recorded', data };
  }

  @Post('payments/refund')
  @Permissions(BILLING_PERMISSIONS.MANAGE_PAYMENTS)
  @ApiOperation({ summary: 'Initiate a refund' })
  async initiateRefund(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InitiateRefundDto,
  ) {
    const data = await this.billingService.initiateRefund(user, dto);
    return { message: 'Refund initiated', data };
  }

  @Get('config')
  @ApiOperation({ summary: 'Get billing configuration' })
  async getBillingConfig(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.billingService.getBillingConfig(user);
    return { message: 'Billing config retrieved', data };
  }

  @Patch('config')
  @Permissions(BILLING_PERMISSIONS.MANAGE_BILLING_CONFIG)
  @ApiOperation({ summary: 'Update billing configuration' })
  async updateBillingConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBillingConfigDto,
  ) {
    const data = await this.billingService.updateBillingConfig(user, dto);
    return { message: 'Billing config updated', data };
  }

  @Get('key')
  @Public()
  @ApiOperation({ summary: 'Get Razorpay public key' })
  async getPublicKey() {
    const data = { keyId: this.razorpayService.getPublicKeyId() };
    return { message: 'Public key retrieved', data };
  }
}
