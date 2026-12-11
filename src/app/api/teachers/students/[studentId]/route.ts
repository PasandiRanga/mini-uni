export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { settleFinishedBookings } from "@/lib/bookings";

/**
 * GET : the current teacher's relationship with one student.
 * Scoped to this teacher only — a teacher never sees a student's dealings with
 * anyone else. Aggregates classes done, net earnings, cancellations and the
 * upcoming bookings between the two, plus the student's public profile.
 */
export async function GET(request: Request, props: { params: Promise<{ studentId: string }> }) {
  const params = await props.params;
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.role !== "TEACHER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const teacherId = session.sub;
    const studentId = params.studentId;

    // Settle anything that just finished so counts and earnings are current.
    await settleFinishedBookings({ teacherId });

    const student = await prisma.user.findFirst({
      where: { id: studentId, role: "STUDENT" },
      // Public-safe: no email or contact details.
      select: {
        id: true,
        firstName: true,
        lastName: true,
        studentProfile: { select: { grade: true, interests: true } },
      },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const bookings = await prisma.booking.findMany({
      where: { teacherId, studentId },
      select: {
        id: true,
        status: true,
        fee: true,
        classType: true,
        timeSlot: { select: { startTime: true, endTime: true } },
        inquiry: { select: { post: { select: { title: true, subject: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    // Must have had at least one real class together to view anything.
    if (bookings.length === 0) {
      return NextResponse.json({ error: "No shared classes with this student" }, { status: 404 });
    }

    const now = new Date();
    let completedCount = 0;
    let cancelledCount = 0;
    const subjects = new Set<string>();
    const types = new Set<string>();
    const upcoming: { id: string; title: string; subject: string | null; startTime: string | null; status: string }[] = [];
    let lastClass: string | null = null;

    for (const b of bookings) {
      const subject = b.inquiry?.post?.subject;
      if (subject) subjects.add(subject);
      if (b.classType) types.add(b.classType);

      const start = b.timeSlot?.startTime ? new Date(b.timeSlot.startTime) : null;
      const end = b.timeSlot?.endTime ? new Date(b.timeSlot.endTime) : null;

      if (b.status === "COMPLETED") {
        completedCount += 1;
        const iso = start?.toISOString() ?? null;
        if (iso && (!lastClass || iso > lastClass)) lastClass = iso;
      } else if (b.status === "CANCELLED") {
        cancelledCount += 1;
      } else if (
        ["PAYMENT_COMPLETED", "PENDING_CONFIRMATION", "CONFIRMED", "IN_PROGRESS"].includes(b.status) &&
        (!end || end >= now)
      ) {
        upcoming.push({
          id: b.id,
          title: b.inquiry?.post?.title || b.inquiry?.post?.subject || "Class",
          subject: b.inquiry?.post?.subject ?? null,
          startTime: start?.toISOString() ?? null,
          status: b.status,
        });
      }
    }

    // Soonest first.
    upcoming.sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));

    // Net earnings from this student: what cleared to the teacher (RELEASE),
    // less any no-show penalties (PENALTY). Only completed transactions count.
    // Grouped per booking so each class can show what it earned.
    const bookingIds = bookings.map((b) => b.id);
    const txns = bookingIds.length
      ? await prisma.walletTransaction.groupBy({
          by: ["bookingId", "type"],
          where: { bookingId: { in: bookingIds }, status: "COMPLETED", type: { in: ["RELEASE", "PENALTY"] } },
          _sum: { amount: true },
        })
      : [];
    const netByBooking = new Map<string, number>();
    for (const t of txns) {
      if (!t.bookingId) continue;
      const sum = Number(t._sum.amount ?? 0);
      const cur = netByBooking.get(t.bookingId) ?? 0;
      netByBooking.set(t.bookingId, t.type === "PENALTY" ? cur - sum : cur + sum);
    }
    let earnings = new Prisma.Decimal(0);
    for (const v of netByBooking.values()) earnings = earnings.add(v);

    // Full class history with this student — most recent first — so the profile
    // can show completed, cancelled and upcoming classes, not just upcoming.
    const history = bookings
      .map((b) => ({
        id: b.id,
        title: b.inquiry?.post?.title || b.inquiry?.post?.subject || "Class",
        subject: b.inquiry?.post?.subject ?? null,
        classType: b.classType ?? null,
        status: b.status,
        startTime: b.timeSlot?.startTime ? new Date(b.timeSlot.startTime).toISOString() : null,
        fee: b.fee != null ? Number(b.fee) : null,
        earned: netByBooking.get(b.id) ?? null,
      }))
      .sort((a, z) => (z.startTime || "").localeCompare(a.startTime || ""));

    return NextResponse.json({
      student: {
        id: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        grade: student.studentProfile?.grade ?? null,
        interests: student.studentProfile?.interests ?? [],
      },
      stats: {
        totalClasses: completedCount + upcoming.length, // relationship classes going forward + done
        completedCount,
        cancelledCount,
        upcomingCount: upcoming.length,
        earnings: earnings.toNumber(),
        subjects: Array.from(subjects),
        types: Array.from(types),
        lastClass,
      },
      upcoming,
      history,
    });
  } catch (error) {
    console.error("Error fetching teacher-student detail:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
