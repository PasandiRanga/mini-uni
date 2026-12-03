-- Teacher must confirm a directly-booked class before it becomes an upcoming
-- class. A paid-but-unconfirmed booking sits in a new PENDING_CONFIRMATION
-- state (money held in escrow); the teacher accepts (-> CONFIRMED + Meet link)
-- or declines (full refund), and it auto-refunds if unconfirmed by class start.
--
-- Apply to Neon before deploying this change.

ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'PENDING_CONFIRMATION' BEFORE 'CONFIRMED';
