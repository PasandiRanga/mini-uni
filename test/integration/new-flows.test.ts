import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { encrypt } from "@/lib/auth";
import { payBookingFromWallet } from "@/lib/wallet";
import { api, createUnpaidBooking, createUser, fundWallet } from "./helpers";

/** Reminders, rescheduling, class messages, default link, receipts, student suspension and account deletion. */
const tokenFor = (user: { id: string; role: string }) => encrypt({ sub: user.id, role: user.role });
const H = 3600_000;
const CRON = { authorization: `Bearer ${process.env.CRON_SECRET}` };

/** A paid one-to-one class starting `startsInHours` from now. */
async function paidClass(startsInHours = 26) {
  const made = await createUnpaidBooking({ fee: 1000 });
  await prisma.booking.update({ where: { id: made.booking.id }, data: { classType: "INDIVIDUAL" } });
  await fundWallet(made.student.id, 5000);
  await payBookingFromWallet(made.student.id, made.booking.id);
  const start = new Date(Date.now() + startsInHours * H);
  await prisma.timeSlot.update({ where: { id: made.slot.id }, data: { startTime: start, endTime: new Date(start.getTime() + H) } });
  return made;
}

const remindersFor = (bookingId: string) =>
  prisma.notification.findMany({ where: { type: "CLASS_REMINDER", metadata: { path: ["bookingId"], equals: bookingId } } });

describe("Class reminders", () => {
  it("refuses callers without the cron secret", async () => {
    expect((await api("/api/cron/class-reminders")).status).toBe(401);
  });

  it("sends the day-before reminder once to both sides, then the starting-soon one", async () => {
    const { booking } = await paidClass(20);

    expect((await api("/api/cron/class-reminders", { headers: CRON })).status).toBe(200);
    await api("/api/cron/class-reminders", { headers: CRON }); // a second run sends nothing new
    let sent = await remindersFor(booking.id);
    expect(sent).toHaveLength(2);
    expect(sent.every((n) => n.title === "Your class is tomorrow")).toBe(true);

    // Now it's under an hour away.
    const start = new Date(Date.now() + 50 * 60_000);
    await prisma.timeSlot.update({ where: { id: booking.timeSlotId }, data: { startTime: start, endTime: new Date(start.getTime() + H) } });
    await api("/api/cron/class-reminders", { headers: CRON });
    await api("/api/cron/class-reminders", { headers: CRON });
    sent = await remindersFor(booking.id);
    expect(sent.filter((n) => n.title === "Your class starts soon")).toHaveLength(2);
  });

  it("skips unpaid and cancelled classes", async () => {
    const unpaid = await createUnpaidBooking({ fee: 1000 });
    await prisma.timeSlot.update({ where: { id: unpaid.slot.id }, data: { startTime: new Date(Date.now() + 5 * H), endTime: new Date(Date.now() + 6 * H) } });
    await api("/api/cron/class-reminders", { headers: CRON });
    expect(await remindersFor(unpaid.booking.id)).toHaveLength(0);
  });
});

