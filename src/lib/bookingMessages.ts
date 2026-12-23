import prisma from "./prisma";
import { createNotification } from "./notifications";
import { buildNoticeEmail, sendEmail } from "./email";

/**
 * Notes between the student and teacher of one booked class ("running 5 min
 * late", "bring last week's paper"). Not live chat: the thread loads when the
 * class is opened, and the other side gets a notification.
 */
export const MAX_MESSAGE_LENGTH = 2000;
/** Messaging stays open this long after a class ends, for follow-ups. */
const AFTER_CLASS_MS = 7 * 24 * 60 * 60 * 1000;

type Viewer = { bookingId: string; userId: string };

async function loadBooking(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      studentId: true,
      teacherId: true,
      status: true,
      timeSlot: { select: { endTime: true } },
      inquiry: { select: { post: { select: { title: true, subject: true } } } },
      student: { select: { firstName: true, email: true, notifyEmail: true } },
      teacher: { select: { firstName: true, email: true, notifyEmail: true } },
    },
  });
}

/** Whether new messages can still be sent on this booking. */
export function canMessage(b: { status: string; timeSlot: { endTime: Date } | null }, now = Date.now()) {
  if (b.status === "CANCELLED") return false;
  if (!b.timeSlot) return false;
  return b.timeSlot.endTime.getTime() + AFTER_CLASS_MS > now;
}

/** The thread, oldest first; marks the other side's messages as read. Throws NOT_FOUND / FORBIDDEN. */
export async function listMessages({ bookingId, userId }: Viewer) {
  const b = await loadBooking(bookingId);
  if (!b) throw new Error("NOT_FOUND");
  if (b.studentId !== userId && b.teacherId !== userId) throw new Error("FORBIDDEN");

  await prisma.bookingMessage.updateMany({
    where: { bookingId, senderId: { not: userId }, readAt: null },
    data: { readAt: new Date() },
  });
  const messages = await prisma.bookingMessage.findMany({
    where: { bookingId },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, senderId: true, body: true, createdAt: true, readAt: true },
  });
  return {
    canSend: canMessage(b),
    messages: messages.map((m) => ({ ...m, mine: m.senderId === userId })),
  };
}

/** Sends a message. Throws NOT_FOUND, FORBIDDEN, EMPTY, TOO_LONG or CLOSED. */
export async function sendMessage({ bookingId, userId }: Viewer, rawBody: unknown, origin: string) {
  const body = typeof rawBody === "string" ? rawBody.trim() : "";
  if (!body) throw new Error("EMPTY");
  if (body.length > MAX_MESSAGE_LENGTH) throw new Error("TOO_LONG");

  const b = await loadBooking(bookingId);
  if (!b) throw new Error("NOT_FOUND");
  const fromStudent = b.studentId === userId;
  if (!fromStudent && b.teacherId !== userId) throw new Error("FORBIDDEN");
  if (!canMessage(b)) throw new Error("CLOSED");

  const message = await prisma.bookingMessage.create({
    data: { bookingId, senderId: userId, body },
    select: { id: true, senderId: true, body: true, createdAt: true, readAt: true },
  });

  // One unread notification per class at a time, so a burst of messages
  // doesn't flood the other side.
  const recipientId = fromStudent ? b.teacherId : b.studentId;
  const alreadyNotified = await prisma.notification.findFirst({
    where: { userId: recipientId, type: "MESSAGE_RECEIVED", isRead: false, metadata: { path: ["bookingId"], equals: bookingId } },
    select: { id: true },
  });
  if (!alreadyNotified) {
    const sender = fromStudent ? b.student : b.teacher;
    const recipient = fromStudent ? b.teacher : b.student;
    const title = b.inquiry?.post?.title || b.inquiry?.post?.subject || "your class";
    const text = `${sender.firstName} sent you a message about "${title}". Open the class in My classes to read and reply.`;
    await createNotification({
      userId: recipientId,
      type: "MESSAGE_RECEIVED",
      title: `New message from ${sender.firstName}`,
      message: text,
      metadata: { bookingId },
    }).catch((e) => console.error("Failed to notify message:", e));
    if (recipient.email && recipient.notifyEmail !== false) {
      await sendEmail({
        to: recipient.email,
        ...buildNoticeEmail({
          subject: `New message from ${sender.firstName}`,
          heading: "You have a new message",
          body: text,
          link: `${origin}/${fromStudent ? "teacher" : "student"}/dashboard?tab=classes`,
          cta: "Open My classes",
        }),
      }).catch((e) => console.error("Failed to email message notice:", e));
    }
  }

  return { ...message, mine: true };
}
