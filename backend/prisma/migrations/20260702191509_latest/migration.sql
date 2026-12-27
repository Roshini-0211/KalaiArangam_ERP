-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RenewalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LoginMethod" AS ENUM ('PASSWORD', 'SSO', 'OAUTH_GOOGLE', 'MAGIC_LINK', 'API_KEY');

-- CreateEnum
CREATE TYPE "FailureReason" AS ENUM ('INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'ACCOUNT_SUSPENDED', 'EMAIL_NOT_VERIFIED', 'MFA_FAILED', 'MFA_REQUIRED', 'TOKEN_EXPIRED', 'TOKEN_REVOKED', 'RATE_LIMITED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('DESKTOP', 'MOBILE', 'TABLET', 'SMART_TV', 'WEARABLE', 'UNKNOWN');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'SETTINGS_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'WEBHOOK_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'API_KEY_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'INVITATION';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'BILLING_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'DATA_EXPORT';
ALTER TYPE "AuditAction" ADD VALUE 'ACCOUNT_LOCK';
ALTER TYPE "AuditAction" ADD VALUE 'ACCOUNT_UNLOCK';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EnrollmentStatus" ADD VALUE 'COMPLETED';
ALTER TYPE "EnrollmentStatus" ADD VALUE 'SUSPENDED';
ALTER TYPE "EnrollmentStatus" ADD VALUE 'TRANSFERRED';
ALTER TYPE "EnrollmentStatus" ADD VALUE 'WAITING';
ALTER TYPE "EnrollmentStatus" ADD VALUE 'WITHDRAWN';

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "paused_at" TIMESTAMP(3),
ADD COLUMN     "promoted_at" TIMESTAMP(3),
ADD COLUMN     "total_paused_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "waitlist_position" INTEGER;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "address" VARCHAR(500),
ADD COLUMN     "city" VARCHAR(100),
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "pincode" VARCHAR(20),
ADD COLUMN     "state" VARCHAR(100);

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "from_batch_id" UUID NOT NULL,
    "to_batch_id" UUID NOT NULL,
    "reason" TEXT,
    "status" "TransferStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renewals" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "current_end_date" TIMESTAMP(3) NOT NULL,
    "extended_end_date" TIMESTAMP(3) NOT NULL,
    "status" "RenewalStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "approved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "renewals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_documents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "student_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "file_url" VARCHAR(500) NOT NULL,
    "file_size" INTEGER,
    "mime_type" VARCHAR(100),
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "verified_by" UUID,
    "verified_at" TIMESTAMP(3),
    "notes" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_files" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_path" VARCHAR(500) NOT NULL,
    "mime_type" VARCHAR(100),
    "size" INTEGER,
    "category" VARCHAR(50),
    "uploaded_by" UUID NOT NULL,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulk_jobs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "total_items" INTEGER NOT NULL,
    "processed_items" INTEGER NOT NULL DEFAULT 0,
    "failed_items" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "result" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bulk_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transfers_enrollment_id_idx" ON "transfers"("enrollment_id");

-- CreateIndex
CREATE INDEX "transfers_tenant_id_idx" ON "transfers"("tenant_id");

-- CreateIndex
CREATE INDEX "transfers_status_idx" ON "transfers"("status");

-- CreateIndex
CREATE INDEX "renewals_enrollment_id_idx" ON "renewals"("enrollment_id");

-- CreateIndex
CREATE INDEX "renewals_tenant_id_idx" ON "renewals"("tenant_id");

-- CreateIndex
CREATE INDEX "renewals_status_idx" ON "renewals"("status");

-- CreateIndex
CREATE INDEX "training_documents_tenant_id_idx" ON "training_documents"("tenant_id");

-- CreateIndex
CREATE INDEX "training_documents_student_id_idx" ON "training_documents"("student_id");

-- CreateIndex
CREATE INDEX "training_files_tenant_id_idx" ON "training_files"("tenant_id");

-- CreateIndex
CREATE INDEX "bulk_jobs_tenant_id_idx" ON "bulk_jobs"("tenant_id");

-- CreateIndex
CREATE INDEX "bulk_jobs_type_idx" ON "bulk_jobs"("type");

-- CreateIndex
CREATE INDEX "bulk_jobs_status_idx" ON "bulk_jobs"("status");

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_batch_id_fkey" FOREIGN KEY ("from_batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_batch_id_fkey" FOREIGN KEY ("to_batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_documents" ADD CONSTRAINT "training_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_documents" ADD CONSTRAINT "training_documents_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_files" ADD CONSTRAINT "training_files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
