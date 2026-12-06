-- Add evidence to the teacher's reply on a reported class (dispute).
-- Run this in Neon BEFORE deploying the matching code.
ALTER TABLE disputes
  ADD COLUMN IF NOT EXISTS "teacherResponseEvidence" text[] DEFAULT ARRAY[]::text[];
