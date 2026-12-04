import prisma from "./prisma";
import { refundBookingToStudent, settleDueBookings } from "./wallet";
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

  // A student withdrawing a request the teacher hadn't accepted: mark its inquiry
  // withdrawn too (only when still pending, so offer/accepted inquiries are left
  // alone).
  await prisma.inquiry.updateMany({
    where: { id: booking.inquiryId, status: "PENDING" },
    data: { status: "CANCELLED" },
  });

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
 * A requested class waits unpaid in PENDING_CONFIRMATION until the teacher
 * accepts it. Accepting doesn't confirm the class : it moves to PENDING_PAYMENT
 * and asks the student to pay. The class only becomes real (CONFIRMED, with a
 * Meet link) once they pay from My Classes. The seat was already held at request
 * time, so it stays reserved through acceptance.
 * Throws NOT_FOUND / FORBIDDEN / NOT_PENDING when it can't be accepted.
 */
export async function acceptPendingBooking(bookingId: string, teacherId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, teacherId: true, studentId: true, status: true, inquiryId: true },
  });
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.teacherId !== teacherId) throw new Error("FORBIDDEN");
  if (booking.status !== "PENDING_CONFIRMATION") throw new Error("NOT_PENDING");

  // Flip the booking and its request inquiry together, so the Inquiries inbox
  // and My Classes always read the same state.
  await prisma.$transaction([
    prisma.booking.update({ where: { id: bookingId }, data: { status: "PENDING_PAYMENT" } }),
    prisma.inquiry.update({ where: { id: booking.inquiryId }, data: { status: "ACCEPTED" } }),
  ]);

  await createNotification({
    userId: booking.studentId,
    type: "BOOKING_CONFIRMED",
    title: "Request accepted : pay to confirm",
    message: "The teacher accepted your request. Pay for it in My Classes to lock in the class : the seat is held for you until the class starts.",
    metadata: { bookingId },
  });
  await createNotification({
    userId: booking.teacherId,
    type: "BOOKING_CONFIRMED",
    title: "Request accepted",
    message: "You accepted the request. It's confirmed once the student pays : you'll find it on your schedule then.",
    metadata: { bookingId },
  });

  return { accepted: true };
}

/**
 * Cancels an unpaid booking (a request not yet accepted, or accepted but not yet
 * paid), frees its seat, and refunds in full if anything was somehow paid (a
 * no-op in the normal case, since these haven't been charged). Shared by a
 * teacher declining and by the auto-expiry at class start. Safe to run twice.
 */
async function cancelUnpaidBooking(bookingId: string, reason: string) {
  await refundBookingToStudent(bookingId, reason); // no canceller => full refund if paid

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
 * The teacher declines a requested booking: it's cancelled and the seat freed.
 * Nothing was ever paid, so there's nothing to refund. Throws NOT_FOUND /
 * FORBIDDEN / NOT_PENDING when it doesn't apply.
 */
export async function declinePendingBooking(bookingId: string, teacherId: string, reason?: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, teacherId: true, studentId: true, status: true, inquiryId: true },
  });
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.teacherId !== teacherId) throw new Error("FORBIDDEN");
  if (booking.status !== "PENDING_CONFIRMATION") throw new Error("NOT_PENDING");

  await cancelUnpaidBooking(bookingId, reason || "The teacher couldn't take this class");
  // Mirror the decline onto the request inquiry so the inbox shows it declined.
  await prisma.inquiry.update({ where: { id: booking.inquiryId }, data: { status: "REJECTED" } });

  await createNotification({
    userId: booking.studentId,
    type: "BOOKING_CANCELLED",
    title: "Request declined",
    message: "The teacher couldn't take this class, so your request was declined. You weren't charged.",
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

  // Accepted but never paid before the class started: nothing to refund, but the
  // seat it was holding must be freed. One at a time, so each frees its own seat.
  const unpaid = await prisma.booking.findMany({
    where: { ...scope, status: "PENDING_PAYMENT", timeSlot: { startTime: { lte: now } } },
    select: { id: true, studentId: true },
  });
  for (const b of unpaid) {
    try {
      await cancelUnpaidBooking(b.id, "Not paid before the class started");
      await createNotification({
        userId: b.studentId,
        type: "BOOKING_CANCELLED",
        title: "Request expired",
        message: "You didn't pay for your accepted class before it started, so the booking was cancelled and the seat freed.",
        metadata: { bookingId: b.id },
      });
    } catch (err) {
      console.error("Couldn't auto-cancel an unpaid booking:", err);
    }
  }

  // The teacher never accepted the request before the class started: cancel it
  // and free the seat. Nothing was ever paid, so there's nothing to refund.
  const unconfirmed = await prisma.booking.findMany({
    where: { ...scope, status: "PENDING_CONFIRMATION", timeSlot: { startTime: { lte: now } } },
    select: { id: true, studentId: true },
  });
  for (const b of unconfirmed) {
    try {
      await cancelUnpaidBooking(b.id, "The teacher didn't accept the request before the class started");
      await createNotification({
        userId: b.studentId,
        type: "BOOKING_CANCELLED",
        title: "Request not accepted",
        message: "The teacher didn't accept your request before the class started, so it was cancelled. You weren't charged.",
        metadata: { bookingId: b.id },
      });
    } catch (err) {
      console.error("Couldn't auto-cancel an unconfirmed request:", err);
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
