-- Update existing TRAINER rows to STAFF
UPDATE "users" SET "role" = 'STAFF' WHERE "role" = 'TRAINER';
UPDATE "user_roles" SET "role" = 'STAFF' WHERE "role" = 'TRAINER';
UPDATE "tenant_access_requests" SET "role" = 'STAFF' WHERE "role" = 'TRAINER';
UPDATE "onboarding_progress" SET "selectedRole" = 'STAFF' WHERE "selectedRole" = 'TRAINER';
UPDATE "role_permissions" SET "role" = 'STAFF' WHERE "role" = 'TRAINER';
UPDATE "tenant_invitations" SET "role" = 'STAFF' WHERE "role" = 'TRAINER';

-- Update array column
UPDATE "dashboard_widgets" SET "roles" = array_replace("roles", 'TRAINER', 'STAFF') WHERE 'TRAINER' = ANY("roles");

-- Create new enum without TRAINER
CREATE TYPE "UserRole_new" AS ENUM ('SUPER_ADMIN', 'OWNER', 'BRANCH_MANAGER', 'STAFF', 'STUDENT', 'CLIENT');

-- Alter scalar columns
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'STAFF';

ALTER TABLE "user_roles" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");

ALTER TABLE "tenant_access_requests" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");

ALTER TABLE "onboarding_progress" ALTER COLUMN "selectedRole" TYPE "UserRole_new" USING ("selectedRole"::text::"UserRole_new");

ALTER TABLE "role_permissions" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");

ALTER TABLE "tenant_invitations" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "tenant_invitations" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TABLE "tenant_invitations" ALTER COLUMN "role" SET DEFAULT 'STAFF';

-- Alter array column
ALTER TABLE "dashboard_widgets" ALTER COLUMN "roles" TYPE "UserRole_new"[] USING ("roles"::text[]::"UserRole_new"[]);

-- Drop old enum and rename new one
DROP TYPE "UserRole";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
