import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import Razorpay = require('razorpay');
import { PAISE_MULTIPLIER, WEBHOOK_TOLERANCE_SECONDS } from './billing.constants';

export interface RazorpayOrderOptions {
  amount: number; // paise
  currency?: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export interface RazorpaySubscriptionOptions {
  planId: string;
  totalCount?: number;
  quantity?: number;
  startAt?: number;
  customer_notify?: boolean;
  notes?: Record<string, string>;
  notify_info?: {
    notify_phone?: string;
    notify_email?: string;
  };
}

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private razorpay!: Razorpay;

  constructor(private readonly config: ConfigService) {
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET');

    if (!keyId || !keySecret) {
      this.logger.warn('Razorpay credentials not configured — payment features disabled');
    } else {
      this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    }
  }

  private assertInitialized(): void {
    if (!this.razorpay) {
      throw new InternalServerErrorException(
        'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      );
    }
  }

  // ─── Orders ─────────────────────────────────────────────────────────────────

  async createOrder(options: RazorpayOrderOptions): Promise<any> {
    this.assertInitialized();
    try {
      const order = await this.razorpay.orders.create({
        amount: options.amount,
        currency: options.currency ?? 'INR',
        receipt: options.receipt,
        notes: options.notes ?? {},
      });
      this.logger.log(`Razorpay order created: ${order.id}`);
      return order;
    } catch (err) {
      this.logger.error('Failed to create Razorpay order', err);
      throw new InternalServerErrorException('Failed to create payment order with Razorpay');
    }
  }

  async fetchOrder(razorpayOrderId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.orders.fetch(razorpayOrderId);
    } catch (err) {
      this.logger.error(`Failed to fetch Razorpay order ${razorpayOrderId}`, err);
      throw new InternalServerErrorException('Failed to fetch order from Razorpay');
    }
  }