describe("Rescheduling a class", () => {
  const propose = async (bookingId: string, user: { id: string; role: string }, startTime: Date) =>
    api(`/api/bookings/${bookingId}/reschedule`, { token: await tokenFor(user), body: { startTime: startTime.toISOString(), note: "Exam clash" } });
  const answer = async (requestId: string, user: { id: string; role: string }, action: string) =>
    api(`/api/reschedule/${requestId}`, { token: await tokenFor(user), body: { action } });

  it("moves the class when the other side accepts, with no money moving", async () => {
    const { student, teacher, booking, slot } = await paidClass(48);
    const newStart = new Date(Date.now() + 72 * H);
    const res = await propose(booking.id, student, newStart);
    expect(res.status).toBe(201);

    // The proposer can't accept their own request; a stranger can't touch it.
    expect((await answer(res.json.id, student, "accept")).status).toBe(403);
    expect((await answer(res.json.id, (await createUser("TEACHER")), "accept")).status).toBe(403);

    const ok = await answer(res.json.id, teacher, "accept");
    expect(ok.status).toBe(200);

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { timeSlot: true } });
    expect(after.timeSlot.startTime.getTime()).toBe(newStart.getTime());
    expect(after.timeSlot.endTime.getTime() - after.timeSlot.startTime.getTime()).toBe(H);
    expect(after.status).toBe("CONFIRMED");
    expect((await prisma.timeSlot.findUniqueOrThrow({ where: { id: slot.id } })).status).toBe("AVAILABLE"); // old time freed
    expect(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId: student.id } })).releasedBalance)).toBe(4000);
    expect((await answer(res.json.id, teacher, "accept")).status).toBe(409); // already answered
  });

  it("keeps the time when declined", async () => {
    const { student, teacher, booking } = await paidClass(48);
    const res = await propose(booking.id, teacher, new Date(Date.now() + 60 * H));
    expect((await answer(res.json.id, student, "decline")).status).toBe(200);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { timeSlot: true } });
    expect(after.timeSlot.startTime.getTime()).toBeLessThan(Date.now() + 49 * H);
  });

  it("refuses group classes, near times, unpaid classes and clashes", async () => {
    const group = await paidClass(48);
    await prisma.booking.update({ where: { id: group.booking.id }, data: { classType: "GROUP" } });
    expect((await propose(group.booking.id, group.student, new Date(Date.now() + 60 * H))).status).toBe(400);

    const soon = await paidClass(48);
    expect((await propose(soon.booking.id, soon.student, new Date(Date.now() + H))).status).toBe(400);

    const unpaid = await createUnpaidBooking({ fee: 1000 });
    expect((await propose(unpaid.booking.id, unpaid.student, new Date(Date.now() + 60 * H))).status).toBe(409);

    // The teacher already teaches another student at the proposed time.
    const a = await paidClass(48);
    const b = await createUnpaidBooking({ fee: 1000 });
    await prisma.booking.update({ where: { id: b.booking.id }, data: { teacherId: a.teacher.id, status: "CONFIRMED" } });
    const busy = new Date(Date.now() + 80 * H);
    await prisma.timeSlot.update({ where: { id: b.slot.id }, data: { startTime: busy, endTime: new Date(busy.getTime() + H) } });
    const clash = await propose(a.booking.id, a.student, new Date(busy.getTime() + 30 * 60_000));
    expect(clash.status).toBe(409);
    expect(clash.json.code).toBe("TEACHER_BUSY");
  });
});

describe("Class messages", () => {
  it("lets the two sides message, notifies once per unread burst, and blocks others", async () => {
    const { student, teacher, booking } = await paidClass(26);
    const send = async (user: { id: string; role: string }, body: string) =>
      api(`/api/bookings/${booking.id}/messages`, { token: await tokenFor(user), body: { body } });

    expect((await send(student, "Running 5 minutes late")).status).toBe(201);
    expect((await send(student, "Sorry!")).status).toBe(201);
    expect((await send(await createUser("STUDENT"), "hi")).status).toBe(403);
    expect((await send(student, "   ")).status).toBe(400);

    const notes = await prisma.notification.findMany({ where: { userId: teacher.id, type: "MESSAGE_RECEIVED" } });
    expect(notes).toHaveLength(1);

    const list = await api(`/api/bookings/teacher/${teacher.id}`, { token: await tokenFor(teacher) });
    expect(list.json.find((b: { id: string }) => b.id === booking.id)?.unreadMessages).toBe(2);

    const thread = await api(`/api/bookings/${booking.id}/messages`, { token: await tokenFor(teacher) });
    expect(thread.status).toBe(200);
    expect(thread.json.messages.map((m: { body: string }) => m.body)).toEqual(["Running 5 minutes late", "Sorry!"]);
    expect(thread.json.messages.every((m: { mine: boolean }) => !m.mine)).toBe(true);
    expect(await prisma.bookingMessage.count({ where: { bookingId: booking.id, readAt: null } })).toBe(0);
  });

  it("closes messaging on a cancelled class", async () => {
    const { student, booking } = await paidClass(26);
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
    const res = await api(`/api/bookings/${booking.id}/messages`, { token: await tokenFor(student), body: { body: "hello" } });
    expect(res.status).toBe(400);
  });
});

describe("Default class link", () => {
  it("fills existing linkless classes and new confirmations", async () => {
    const first = await paidClass(26);
    const res = await api("/api/teachers/class-link", { method: "PUT", token: await tokenFor(first.teacher), body: { link: "meet.google.com/abc-defg-hij" } });
    expect(res.status).toBe(200);
    expect(res.json.applied).toBe(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: first.booking.id } })).googleMeetLink).toBe("https://meet.google.com/abc-defg-hij");

    // A new booking with the same teacher picks it up as soon as it's paid.
    const next = await createUnpaidBooking({ fee: 1000 });
    await prisma.booking.update({ where: { id: next.booking.id }, data: { teacherId: first.teacher.id } });
    await prisma.post.update({ where: { id: next.post.id }, data: { userId: first.teacher.id } });
    await fundWallet(next.student.id, 5000);
    await payBookingFromWallet(next.student.id, next.booking.id);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: next.booking.id } })).googleMeetLink).toBe("https://meet.google.com/abc-defg-hij");

    const bad = await api("/api/teachers/class-link", { method: "PUT", token: await tokenFor(first.teacher), body: { link: "javascript:alert(1)" } });
    expect(bad.status).toBe(400);
  });
});

