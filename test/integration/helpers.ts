import prisma from "@/lib/prisma";

export const BASE_URL = "http://localhost:3100";

let counter = 0;
const unique = () => `${Date.now()}-${++counter}`;

/** A verified, active user. Teachers are already approved. */
export async function createUser(role: "STUDENT" | "TEACHER") {
  return prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${unique()}@test.local`,
      firstName: "Test",
      lastName: role === "TEACHER" ? "Teacher" : "Student",
      role,
      emailVerified: true,
      ...(role === "TEACHER"
        ? { teacherProfile: { create: { verificationStatus: "APPROVED" } } }
        : { studentProfile: { create: {} } }),
    },
  });
}

/** Gives a user a wallet with this much spendable money. */
export async function fundWallet(userId: string, amount: number) {
  return prisma.wallet.upsert({
    where: { userId },
    create: { userId, releasedBalance: amount },
    update: { releasedBalance: amount },
  });
}

export async function walletOf(userId: string) {
  const w = await prisma.wallet.findUnique({ where: { userId } });
  return {
    released: Number(w?.releasedBalance ?? 0),
    pending: Number(w?.pendingBalance ?? 0),
    totalEarnings: Number(w?.totalEarnings ?? 0),
    totalSpent: Number(w?.totalSpent ?? 0),
  };
}

/**
 * A teacher's class post with one time slot, and a student's unpaid booking
 * of it. `endsHoursAgo` puts the slot in the past (for settlement tests).
 */
export async function createUnpaidBooking({ fee = 1000, endsHoursAgo }: { fee?: number; endsHoursAgo?: number } = {}) {
  const teacher = await createUser("TEACHER");
  const student = await createUser("STUDENT");

  const end = endsHoursAgo === undefined ? new Date(Date.now() + 26 * 3600_000) : new Date(Date.now() - endsHoursAgo * 3600_000);
  const start = new Date(end.getTime() - 3600_000);

  const post = await prisma.post.create({
    data: {
      userId: teacher.id,
      type: "TEACHER_OFFERING",
      title: "Combined Maths revision",
      description: "One hour of A/L Combined Maths",
      subject: "Combined Mathematics",
      fee,
      classTypes: ["INDIVIDUAL", "GROUP"],
      maxStudents: 3,
    },
  });
  const slot = await prisma.timeSlot.create({ data: { postId: post.id, startTime: start, endTime: end } });
  const inquiry = await prisma.inquiry.create({
    data: { postId: post.id, senderId: student.id, receiverId: teacher.id, message: "I'd like to book", status: "ACCEPTED" },
  });
  const booking = await prisma.booking.create({
    data: { inquiryId: inquiry.id, studentId: student.id, teacherId: teacher.id, timeSlotId: slot.id, fee },
  });

  return { teacher, student, post, slot, booking };
}

/**
 * Moves a slot so it ended `endsHoursAgo` hours ago. Classes are paid for while
 * they're upcoming (payment is refused once a class starts), so settlement tests
 * pay first and then move the class into the past.
 */
export async function moveSlotToPast(slotId: string, endsHoursAgo: number) {
  const end = new Date(Date.now() - endsHoursAgo * 3600_000);
  return prisma.timeSlot.update({ where: { id: slotId }, data: { startTime: new Date(end.getTime() - 3600_000), endTime: end } });
}

/** Calls the running app's API. */
export async function api(path: string, init: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...init.headers,
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON (e.g. an HTML page)
  }
  return { status: res.status, json, text };
}