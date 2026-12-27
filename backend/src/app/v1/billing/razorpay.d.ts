declare module 'razorpay' {
  interface RazorpayConfig {
    key_id: string;
    key_secret: string;
  }

  interface RazorpayOrderOptions {
    amount: number;
    currency?: string;
    receipt?: string;
    notes?: Record<string, string>;
    partial_payment?: boolean;
  }

  interface RazorpayPlanOptions {
    period: 'daily' | 'weekly' | 'monthly' | 'yearly';
    interval: number;
    item: {
      name: string;
      amount: number;
      currency?: string;
      description?: string;
    };
  }

  interface RazorpaySubscriptionOptions {
    plan_id: string;
    total_count?: number;
    quantity?: number;
    start_at?: number;
    customer_notify?: boolean;
    notes?: Record<string, string>;
    notify_info?: {
      notify_phone?: string;
      notify_email?: string;
    };
  }

  interface RazorpayPauseOptions {
    pause_at: 'now';
  }

  interface RazorpayResumeOptions {
    resume_at: 'now';
  }

  interface RazorpayRefundOptions {
    amount: number;
    speed?: 'normal' | 'optimum';
    notes?: Record<string, string>;
  }

  interface RazorpayInstance {
    orders: {
      create(options: RazorpayOrderOptions): Promise<any>;
      fetch(orderId: string): Promise<any>;
      fetchPayments(orderId: string): Promise<any>;
    };
    payments: {
      fetch(paymentId: string): Promise<any>;
      refund(paymentId: string, options: RazorpayRefundOptions): Promise<any>;
      fetchRefund(paymentId: string, refundId: string): Promise<any>;
    };
    plans: {
      create(options: RazorpayPlanOptions): Promise<any>;
    };
    subscriptions: {
      create(options: RazorpaySubscriptionOptions): Promise<any>;
      fetch(subscriptionId: string): Promise<any>;
      cancel(subscriptionId: string, cancelAtCycleEnd?: boolean): Promise<any>;
      pause(subscriptionId: string, options?: RazorpayPauseOptions): Promise<any>;
      resume(subscriptionId: string, options?: RazorpayResumeOptions): Promise<any>;
    };
  }

  class Razorpay implements RazorpayInstance {
    constructor(config: RazorpayConfig);
    orders: RazorpayInstance['orders'];
    payments: RazorpayInstance['payments'];
    plans: RazorpayInstance['plans'];
    subscriptions: RazorpayInstance['subscriptions'];
  }

  export = Razorpay;
}
