export const RAZORPAY_WEBHOOK_SECRET = 'RAZORPAY_WEBHOOK_SECRET';
export const RAZORPAY_KEY_ID = 'RAZORPAY_KEY_ID';
export const RAZORPAY_KEY_SECRET = 'RAZORPAY_KEY_SECRET';

export const BILLING_PERMISSIONS = {
  // Payment
  CREATE_PAYMENT_ORDER: 'billing:create_payment_order',
  VERIFY_PAYMENT: 'billing:verify_payment',
  VIEW_PAYMENTS: 'billing:view_payments',
  MANAGE_PAYMENTS: 'billing:manage_payments',

  // Invoice
  CREATE_INVOICE: 'billing:create_invoice',
  VIEW_INVOICES: 'billing:view_invoices',
  MANAGE_INVOICES: 'billing:manage_invoices',
  DOWNLOAD_INVOICE: 'billing:download_invoice',

  // Subscription
  VIEW_SUBSCRIPTION: 'billing:view_subscription',
  MANAGE_SUBSCRIPTION: 'billing:manage_subscription',
  CANCEL_SUBSCRIPTION: 'billing:cancel_subscription',

  // Refund
  INITIATE_REFUND: 'billing:initiate_refund',
  VIEW_REFUNDS: 'billing:view_refunds',

  // Revenue
  VIEW_REVENUE: 'billing:view_revenue',
  EXPORT_REVENUE: 'billing:export_revenue',

  // Config
  MANAGE_BILLING_CONFIG: 'billing:manage_config',

  // Webhook (internal/system)
  HANDLE_WEBHOOK: 'billing:handle_webhook',
} as const;

export const PAYMENT_GATEWAY = {
  RAZORPAY: 'razorpay',
} as const;

export const RAZORPAY_SUBSCRIPTION_INTERVALS: Record<string, string> = {
  MONTHLY: 'monthly',
  HALF_YEARLY: 'monthly', // 6 months = 6 billing cycles monthly
  YEARLY: 'yearly',
};

export const RAZORPAY_SUBSCRIPTION_COUNTS: Record<string, number | undefined> = {
  MONTHLY: undefined, // ongoing
  HALF_YEARLY: 6,
  YEARLY: undefined, // ongoing
};

export const DEFAULT_CURRENCY = 'INR';
export const PAISE_MULTIPLIER = 100; // 1 INR = 100 paise
export const MAX_REFUND_DAYS = 180;
export const WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes
