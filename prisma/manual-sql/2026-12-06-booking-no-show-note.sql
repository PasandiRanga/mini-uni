-- Teacher's optional note + evidence when reporting a student no-show,
-- and shown in the class details dialog.
-- Run this in the Neon SQL console BEFORE deploying the no-show-note changes.
ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "teacherNoShowNote" TEXT,
  ADD COLUMN IF NOT EXISTS "teacherNoShowEvidence" TEXT[] DEFAULT ARRAY[]::text[];
