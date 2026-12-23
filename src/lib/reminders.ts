import prisma from "./prisma";
import { createNotification } from "./notifications";
import { buildNoticeEmail, sendEmail } from "./email";
import { formatClassTime } from "./classTime";
import { reportError } from "./errorAlerts";

/**
 * Class reminders: "tomorrow" about 24 hours before and "starting soon" about an
 * hour before, to both the student and the teacher of every paid class.
 *
 * Meant to run every 15 minutes (see /api/cron/class-reminders). Each reminder
 * is claimed with a conditional update before it's sent, so overlapping runs
 * never send it twice. A class booked less than ~1h15 before it starts gets
 * only the "starting soon" one.
 */
const H = 60 * 60 * 1000;
const SOON_LEAD_MS = 75 * 60 * 1000; // 1h reminder goes out once a class is ≤ 1h15 away
const DAY_LEAD_MS = 24 * H;
const ACTIVE = ["PAYMENT_COMPLETED", "CONFIRMED"] as const;

type Kind = "day" | "soon";

export async function sendClassReminders(origin: string) {
  const now = new Date();
  const sent = { day: 0, soon: 0 };

  const due = await prisma.booking.findMany({
    where: {
      status: { in: [...ACTIVE] },
      timeSlot: { startTime: { gt: now, lte: new Date(now.getTime() + DAY_LEAD_MS) } },
      OR: [{ reminder24SentAt: null }, { reminder1hSentAt: null }],
    },
    select: {
      id: true,
      reminder24SentAt: true,
      reminder1hSentAt: true,
      timeSlot: { select: { startTime: true } },
    },
    take: 500,
  });

  for (const b of due) {
    const msLeft = b.timeSlot.startTime.getTime() - now.getTime();
    let kind: Kind | null = null;
    if (msLeft <= SOON_LEAD_MS) kind = b.reminder1hSentAt ? null : "soon";
    else kind = b.reminder24SentAt ? null : "day";
    if (!kind) continue;

    // Claim it: only one run gets count === 1. "Soon" also marks "day" as done.
    const claimed = await prisma.booking.updateMany({
      where: kind === "soon"
        ? { id: b.id, reminder1hSentAt: null, status: { in: [...ACTIVE] } }
        : { id: b.id, reminder24SentAt: null, status: { in: [...ACTIVE] } },
      data: kind === "soon"
        ? { reminder1hSentAt: now, reminder24SentAt: b.reminder24SentAt ?? now }
        : { reminder24SentAt: now },
    });
    if (claimed.count === 0) continue;

    try {
      await remind(b.id, kind, origin);
      sent[kind] += 1;
    } catch (err) {
      await reportError("Sending a class reminder", err, { bookingId: b.id });
    }
  }
  return sent;
}

async function remind(bookingId: string, kind: Kind, origin: string) {
  const b = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      studentId: true,
      teacherId: true,
      googleMeetLink: true,
      timeSlot: { select: { startTime: true } },
      student: { select: { firstName: true, email: true, notifyEmail: true } },
      teacher: { select: { firstName: true, email: true, notifyEmail: true } },
      inquiry: { select: { post: { select: { title: true, subject: true } } } },
    },
  });
  if (!b) return;

  const title = b.inquiry?.post?.title || b.inquiry?.post?.subject || "your class";
  const when = formatClassTime(b.timeSlot.startTime);
  const lead = kind === "soon" ? "starts within the hour" : "is tomorrow";
  const heading = kind === "soon" ? "Your class starts soon" : "Your class is tomorrow";

  const sides = [
    {
      userId: b.studentId,
      user: b.student,
      other: b.teacher.firstName,
      tab: "/student/dashboard?tab=classes",
      linkLine: b.googleMeetLink
        ? "Use the Join button in My classes when it's time."
        : "Your teacher hasn't added the class link yet : you'll be notified when they do.",
    },
    {
      userId: b.teacherId,
      user: b.teacher,
      other: b.student.firstName,
      tab: "/teacher/dashboard?tab=classes",
      linkLine: b.googleMeetLink
        ? "Use the Join button in My classes when it's time."
        : "This class has no meeting link yet. Add it in My classes so your student can join.",
    },
  ];

  for (const side of sides) {
    const message = `"${title}" with ${side.other} ${lead} : ${when}. ${side.linkLine}`;
    await createNotification({
      userId: side.userId,
      type: "CLASS_REMINDER",
      title: heading,
      message,
      metadata: { bookingId, kind },
    });
    if (side.user.email && side.user.notifyEmail !== false) {
      await sendEmail({
        to: side.user.email,
        ...buildNoticeEmail({
          subject: `${heading}: ${title}`,
          heading,
          body: message,
          link: `${origin}${side.tab}`,
          cta: "Open My classes",
        }),
      }).catch((e) => console.error("Failed to email class reminder:", e));
    }
  }
}
