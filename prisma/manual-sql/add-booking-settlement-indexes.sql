-- Settlement performance (see src/lib/bookings.ts settleFinishedBookings).
-- That query looks up a user's paid-but-finished bookings:
--   WHERE "studentId" = ? (or "teacherId" = ?) AND "status" IN (...) AND the slot has ended.
-- The single-column indexes already exist; these composite (user, status) indexes
-- make that lookup selective so it stays fast as the bookings table grows.
--
-- Matches @@index([studentId, status]) / @@index([teacherId, status]) in prisma/schema.prisma.
-- Run once in Neon before deploying this change.
--
-- Note: on a large/live table, prefer CREATE INDEX CONCURRENTLY (which cannot run
-- inside a transaction block) to avoid locking writes while the index builds.

CREATE INDEX IF NOT EXISTS "bookings_studentId_status_idx" ON "bookings" ("studentId", "status");
CREATE INDEX IF NOT EXISTS "bookings_teacherId_status_idx" ON "bookings" ("teacherId", "status");
