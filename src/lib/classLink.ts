import prisma from "./prisma";
import { createNotification } from "./notifications";

/**
 * A class's meeting link. Teachers who connected Google Calendar get a Meet
 * link automatically; everyone else (or anyone who prefers Zoom, Teams…) adds
 * their own here. Both live in Booking.googleMeetLink.
 */

const MAX_LINK_LENGTH = 500;

/** Statuses of a paid class that is still going ahead. */
export const LINKABLE_STATUSES = ["PAYMENT_COMPLETED", "CONFIRMED", "IN_PROGRESS"] as const;

/**
 * Cleans a pasted meeting link. Adds https:// when the scheme is missing
 * ("zoom.us/j/123"), upgrades http, and refuses anything that isn't a web
 * address (javascript:, mailto:, bare words). Returns null when invalid.
 */
export function normalizeClassLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || value.length > MAX_LINK_LENGTH || /\s/.test(value)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:") return null;
  // Needs a real host with a dot (meet.google.com, zoom.us), not "https://foo".
  if (!url.hostname.includes(".") || url.username || url.password) return null;
  return url.toString();
}

/**
 * The teacher sets (or replaces) the meeting link of one of their paid,
 * not-yet-ended classes, and the student is told. Throws NOT_FOUND, FORBIDDEN,
 * INVALID_LINK, NOT_LINKABLE or CLASS_ENDED.
 */
export async function setClassLink(bookingId: string, teacherId: string, rawLink: unknown) {
  const link = normalizeClassLink(rawLink);
  if (!link) throw new Error("INVALID_LINK");

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      teacherId: true,
      studentId: true,
      status: true,
      googleMeetLink: true,
      timeSlot: { select: { endTime: true } },
      inquiry: { select: { post: { select: { title: true, subject: true } } } },
    },
  });
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.teacherId !== teacherId) throw new Error("FORBIDDEN");
  if (!(LINKABLE_STATUSES as readonly string[]).includes(booking.status)) throw new Error("NOT_LINKABLE");
  if (!booking.timeSlot || booking.timeSlot.endTime <= new Date()) throw new Error("CLASS_ENDED");

  if (booking.googleMeetLink === link) return { googleMeetLink: link, changed: false };

  // Only write if the status hasn't moved on (e.g. cancelled) since we read it.
  const { count } = await prisma.booking.updateMany({
    where: { id: bookingId, status: booking.status },
    data: { googleMeetLink: link },
  });
  if (count === 0) throw new Error("NOT_LINKABLE");

  const title = booking.inquiry?.post?.title || booking.inquiry?.post?.subject || "your class";
  await createNotification({
    userId: booking.studentId,
    type: "MEETING_LINK_CREATED",
    title: booking.googleMeetLink ? "Class link updated" : "Class link ready",
    message: booking.googleMeetLink
      ? `Your teacher changed the link for "${title}". Use the Join button in My classes.`
      : `Your teacher added the link for "${title}". Use the Join button in My classes.`,
    metadata: { bookingId },
  }).catch((e) => console.error("Failed to notify student of class link:", e));

  return { googleMeetLink: link, changed: true };
}

/**
 * After a class is confirmed: if it still has no link (Google not connected or
 * not configured), use the teacher's default class link when they have one,
 * otherwise remind them to add a link. Best-effort, never throws.
 */
export async function promptTeacherForClassLink(bookingId: string) {
  try {
    const b = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { teacherId: true, googleMeetLink: true, teacher: { select: { teacherProfile: { select: { defaultClassLink: true } } } } },
    });
    if (!b || b.googleMeetLink) return;

    const fallback = b.teacher?.teacherProfile?.defaultClassLink;
    if (fallback) {
      await setClassLink(bookingId, b.teacherId, fallback);
      return;
    }

    await createNotification({
      userId: b.teacherId,
      type: "MEETING_LINK_CREATED",
      title: "Add a class link",
      message: "A new class has no meeting link yet. Open My classes and add your Zoom, Meet or Teams link so the student can join. Tip: save a default class link in Settings and it's added for you.",
      metadata: { bookingId },
    });
  } catch (err) {
    console.error("Failed to prompt teacher for class link:", err);
  }
}

/**
 * Saves (or clears, with an empty value) a teacher's default class link, then
 * adds it to their paid, upcoming classes that still have no link. Throws
 * INVALID_LINK or NOT_TEACHER.
 */
export async function setDefaultClassLink(teacherId: string, rawLink: unknown) {
  const clearing = rawLink == null || (typeof rawLink === "string" && rawLink.trim() === "");
  const link = clearing ? null : normalizeClassLink(rawLink);
  if (!clearing && !link) throw new Error("INVALID_LINK");

  const profile = await prisma.teacherProfile.findUnique({ where: { userId: teacherId }, select: { id: true } });
  if (!profile) throw new Error("NOT_TEACHER");
  await prisma.teacherProfile.update({ where: { id: profile.id }, data: { defaultClassLink: link } });

  let applied = 0;
  if (link) {
    const missing = await prisma.booking.findMany({
      where: {
        teacherId,
        googleMeetLink: null,
        status: { in: [...LINKABLE_STATUSES] },
        timeSlot: { endTime: { gt: new Date() } },
      },
      select: { id: true },
      take: 100,
    });
    for (const m of missing) {
      try {
        await setClassLink(m.id, teacherId, link);
        applied += 1;
      } catch (err) {
        console.error(`Couldn't apply default link to booking ${m.id}:`, err);
      }
    }
  }
  return { defaultClassLink: link, applied };
}
