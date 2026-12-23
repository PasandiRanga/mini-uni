-- Class reminders, rescheduling, class messages, default class link,
-- student suspension and account deletion.
-- Run this in the Neon SQL console BEFORE deploying these changes.
-- Every statement is safe to re-run.

-- New notification kinds (ADD VALUE can't run inside a transaction block:
-- run these three lines on their own if the console wraps everything in one).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLASS_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MESSAGE_RECEIVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'RESCHEDULE_REQUEST';

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "suspensionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

ALTER TABLE "teacher_profiles"
  ADD COLUMN IF NOT EXISTS "defaultClassLink" TEXT;

ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "reminder24SentAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reminder1hSentAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "booking_messages" (
  "id"        TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "senderId"  TEXT NOT NULL,
  "body"      TEXT NOT NULL,
  "readAt"    TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "booking_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "booking_messages_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "booking_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "booking_messages_bookingId_createdAt_idx" ON "booking_messages"("bookingId", "createdAt");

CREATE TABLE IF NOT EXISTS "reschedule_requests" (
  "id"           TEXT NOT NULL,
  "bookingId"    TEXT NOT NULL,
  "proposedById" TEXT NOT NULL,
  "newStartTime" TIMESTAMP(3) NOT NULL,
  "newEndTime"   TIMESTAMP(3) NOT NULL,
  "note"         TEXT,
  "status"       TEXT NOT NULL DEFAULT 'PENDING',
  "respondedAt"  TIMESTAMP(3),
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reschedule_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reschedule_requests_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reschedule_requests_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "reschedule_requests_bookingId_status_idx" ON "reschedule_requests"("bookingId", "status");