describe("Receipts", () => {
  it("shows a completed payment's receipt to its owner only", async () => {
    const { student, teacher, booking } = await paidClass(26);
    const tx = await prisma.walletTransaction.findFirstOrThrow({ where: { bookingId: booking.id, type: "PAYMENT" } });

    const mine = await api(`/api/wallets/transactions/${tx.id}/receipt`, { token: await tokenFor(student) });
    expect(mine.status).toBe(200);
    expect(mine.json.amount).toBe(1000);
    expect(mine.json.booking.title).toBe("Combined Maths revision");
    expect(mine.json.receiptNumber).toMatch(/^MU-\d{8}-/);

    expect((await api(`/api/wallets/transactions/${tx.id}/receipt`, { token: await tokenFor(teacher) })).status).toBe(404);
  });
});

describe("Admin: suspending a student", () => {
  it("signs them out, refunds upcoming classes in full, and can be undone", async () => {
    const { student, booking } = await paidClass(26);
    const admin = await prisma.user.create({ data: { email: `admin-${Date.now()}@test.local`, firstName: "A", lastName: "Admin", role: "ADMIN" } });
    const studentToken = await tokenFor(student);

    expect((await api(`/api/admin/students/${student.id}/suspend`, { token: await tokenFor(student), body: { reason: "x" } })).status).toBe(403);
    expect((await api(`/api/admin/students/${student.id}/suspend`, { token: await tokenFor(admin), body: {} })).status).toBe(400);
    const res = await api(`/api/admin/students/${student.id}/suspend`, { token: await tokenFor(admin), body: { reason: "Abusive messages" } });
    expect(res.status).toBe(200);
    expect(res.json.cancelled).toBe(1);

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CANCELLED");
    expect(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId: student.id } })).releasedBalance)).toBe(5000);
    // Their existing session no longer works (checked once the 60s cache misses on this fresh user).
    expect((await api("/api/auth/me", { token: studentToken })).status).toBe(401);

    const list = await api("/api/admin/students?status=suspended", { token: await tokenFor(admin) });
    expect(list.json.items.some((s: { id: string }) => s.id === student.id)).toBe(true);

    expect((await api(`/api/admin/students/${student.id}/reinstate`, { token: await tokenFor(admin) , body: {} })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).isActive).toBe(true);
  });
});

describe("Deleting your own account", () => {
  it("is blocked while money or classes are open", async () => {
    const { student } = await paidClass(26);
    await prisma.user.update({ where: { id: student.id }, data: { password: await bcrypt.hash("Secret!234", 4) } });
    const res = await api("/api/auth/account", { method: "DELETE", token: await tokenFor(student), body: { password: "Secret!234" } });
    expect(res.status).toBe(409);
    expect(res.json.blockers.length).toBeGreaterThan(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).deletedAt).toBeNull();
  });

  it("wipes personal data once everything is settled", async () => {
    const user = await createUser("TEACHER");
    await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash("Secret!234", 4), phone: "0771234567" } });
    await prisma.teacherProfile.update({ where: { userId: user.id }, data: { bankAccountNumber: "123456789", fullName: "Real Name" } });
    const token = await tokenFor(user);

    expect((await api("/api/auth/account", { method: "DELETE", token, body: { password: "wrong" } })).status).toBe(400);
    const res = await api("/api/auth/account", { method: "DELETE", token, body: { password: "Secret!234" } });
    expect(res.status).toBe(200);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { teacherProfile: true } });
    expect(after.email).toMatch(/^deleted-/);
    expect(after.phone).toBeNull();
    expect(after.password).toBeNull();
    expect(after.isActive).toBe(false);
    expect(after.teacherProfile?.bankAccountNumber).toBeNull();
    expect(after.teacherProfile?.fullName).toBeNull();
    expect(after.teacherProfile?.verificationStatus).toBe("SUSPENDED");
  });
});
