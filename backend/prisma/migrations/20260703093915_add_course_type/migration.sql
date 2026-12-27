-- CreateEnum
CREATE TYPE "CourseType" AS ENUM ('LONG_TERM', 'SHORT_TERM');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "type" "CourseType" NOT NULL DEFAULT 'SHORT_TERM';
