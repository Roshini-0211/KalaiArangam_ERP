import {
  Controller,
  Post,
  Headers,
  Body,
  Req,
  Logger,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '@/common/decorators';
import { RazorpayService } from './razorpay.service';
import { BillingService } from './billing.service';

@ApiTags('Billing Webhooks')
@Controller('billing')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly razorpayService: RazorpayService,
    private readonly billingService: BillingService,
  ) {}

  @Post('payments/webhook')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Handle Razorpay webhooks' })
  async handleWebhook(
    @Req() req: Request,
    @Headers('x-razorpay-signature') signature: string,
    @Headers('x-razorpay-event-id') eventIdHeader: string,
    @Body() payload: any,
  ) {
    const rawBody = (req as any).rawBody;
    const ipAddress = req.ip ?? null;

    if (!signature) {
      throw new BadRequestException('Missing webhook signature');
    }

    const isValid = this.razorpayService.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      this.logger.warn('Invalid webhook signature');
      throw new BadRequestException('Invalid webhook signature');
    }

    const eventId = eventIdHeader ?? payload.id;
    const eventType = payload.event;

    if (!eventId || !eventType) {
      throw new BadRequestException('Missing event id or type');
    }

    this.logger.log(`Webhook received: ${eventType} (${eventId})`);

    try {
      const result = await this.billingService.handleWebhook(
        eventId,
        eventType,
        payload,
        signature,
        ipAddress,
      );
      return { message: 'Webhook processed', data: result };
    } catch (err) {
      this.logger.error(`Webhook processing error: ${(err as Error).message}`);
      return {
        message: 'Webhook processing failed',
        data: { status: 'failed', eventId },
      };
    }
  }
}
