import prisma from "./prisma";
import { refundBookingToStudent, settleDueBookings, createMeetLinkForBooking, emailBookingConfirmation } from "./wallet";
import { releaseSeat } from "./seats";
import { createNotification } from "./notifications";
import { DISPUTE_WINDOW_HOURS } from "./disputeReasons";
import { Prisma } from "@prisma/client";

/** Bookings that still hold a seat and haven't happened yet. */
export const OPEN_BOOKING_STATUSES = ["PENDING_PAYMENT", "PAYMENT_COMPLETED", "PENDING_CONFIRMATION", "CONFIRMED"] as const;

/**
 * Paid bookings that become COMPLETED once their class has ended. Note this
 * excludes PENDING_CONFIRMATION: a booking the teacher never accepted must be
 * refunded, not completed and paid out.
 */
const PAID_BOOKING_STATUSES = ["PAYMENT_COMPLETED", "CONFIRMED", "IN_PROGRESS"] as const;

/**
 * Cancels one booking: refunds anything paid to the student's wallet, marks
 * it cancelled and gives the seat back. Throws CLASS_STARTED once the class
 * has begun (a finished class can't be refunded), and ESCROW_RELEASED when
 * the money has already been paid out to the teacher.
 */
export async function cancelBooking(bookingId: string, reason?: string, cancelledByUserId?: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { timeSlot: { select: { startTime: true } } },
  });
  if (!booking) throw new Error("NOT_FOUND");
  const cutoff = booking.timeSlot.startTime.getTime() - (60 * 60 * 1000);
  if (Date.now() > cutoff) throw new Error("TOO_LATE_TO_CANCEL");

  // A booking the teacher hasn't accepted yet was never a confirmed class, so
  // cancelling it (by either side) is a full refund with no cancellation fee.
  const whoPaysFee = booking.status === "PENDING_CONFIRMATION" ? undefined : cancelledByUserId;

  // Refund first: if the money has already cleared into the teacher's
  // earnings there is nothing to reverse, and the booking stays as it is.
  const refund = await refundBookingToStudent(bookingId, reason, whoPaysFee);

  // Cancel and give the seat back together, so a group slot's seat count
  // never disagrees with its bookings.
  const cancelled = await prisma.$transaction(async (tx) => {
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: reason ?? null,
      },
    });
    await releaseSeat(tx, booking.timeSlotId);
    return updated;
  });

  return {
    booking: cancelled,
    refunded: refund.refunded,
    cancellationFee: refund.cancellationFee,
  };
}

/**
 * A directly-booked class is paid and held in PENDING_CONFIRMATION until the
 * teacher accepts it. The teacher accepting turns it into a real upcoming
 * class: it's confirmed, gets a Google Meet link, and both sides are told.
 * Throws NOT_FOUND / FORBIDDEN / NOT_PENDING when it can't be accepted.
 */
export async function acceptPendingBooking(bookingId: string, teacherId: string, origin?: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, teacherId: true, studentId: true, status: true },
  });
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.teacherId !== teacherId) throw new Error("FORBIDDEN");
  if (booking.status !== "PENDING_CONFIRMATION") throw new Error("NOT_PENDING");

  await prisma.booking.update({ where: { id: bookingId }, data: { status: "CONFIRMED" } });

  // Meet link + calendar now that it's a real class (best-effort, never throws).
  await createMeetLinkForBooking(bookingId);

  await createNotification({
    userId: booking.studentId,
    type: "BOOKING_CONFIRMED",
    title: "Your class is confirmed",
    message: "The teacher accepted your booking : it's now a confirmed upcoming class. Find it in My Classes.",
    metadata: { bookingId },
  });
  await createNotification({
    userId: booking.teacherId,
    type: "BOOKING_CONFIRMED",
    title: "Booking confirmed",
    message: "You accepted the booking : it's now on your schedule.",
    metadata: { bookingId },
  });

  // Best-effort "class is booked" emails to both sides.
  await emailBookingConfirmation(bookingId, origin);

  return { confirmed: true };
}

/**
 * Refunds a paid-but-unconfirmed booking in full (no fee), cancels it and gives
 * the seat back. Shared by a teacher declining and by the auto-expiry when a
 * booking is still unconfirmed at class start. Safe to run more than once.
 */
async function refundUnconfirmedBooking(bookingId: string, reason: string) {
  await refundBookingToStudent(bookingId, reason); // no canceller => full refund

  await prisma.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: bookingId }, select: { timeSlotId: true, status: true } });
    if (!b || b.status === "CANCELLED") return;
    await tx.booking.update({
      where: { id: bookingId },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: reason },
    });
    await releaseSeat(tx, b.timeSlotId);
  });
}

/**
 * The teacher declines a pending booking: the student is refunded in full (no
 * fee, since the class was never confirmed), the booking is cancelled and the
 * seat freed. Throws NOT_FOUND / FORBIDDEN / NOT_PENDING when it doesn't apply.
 */
