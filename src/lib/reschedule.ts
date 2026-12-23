import prisma from "./prisma";
import { createNotification } from "./notifications";
import { buildNoticeEmail, sendEmail } from "./email";
import { OPEN_BOOKING_STATUSES } from "./bookings";
import { releaseSeat } from "./seats";
import { formatClassTime } from "./classTime";

/**
 * Moving a booked one-to-one class to a new time. Either side proposes a new
 * start (same length as the class); the other accepts or declines. Nothing is
 * charged either way. Group classes can't be moved, since one slot is shared.
 *
 * Accepting gives the booking its own new time slot and frees the old one.
 */
const H = 60 * 60 * 1000;
/** Same cut-off as cancelling: a class can't be moved in its last hour. */
const CUTOFF_MS = 1 * H;
/** The new time must leave the other side a little notice. */
const MIN_NOTICE_MS = 2 * H;
const MAX_AHEAD_MS = 90 * 24 * H;
const MOVABLE = ["PAYMENT_COMPLETED", "CONFIRMED"] as const;

export type RescheduleError =
  | "NOT_FOUND" | "FORBIDDEN" | "GROUP_CLASS" | "NOT_MOVABLE" | "TOO_LATE" | "BAD_TIME"
  | "SAME_TIME" | "TEACHER_BUSY" | "STUDENT_BUSY" | "OTHER_PENDING" | "NOT_PENDING";

const fail = (code: RescheduleError): never => {
  throw new Error(code);
};

async function loadBooking(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true, studentId: true, teacherId: true, status: true, classType: true, timeSlotId: true,
      timeSlot: { select: { startTime: true, endTime: true, postId: true } },
      inquiry: { select: { post: { select: { title: true, subject: true } } } },
      student: { select: { firstName: true, email: true, notifyEmail: true } },
      teacher: { select: { firstName: true, email: true, notifyEmail: true } },
    },
  });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadBooking>>>;

/** Overlaps with another active class of the teacher or the student? */
async function clash(b: Loaded, start: Date, end: Date) {
  const overlapping = (who: { teacherId: string } | { studentId: string }) =>
    prisma.booking.count({
      where: {
        ...who,
        id: { not: b.id },
        status: { in: [...OPEN_BOOKING_STATUSES, "IN_PROGRESS"] },
        timeSlot: { startTime: { lt: end }, endTime: { gt: start } },
      },
    });
  if (await overlapping({ teacherId: b.teacherId })) fail("TEACHER_BUSY");
  if (await overlapping({ studentId: b.studentId })) fail("STUDENT_BUSY");
}

function checkMovable(b: Loaded, now: number) {
  if (b.classType !== "INDIVIDUAL") fail("GROUP_CLASS");
  if (!(MOVABLE as readonly string[]).includes(b.status)) fail("NOT_MOVABLE");
  if (b.timeSlot.startTime.getTime() - now < CUTOFF_MS) fail("TOO_LATE");
}

function checkNewStart(b: Loaded, start: Date, now: number) {
  if (Number.isNaN(start.getTime())) fail("BAD_TIME");
  if (start.getTime() - now < MIN_NOTICE_MS || start.getTime() - now > MAX_AHEAD_MS) fail("BAD_TIME");
  if (start.getTime() === b.timeSlot.startTime.getTime()) fail("SAME_TIME");
}

const titleOf = (b: Loaded) => b.inquiry?.post?.title || b.inquiry?.post?.subject || "your class";

async function tell(b: Loaded, toStudent: boolean, title: string, message: string, origin: string) {
  const userId = toStudent ? b.studentId : b.teacherId;
  const user = toStudent ? b.student : b.teacher;
  await createNotification({ userId, type: "RESCHEDULE_REQUEST", title, message, metadata: { bookingId: b.id } })
    .catch((e) => console.error("Failed to notify reschedule:", e));
  if (user.email && user.notifyEmail !== false) {
    await sendEmail({
      to: user.email,
      ...buildNoticeEmail({
        subject: title,
        heading: title,
        body: message,
        link: `${origin}/${toStudent ? "student" : "teacher"}/dashboard?tab=classes`,
        cta: "Open My classes",
      }),
    }).catch((e) => console.error("Failed to email reschedule notice:", e));
  }
}

/** Proposes a new start time. Replaces the proposer's own pending request, if any. */
export async function proposeReschedule(bookingId: string, userId: string, startISO: unknown, rawNote: unknown, origin: string) {
  const b = await loadBooking(bookingId);
  if (!b) return fail("NOT_FOUND");
  const fromStudent = b.studentId === userId;
  if (!fromStudent && b.teacherId !== userId) fail("FORBIDDEN");
  const now = Date.now();
  checkMovable(b, now);

  const start = new Date(typeof startISO === "string" ? startISO : NaN);
  checkNewStart(b, start, now);
  const end = new Date(start.getTime() + (b.timeSlot.endTime.getTime() - b.timeSlot.startTime.getTime()));
  await clash(b, start, end);

  const note = typeof rawNote === "string" ? rawNote.trim().slice(0, 500) || null : null;

  const request = await prisma.$transaction(async (tx) => {
    const pending = await tx.rescheduleRequest.findFirst({ where: { bookingId, status: "PENDING" } });
    if (pending && pending.proposedById !== userId) fail("OTHER_PENDING");
    if (pending) {
      await tx.rescheduleRequest.update({ where: { id: pending.id }, data: { status: "WITHDRAWN", respondedAt: new Date() } });
    }
    return tx.rescheduleRequest.create({
      data: { bookingId, proposedById: userId, newStartTime: start, newEndTime: end, note },
    });
  });

  const who = fromStudent ? b.student.firstName : b.teacher.firstName;
  await tell(
    b,
    !fromStudent,
    `${who} wants to move a class`,
    `${who} asked to move "${titleOf(b)}" from ${formatClassTime(b.timeSlot.startTime)} to ${formatClassTime(start)}.${note ? ` Note: ${note}` : ""} Accept or decline it in My classes.`,
    origin
  );
  return request;
}

