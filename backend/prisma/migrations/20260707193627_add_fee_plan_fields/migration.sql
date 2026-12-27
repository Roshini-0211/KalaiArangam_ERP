/*
  Warnings:

  - A unique constraint covering the columns `[subscription_id]` on the table `subscription_usage` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "RazorpayOrderStatus" AS ENUM ('CREATED', 'ATTEMPTED', 'PAID', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('PENDING', 'INITIATED', 'SUCCESS', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "RazorpaySubscriptionStatus" AS ENUM ('CREATED', 'AUTHENTICATED', 'ACTIVE', 'PENDING', 'HALTED', 'CANCELLED', 'COMPLETED', 'EXPIRED', 'PAUSED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED', 'IGNORED');

-- CreateEnum
CREATE TYPE "BillingPaymentType" AS ENUM ('STUDENT_FEE', 'CLIENT_PAYMENT', 'REGISTRATION_FEE', 'SECURITY_DEPOSIT', 'ADVANCE_PAYMENT', 'LATE_FEE', 'PARTIAL_PAYMENT', 'INSTALLMENT', 'TENANT_SUBSCRIPTION', 'OTHER');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'WAIVED');

-- CreateEnum
CREATE TYPE "AuditPaymentEvent" AS ENUM ('ORDER_CREATED', 'PAYMENT_INITIATED', 'PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'PAYMENT_VERIFIED', 'WEBHOOK_RECEIVED', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_RENEWED', 'SUBSCRIPTION_CANCELLED', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_RESUMED', 'SUBSCRIPTION_EXPIRED', 'REFUND_INITIATED', 'REFUND_PROCESSED', 'REFUND_FAILED', 'INVOICE_GENERATED', 'INSTALLMENT_PAID', 'LATE_FEE_APPLIED', 'WAIVER_APPLIED');

-- AlterEnum
ALTER TYPE "LeadSource" ADD VALUE 'PUBLIC_INQUIRY';

-- AlterTable
ALTER TABLE "certificate_templates" ADD COLUMN     "background_url" VARCHAR(500),
ADD COLUMN     "fields" JSONB;

-- AlterTable
ALTER TABLE "fee_plans" ADD COLUMN     "benefits" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "description" TEXT,
ADD COLUMN     "features" JSON,
ADD COLUMN     "greeting" VARCHAR(500),
ADD COLUMN     "highlight_fields" JSON,
ADD COLUMN     "hook_words" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "image_url" VARCHAR(500),
ADD COLUMN     "is_public" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pdf_url" VARCHAR(500),
ADD COLUMN     "template" VARCHAR(100);

-- CreateTable
CREATE TABLE "ticket_messages" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "attachments" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "razorpay_order_id" VARCHAR(100) NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "receipt" VARCHAR(100),
    "status" "RazorpayOrderStatus" NOT NULL DEFAULT 'CREATED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "razorpay_response" JSONB,
    "notes" JSONB,
    "payment_type" "BillingPaymentType" NOT NULL,
    "reference_id" UUID,
    "user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "razorpay_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID NOT NULL,
    "invoice_id" UUID,
    "installment_id" UUID,
    "razorpay_order_id" UUID,
    "payment_type" "BillingPaymentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_transactions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "payment_order_id" UUID NOT NULL,
    "razorpay_payment_id" VARCHAR(100) NOT NULL,
    "razorpay_order_id" VARCHAR(100) NOT NULL,
    "razorpay_signature" VARCHAR(255),
    "amount" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL,
    "method" VARCHAR(50),
    "email" VARCHAR(255),
    "contact" VARCHAR(20),
    "description" TEXT,
    "razorpay_response" JSONB,
    "error_code" VARCHAR(100),
    "error_description" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "razorpay_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_installments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "installment_no" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "late_fee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_installments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_subscription_records" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "razorpay_subscription_id" VARCHAR(100) NOT NULL,
    "razorpay_plan_id" VARCHAR(100),
    "razorpay_customer_id" VARCHAR(100),
    "status" "RazorpaySubscriptionStatus" NOT NULL DEFAULT 'CREATED',
    "current_start" TIMESTAMP(3),
    "current_end" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "charge_at" TIMESTAMP(3),
    "start_at" TIMESTAMP(3),
    "total_count" INTEGER,
    "paid_count" INTEGER NOT NULL DEFAULT 0,
    "remaining_count" INTEGER,
    "short_url" VARCHAR(500),
    "razorpay_response" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "razorpay_subscription_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "payment_order_id" UUID NOT NULL,
    "razorpay_refund_id" VARCHAR(100),
    "amount" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "reason" VARCHAR(500),
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "speed" VARCHAR(20),
    "notes" JSONB,
    "razorpay_response" JSONB,
    "processed_at" TIMESTAMP(3),
    "initiated_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(50) NOT NULL DEFAULT 'razorpay',
    "event_id" VARCHAR(100) NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "processed_at" TIMESTAMP(3),
    "error_message" TEXT,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "ip_address" VARCHAR(45),
    "signature" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_audit_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID,
    "payment_order_id" UUID,
    "event" "AuditPaymentEvent" NOT NULL,
    "previous_status" VARCHAR(50),
    "new_status" VARCHAR(50),
    "razorpay_id" VARCHAR(100),
    "amount" INTEGER,
    "description" TEXT,
    "metadata" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "payment_order_id" UUID,
    "payment_type" "BillingPaymentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "refund_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(10,2) NOT NULL,
    "payer_id" UUID,
    "payer_type" VARCHAR(30),
    "description" TEXT,
    "transaction_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "period" VARCHAR(7),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revenue_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_configs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "tax_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "late_fee_type" VARCHAR(20) NOT NULL DEFAULT 'FLAT',
    "late_fee_value" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "late_fee_grace_days" INTEGER NOT NULL DEFAULT 7,
    "auto_late_fee" BOOLEAN NOT NULL DEFAULT false,
    "allow_partial_payment" BOOLEAN NOT NULL DEFAULT true,
    "allow_installments" BOOLEAN NOT NULL DEFAULT true,
    "invoice_prefix" VARCHAR(10) NOT NULL DEFAULT 'INV',
    "receipt_prefix" VARCHAR(10) NOT NULL DEFAULT 'RCP',
    "payment_due_days" INTEGER NOT NULL DEFAULT 15,
    "auto_send_invoice" BOOLEAN NOT NULL DEFAULT true,
    "auto_send_receipt" BOOLEAN NOT NULL DEFAULT true,
    "razorpay_key_id" VARCHAR(100),
    "razorpay_account_id" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ticket_messages_ticket_id_idx" ON "ticket_messages"("ticket_id");

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_orders_razorpay_order_id_key" ON "razorpay_orders"("razorpay_order_id");

-- CreateIndex
CREATE INDEX "razorpay_orders_tenant_id_idx" ON "razorpay_orders"("tenant_id");

-- CreateIndex
CREATE INDEX "razorpay_orders_razorpay_order_id_idx" ON "razorpay_orders"("razorpay_order_id");

-- CreateIndex
CREATE INDEX "razorpay_orders_status_idx" ON "razorpay_orders"("status");

-- CreateIndex
CREATE INDEX "payment_orders_tenant_id_idx" ON "payment_orders"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_orders_user_id_idx" ON "payment_orders"("user_id");

-- CreateIndex
CREATE INDEX "payment_orders_status_idx" ON "payment_orders"("status");

-- CreateIndex
CREATE INDEX "payment_orders_invoice_id_idx" ON "payment_orders"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_transactions_razorpay_payment_id_key" ON "razorpay_transactions"("razorpay_payment_id");

-- CreateIndex
CREATE INDEX "razorpay_transactions_tenant_id_idx" ON "razorpay_transactions"("tenant_id");

-- CreateIndex
CREATE INDEX "razorpay_transactions_razorpay_payment_id_idx" ON "razorpay_transactions"("razorpay_payment_id");

-- CreateIndex
CREATE INDEX "razorpay_transactions_razorpay_order_id_idx" ON "razorpay_transactions"("razorpay_order_id");

-- CreateIndex
CREATE INDEX "razorpay_transactions_status_idx" ON "razorpay_transactions"("status");

-- CreateIndex
CREATE INDEX "payment_installments_tenant_id_idx" ON "payment_installments"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_installments_invoice_id_idx" ON "payment_installments"("invoice_id");

-- CreateIndex
CREATE INDEX "payment_installments_due_date_idx" ON "payment_installments"("due_date");

-- CreateIndex
CREATE INDEX "payment_installments_status_idx" ON "payment_installments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_installments_invoice_id_installment_no_key" ON "payment_installments"("invoice_id", "installment_no");

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_subscription_records_subscription_id_key" ON "razorpay_subscription_records"("subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_subscription_records_razorpay_subscription_id_key" ON "razorpay_subscription_records"("razorpay_subscription_id");

-- CreateIndex
CREATE INDEX "razorpay_subscription_records_tenant_id_idx" ON "razorpay_subscription_records"("tenant_id");

-- CreateIndex
CREATE INDEX "razorpay_subscription_records_razorpay_subscription_id_idx" ON "razorpay_subscription_records"("razorpay_subscription_id");

-- CreateIndex
CREATE INDEX "razorpay_subscription_records_status_idx" ON "razorpay_subscription_records"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_razorpay_refund_id_key" ON "payment_refunds"("razorpay_refund_id");

-- CreateIndex
CREATE INDEX "payment_refunds_tenant_id_idx" ON "payment_refunds"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_refunds_payment_order_id_idx" ON "payment_refunds"("payment_order_id");

-- CreateIndex
CREATE INDEX "payment_refunds_status_idx" ON "payment_refunds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_event_id_key" ON "webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "webhook_events_event_id_idx" ON "webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "webhook_events_event_type_idx" ON "webhook_events"("event_type");

-- CreateIndex
CREATE INDEX "webhook_events_status_idx" ON "webhook_events"("status");

-- CreateIndex
CREATE INDEX "payment_audit_logs_tenant_id_idx" ON "payment_audit_logs"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_audit_logs_payment_order_id_idx" ON "payment_audit_logs"("payment_order_id");

-- CreateIndex
CREATE INDEX "payment_audit_logs_event_idx" ON "payment_audit_logs"("event");

-- CreateIndex
CREATE INDEX "payment_audit_logs_created_at_idx" ON "payment_audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "revenue_ledger_tenant_id_idx" ON "revenue_ledger"("tenant_id");

-- CreateIndex
CREATE INDEX "revenue_ledger_branch_id_idx" ON "revenue_ledger"("branch_id");

-- CreateIndex
CREATE INDEX "revenue_ledger_payment_type_idx" ON "revenue_ledger"("payment_type");

-- CreateIndex
CREATE INDEX "revenue_ledger_transaction_date_idx" ON "revenue_ledger"("transaction_date");

-- CreateIndex
CREATE INDEX "revenue_ledger_period_idx" ON "revenue_ledger"("period");

-- CreateIndex
CREATE UNIQUE INDEX "billing_configs_tenant_id_key" ON "billing_configs"("tenant_id");

-- CreateIndex
CREATE INDEX "fee_plans_is_public_idx" ON "fee_plans"("is_public");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_usage_subscription_id_key" ON "subscription_usage"("subscription_id");

-- CreateIndex
CREATE INDEX "support_tickets_user_id_idx" ON "support_tickets"("user_id");

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_razorpay_order_id_fkey" FOREIGN KEY ("razorpay_order_id") REFERENCES "razorpay_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "payment_installments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "razorpay_transactions" ADD CONSTRAINT "razorpay_transactions_payment_order_id_fkey" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_installments" ADD CONSTRAINT "payment_installments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "razorpay_subscription_records" ADD CONSTRAINT "razorpay_subscription_records_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_payment_order_id_fkey" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_payment_order_id_fkey" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
