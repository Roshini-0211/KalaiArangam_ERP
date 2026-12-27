-- Add start_date and end_date to courses table
ALTER TABLE "courses" ADD COLUMN "start_date" DATE;
ALTER TABLE "courses" ADD COLUMN "end_date" DATE;