  async fetchOrderPayments(razorpayOrderId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.orders.fetchPayments(razorpayOrderId);
    } catch (err) {
      this.logger.error(`Failed to fetch payments for order ${razorpayOrderId}`, err);
      throw new InternalServerErrorException('Failed to fetch order payments');
    }
  }

  // ─── Payments ────────────────────────────────────────────────────────────────

  async fetchPayment(razorpayPaymentId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.payments.fetch(razorpayPaymentId);
    } catch (err) {
      this.logger.error(`Failed to fetch Razorpay payment ${razorpayPaymentId}`, err);
      throw new InternalServerErrorException('Failed to fetch payment from Razorpay');
    }
  }

  // ─── Refunds ─────────────────────────────────────────────────────────────────

  async createRefund(
    razorpayPaymentId: string,
    amountPaise: number,
    speed: 'normal' | 'optimum' = 'normal',
    notes?: Record<string, string>,
  ): Promise<any> {
    this.assertInitialized();
    try {
      const refund = await this.razorpay.payments.refund(razorpayPaymentId, {
        amount: amountPaise,
        speed,
        notes: notes ?? {},
      });
      this.logger.log(`Refund created: ${refund.id} for payment ${razorpayPaymentId}`);
      return refund;
    } catch (err) {
      this.logger.error(`Failed to create refund for payment ${razorpayPaymentId}`, err);
      throw new InternalServerErrorException('Failed to process refund via Razorpay');
    }
  }

  async fetchRefund(razorpayPaymentId: string, refundId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.payments.fetchRefund(razorpayPaymentId, refundId);
    } catch (err) {
      this.logger.error(`Failed to fetch refund ${refundId}`, err);
      throw new InternalServerErrorException('Failed to fetch refund from Razorpay');
    }
  }

  // ─── Subscriptions ────────────────────────────────────────────────────────────

  async createPlan(options: {
    period: 'monthly' | 'yearly' | 'weekly' | 'daily';
    interval: number;
    item: { name: string; amount: number; currency?: string; description?: string };
  }): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.plans.create({
        period: options.period,
        interval: options.interval,
        item: {
          name: options.item.name,
          amount: options.item.amount,
          currency: options.item.currency ?? 'INR',
          description: options.item.description,
        },
      });
    } catch (err) {
      this.logger.error('Failed to create Razorpay plan', err);
      throw new InternalServerErrorException('Failed to create plan on Razorpay');
    }
  }

  async createSubscription(options: RazorpaySubscriptionOptions): Promise<any> {
    this.assertInitialized();
    try {
      const subscription = await this.razorpay.subscriptions.create({
        plan_id: options.planId,
        total_count: options.totalCount ?? 120, // default 10 years
        quantity: options.quantity ?? 1,
        start_at: options.startAt,
        customer_notify: options.customer_notify ?? true,
        notes: options.notes ?? {},
        notify_info: options.notify_info,
      });
      this.logger.log(`Razorpay subscription created: ${subscription.id}`);
      return subscription;
    } catch (err) {
      this.logger.error('Failed to create Razorpay subscription', err);
      throw new InternalServerErrorException('Failed to create subscription on Razorpay');
    }
  }

  async fetchSubscription(razorpaySubscriptionId: string): Promise<any> {
    this.assertInitialized();
    return await this.razorpay.subscriptions.fetch(razorpaySubscriptionId);
  }

  async cancelSubscription(razorpaySubscriptionId: string, cancelAtCycleEnd = false): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.subscriptions.cancel(razorpaySubscriptionId, cancelAtCycleEnd);
    } catch (err) {
      this.logger.error(`Failed to cancel subscription ${razorpaySubscriptionId}`, err);
      throw new InternalServerErrorException('Failed to cancel subscription on Razorpay');
    }
  }

  async pauseSubscription(razorpaySubscriptionId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.subscriptions.pause(razorpaySubscriptionId, {
        pause_at: 'now',
      });
    } catch (err) {
      this.logger.error(`Failed to pause subscription ${razorpaySubscriptionId}`, err);
      throw new InternalServerErrorException('Failed to pause subscription on Razorpay');
    }
  }

  async resumeSubscription(razorpaySubscriptionId: string): Promise<any> {
    this.assertInitialized();
    try {
      return await this.razorpay.subscriptions.resume(razorpaySubscriptionId, {
        resume_at: 'now',
      });
    } catch (err) {
      this.logger.error(`Failed to resume subscription ${razorpaySubscriptionId}`, err);
      throw new InternalServerErrorException('Failed to resume subscription on Razorpay');
    }
  }

  // ─── Signature Verification ───────────────────────────────────────────────────

  /**
   * Verifies Razorpay payment signature using HMAC-SHA256.
   * Must be called on backend only. Never trust client-sent data.
   */
  verifyPaymentSignature(
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string,
  ): boolean {
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!keySecret) {
      throw new InternalServerErrorException('RAZORPAY_KEY_SECRET not configured');
    }
    const message = `${razorpayOrderId}|${razorpayPaymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(message)
      .digest('hex');
    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(razorpaySignature, 'hex'),
    );
  }

  /**
   * Verifies webhook signature.
   * razorpaySignature = X-Razorpay-Signature header value
   * body = raw request body string
   */
  verifyWebhookSignature(body: string, razorpaySignature: string): boolean {
    const webhookSecret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      throw new InternalServerErrorException('RAZORPAY_WEBHOOK_SECRET not configured');
    }
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(body)
      .digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expectedSignature, 'hex'),
        Buffer.from(razorpaySignature, 'hex'),
      );
    } catch {
      return false;
    }
  }

  /** Convert Decimal rupees to integer paise */
  rupeesToPaise(rupees: number | string): number {
    return Math.round(Number(rupees) * PAISE_MULTIPLIER);
  }

  /** Convert paise to rupees (Decimal) */
  paiseToRupees(paise: number): number {
    return paise / PAISE_MULTIPLIER;
  }

  /** Return the public key ID — safe to expose to frontend */
  getPublicKeyId(): string {
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID');
    if (!keyId) throw new InternalServerErrorException('RAZORPAY_KEY_ID not configured');
    return keyId;
  }
}
