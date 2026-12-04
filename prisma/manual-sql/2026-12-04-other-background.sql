-- Adds a free-text background field for teachers whose status is "OTHER"
-- (i.e. not Student / Undergraduate / Graduate). Additive and nullable, so
-- it is safe to run against the live database before deploying the code.
ALTER TABLE "teacher_profiles" ADD COLUMN IF NOT EXISTS "otherBackground" TEXT;