export async function declinePendingBooking(bookingId: string, teacherId: string, reason?: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, teacherId: true, studentId: true, status: true },
  });
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.teacherId !== teacherId) throw new Error("FORBIDDEN");
  if (booking.status !== "PENDING_CONFIRMATION") throw new Error("NOT_PENDING");

  await refundUnconfirmedBooking(bookingId, reason || "The teacher couldn't take this class");

  await createNotification({
    userId: booking.studentId,
    type: "BOOKING_CANCELLED",
    title: "Booking declined : refunded",
    message: "The teacher couldn't take this class, so your payment has been fully refunded to your wallet.",
    metadata: { bookingId },
  });

  return { declined: true };
}

/**
 * Closes out classes whose time has passed, for one teacher or student:
 * a paid class that has ended becomes COMPLETED, its earnings are released
 * once the report window has closed (see settleDueBookings), and a booking
 * still unpaid when its class started is cancelled.
 *
 * Runs whenever classes or wallets are loaded, so statuses and balances are
 * right without a background job. Safe to run repeatedly or concurrently:
 * each step only acts on rows still in the earlier state.
 */
export async function settleFinishedBookings(who?: { teacherId: string } | { studentId: string }) {
  const now = new Date();
  // Omitting `who` settles every user's bookings — used by the settlement cron.
  const scope = who ?? {};

  const finished = await prisma.booking.findMany({
    where: { ...scope, status: { in: [...PAID_BOOKING_STATUSES] }, timeSlot: { endTime: { lte: now } } },
    select: { id: true },
  });
  if (finished.length > 0) {
    const finishedIds = finished.map((b) => b.id);
    // Flip them all to COMPLETED in one query (the status guard keeps it idempotent),
    // instead of a round-trip per booking.
    await prisma.booking.updateMany({
      where: { id: { in: finishedIds }, status: { in: [...PAID_BOOKING_STATUSES] } },
      data: { status: "COMPLETED", completedAt: now },
    });
    // Only the rows THIS run just flipped carry our exact `now`, so prompt only
    // those — a concurrent run can't double-send the "did your class happen?" ask.
    const justCompleted = await prisma.booking.findMany({
      where: { id: { in: finishedIds }, status: "COMPLETED", completedAt: now },
      select: { id: true, studentId: true, teacherId: true, teacher: { select: { firstName: true } } },
    });
    await notifyClassCompletions(justCompleted);
  }

  try {
    // Window closed: pay out, apply no-show fees, or send conflicts to an admin.
    await settleDueBookings(who);
  } catch (err) {
    console.error("Couldn't settle due bookings:", err);
  }

  // Never paid and the class has started: nothing to refund, nothing to teach.
  await prisma.booking.updateMany({
    where: { ...scope, status: "PENDING_PAYMENT", timeSlot: { startTime: { lte: now } } },
    data: { status: "CANCELLED", cancelledAt: now, cancellationReason: "Not paid before the class started" },
  });

  // Paid but the teacher never accepted it before the class started: refund the
  // student in full and free the seat. One at a time, so each gets its reversal.
  const unconfirmed = await prisma.booking.findMany({
    where: { ...scope, status: "PENDING_CONFIRMATION", timeSlot: { startTime: { lte: now } } },
    select: { id: true, studentId: true },
  });
  for (const b of unconfirmed) {
    try {
      await refundUnconfirmedBooking(b.id, "The teacher didn't confirm before the class started");
      await createNotification({
        userId: b.studentId,
        type: "BOOKING_CANCELLED",
        title: "Booking not confirmed : refunded",
        message: "The teacher didn't confirm your booking in time, so your payment has been fully refunded to your wallet.",
        metadata: { bookingId: b.id },
      });
    } catch (err) {
      console.error("Couldn't auto-refund an unconfirmed booking:", err);
    }
  }
}

/**
 * Sends the one-time "did your class happen?" prompt to both sides of each
 * just-completed booking, in two batched queries (one preference lookup, one
 * insert) rather than several per booking. Honors each user's in-app preference,
 * like createNotification. Never throws.
 */
async function notifyClassCompletions(
  bookings: { id: string; studentId: string; teacherId: string; teacher: { firstName: string } }[],
) {
  if (bookings.length === 0) return;
  try {
    const userIds = Array.from(new Set(bookings.flatMap((b) => [b.studentId, b.teacherId])));
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, notifyInApp: true },
    });
    const muted = new Set(users.filter((u) => u.notifyInApp === false).map((u) => u.id));

    const rows: Prisma.NotificationCreateManyInput[] = [];
    for (const b of bookings) {
      if (!muted.has(b.studentId)) {
        rows.push({
          userId: b.studentId,
          type: "CLASS_COMPLETION",
          title: "Did your class happen?",
          message: `Confirm your class with ${b.teacher.firstName} went ahead, or report a problem if it did not. You have ${DISPUTE_WINDOW_HOURS} hours. Find it in My Classes.`,
          metadata: { bookingId: b.id },
        });
      }
      if (!muted.has(b.teacherId)) {
        rows.push({
          userId: b.teacherId,
          type: "CLASS_COMPLETION",
          title: "Did your class happen?",
          message: `Confirm your class went ahead, or mark the student as a no-show if they didn't join. You have ${DISPUTE_WINDOW_HOURS} hours. Find it in My Classes.`,
          metadata: { bookingId: b.id },
        });
      }
    }
    if (rows.length > 0) await prisma.notification.createMany({ data: rows });
  } catch (err) {
    console.error("Couldn't send class-completion notifications:", err);
  }
}
