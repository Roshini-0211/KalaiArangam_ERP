import { Body, Controller, Get, Post, Param } from '@nestjs/common';
import { CurrentUser } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { SubscriptionService } from './subscription.service';
import { RazorpayService } from '../billing/razorpay.service';

@Controller('subscriptions')
export class SubscriptionController {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly razorpay: RazorpayService,
  ) {}

  @Get('current')
  async getCurrent(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.subscriptionService.getCurrent(user);
    return { message: 'Subscription retrieved', data };
  }

  @Get('plans')
  async getPlans() {
    const data = await this.subscriptionService.getPlans();
    return { message: 'Plans retrieved', data };
  }

  @Post('activate')
  async activate(
    @CurrentUser() user: AuthenticatedUser,
    @Body('planId') planId: string,
  ) {
    const data = await this.subscriptionService.activate(user, planId);
    return { message: 'Plan activated', data };
  }

  @Post('razorpay-setup')
  async setupRazorpaySubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Body('planId') planId: string,
  ) {
    const data = await this.subscriptionService.createRazorpaySubscription(user, planId);
    return { message: 'Razorpay subscription created', data };
  }

  @Post(':id/cancel')
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    await this.subscriptionService.cancelSubscription(user, id, reason);
    return { message: 'Subscription cancelled' };
  }

  @Post(':id/pause')
  async pause(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.subscriptionService.pauseSubscription(user, id);
    return { message: 'Subscription paused' };
  }

  @Post(':id/resume')
  async resume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.subscriptionService.resumeSubscription(user, id);
    return { message: 'Subscription resumed' };
  }

  @Get('history')
  async history(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.subscriptionService.getSubscriptionHistory(user);
    return { message: 'History retrieved', data };
  }

  @Get('invoices')
  async invoices(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.subscriptionService.getSubscriptionInvoices(user);
    return { message: 'Invoices retrieved', data };
  }

  @Post('sync')
  async sync(@CurrentUser() user: AuthenticatedUser) {
    await this.subscriptionService.synchronizeSubscriptionStatus(user);
    return { message: 'Subscription synchronized' };
  }

  @Get('razorpay-status/:razorpaySubscriptionId')
  async checkRazorpayStatus(@Param('razorpaySubscriptionId') id: string) {
    const status = await this.razorpay.fetchSubscription(id);
    return { message: 'Status retrieved', data: { status } };
  }
}