/** The other side accepts or declines; the proposer can withdraw. */
export async function respondToReschedule(requestId: string, userId: string, action: unknown, origin: string) {
  if (action !== "accept" && action !== "decline" && action !== "withdraw") fail("NOT_PENDING");
  const req = await prisma.rescheduleRequest.findUnique({ where: { id: requestId } });
  if (!req) return fail("NOT_FOUND");
  const b = await loadBooking(req.bookingId);
  if (!b) return fail("NOT_FOUND");
  if (b.studentId !== userId && b.teacherId !== userId) fail("FORBIDDEN");
  if (req.status !== "PENDING") fail("NOT_PENDING");

  const proposer = req.proposedById;
  if (action === "withdraw" ? userId !== proposer : userId === proposer) fail("FORBIDDEN");

  const studentResponds = userId === b.studentId;
  const responderName = studentResponds ? b.student.firstName : b.teacher.firstName;

  if (action !== "accept") {
    const { count } = await prisma.rescheduleRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: action === "decline" ? "DECLINED" : "WITHDRAWN", respondedAt: new Date() },
    });
    if (count === 0) fail("NOT_PENDING");
    if (action === "decline") {
      await tell(b, !studentResponds, "Time change declined",
        `${responderName} kept "${titleOf(b)}" at ${formatClassTime(b.timeSlot.startTime)}.`, origin);
    }
    return { status: action === "decline" ? "DECLINED" : "WITHDRAWN" };
  }

  const now = Date.now();
  checkMovable(b, now);
  if (req.newStartTime.getTime() - now < CUTOFF_MS) fail("BAD_TIME");
  await clash(b, req.newStartTime, req.newEndTime);

  const oldStart = b.timeSlot.startTime;
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.rescheduleRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: "ACCEPTED", respondedAt: new Date() },
    });
    if (claimed.count === 0) fail("NOT_PENDING");

    const slot = await tx.timeSlot.create({
      data: {
        postId: b.timeSlot.postId,
        startTime: req.newStartTime,
        endTime: req.newEndTime,
        status: "BOOKED",
        bookedAs: "INDIVIDUAL",
      },
    });
    const moved = await tx.booking.updateMany({
      where: { id: b.id, status: { in: [...MOVABLE] }, timeSlotId: b.timeSlotId },
      data: { timeSlotId: slot.id, reminder24SentAt: null, reminder1hSentAt: null },
    });
    if (moved.count === 0) fail("NOT_MOVABLE");
    await releaseSeat(tx, b.timeSlotId);
  });

  const message = `"${titleOf(b)}" moved from ${formatClassTime(oldStart)} to ${formatClassTime(req.newStartTime)}. Your meeting link stays the same.`;
  await tell(b, true, "Class time changed", message, origin);
  await tell(b, false, "Class time changed", message, origin);
  return { status: "ACCEPTED", startTime: req.newStartTime, endTime: req.newEndTime };
}

/** Pending requests past their usefulness (the class is about to start) are expired lazily. */
export async function expireStaleReschedules(where: { bookingId?: string } = {}) {
  await prisma.rescheduleRequest.updateMany({
    where: { ...where, status: "PENDING", OR: [
      { newStartTime: { lt: new Date(Date.now() + CUTOFF_MS) } },
      { booking: { timeSlot: { startTime: { lt: new Date(Date.now() + CUTOFF_MS) } } } },
      { booking: { status: { notIn: [...MOVABLE] } } },
    ] },
    data: { status: "EXPIRED", respondedAt: new Date() },
  });
}

export const RESCHEDULE_ERRORS: Record<RescheduleError, { error: string; status: number }> = {
  NOT_FOUND: { error: "Class not found", status: 404 },
  FORBIDDEN: { error: "You can't do that for this class", status: 403 },
  GROUP_CLASS: { error: "Group classes can't be moved, since other students share the time", status: 400 },
  NOT_MOVABLE: { error: "Only a paid, confirmed class can be moved", status: 409 },
  TOO_LATE: { error: "A class can't be moved in the hour before it starts", status: 400 },
  BAD_TIME: { error: "Pick a new time at least 2 hours from now and within 90 days", status: 400 },
  SAME_TIME: { error: "That's the class's current time", status: 400 },
  TEACHER_BUSY: { error: "The teacher already has a class at that time", status: 409 },
  STUDENT_BUSY: { error: "The student already has a class at that time", status: 409 },
  OTHER_PENDING: { error: "The other side has already proposed a new time : answer theirs first", status: 409 },
  NOT_PENDING: { error: "This request has already been answered", status: 409 },
};
