-- QA reset: delete all activity data but KEEP user accounts.
--
-- Keeps: users + their profiles, verification documents, Google connections,
--        and wallet rows (balances zeroed so everyone starts fresh).
-- Clears: posts, inquiries, time slots, bookings, payments, reviews, disputes,
--         wallet transactions, withdrawals, likes, comments, notifications.
--
-- DESTRUCTIVE and irreversible. Run against the QA database only.
-- Deletes are ordered child-first so foreign keys never block.

BEGIN;

DELETE FROM withdrawals;
DELETE FROM wallet_transactions;
DELETE FROM disputes;
DELETE FROM reviews;
DELETE FROM payments;
DELETE FROM bookings;
DELETE FROM time_slots;
DELETE FROM inquiries;
DELETE FROM comments;
DELETE FROM post_likes;
DELETE FROM posts;
DELETE FROM notifications;

UPDATE wallets SET "pendingBalance" = 0, "releasedBalance" = 0, "totalEarnings" = 0, "totalSpent" = 0;

COMMIT;

-- Optional, if you also want to clear teacher onboarding / connections:
--   DELETE FROM verification_documents;
--   DELETE FROM google_accounts;
--   UPDATE teacher_profiles SET "verificationStatus" = 'PENDING';
