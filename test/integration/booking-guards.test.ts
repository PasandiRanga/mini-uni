import { describe, expect, it } from "vitest";
import prisma from "@/lib/prisma";
import { encrypt } from "@/lib/auth";
import { payBookingFromWallet } from "@/lib/wallet";
import { api, createUnpaidBooking, createUser, fundWallet, walletOf } from "./helpers";

/**
 * Guards found missing in QA: each test is a way money or reviews could move
 * before they should. They run against the real app on :3100 where they go
 * through an API route.
 */
const tokenFor = (user: { id: string; role: string }) => encrypt({ sub: user.id, role: user.role });

/** A paid class whose slot starts `startsInHours` from now (negative = already started/ended). */
async function paidBooking(startsInHours: number) {
  // Pay while it's upcoming (payment is refused once a class starts), then move it.
  const made = await createUnpaidBooking({ fee: 1000 });
  await fundWallet(made.student.id, 5000);
  await payBookingFromWallet(made.student.id, made.booking.id);
  const start = new Date(Date.now() + startsInHours * 3600_000);
  await prisma.timeSlot.update({
    where: { id: made.slot.id },
    data: { startTime: start, endTime: new Date(start.getTime() + 3600_000) },
  });
  return made;
}

describe("Paying from the wallet", () => {
  it("refuses a request the teacher hasn't accepted yet", async () => {
    const { student, teacher, booking } = await createUnpaidBooking({ fee: 1000 });
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "PENDING_CONFIRMATION" } });
    await fundWallet(student.id, 5000);

    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("NOT_AWAITING_PAYMENT");

    expect((await walletOf(student.id)).released).toBe(5000);
    expect((await walletOf(teacher.id)).pending).toBe(0);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_CONFIRMATION");
  });

  it("refuses a class priced in another currency", async () => {
    const { student, post, booking } = await createUnpaidBooking({ fee: 20 });
    await prisma.post.update({ where: { id: post.id }, data: { currency: "USD" } });
    await fundWallet(student.id, 5000); // an LKR wallet

    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("CURRENCY_MISMATCH");
    expect((await walletOf(student.id)).released).toBe(5000);
  });
});

describe("Confirming a class happened", () => {
  it("is refused before the class starts, so nobody is paid early", async () => {
    const { student, teacher, booking } = await paidBooking(48);

    for (const user of [student, teacher]) {
      const res = await api(`/api/bookings/${booking.id}/confirm`, { method: "POST", token: await tokenFor(user) });
      expect(res.status).toBe(400);
    }

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.status).toBe("CONFIRMED");
    expect(after.studentConfirmed || after.teacherConfirmed).toBe(false);
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 1000, released: 0 });
  });

  it("is refused for a request that was never paid, so it can't be reviewed", async () => {
    const { student, teacher, slot, booking } = await createUnpaidBooking({ fee: 1000 });
    await prisma.timeSlot.update({
      where: { id: slot.id },
      data: { startTime: new Date(Date.now() - 2 * 3600_000), endTime: new Date(Date.now() - 3600_000) },
    });

    for (const user of [student, teacher]) {
      const res = await api(`/api/bookings/${booking.id}/confirm`, { method: "POST", token: await tokenFor(user) });
      expect(res.status).toBe(400);
    }
    const review = await api(`/api/bookings/${booking.id}/review`, {
      method: "POST",
      token: await tokenFor(student),
      body: { rating: 5, comment: "Great" },
    });
    expect(review.status).toBe(400);
    expect(await prisma.review.count({ where: { bookingId: booking.id } })).toBe(0);
  });

  it("pays the teacher once both sides confirm a class that has ended", async () => {
    const { student, teacher, booking } = await paidBooking(-2);

    for (const user of [student, teacher]) {
      const res = await api(`/api/bookings/${booking.id}/confirm`, { method: "POST", token: await tokenFor(user) });
      expect(res.status).toBe(200);
    }

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("COMPLETED");
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 0, released: 900 });
  });
});

describe("Changing account currency", () => {
  it("is refused while the wallet holds money, so balances aren't relabelled", async () => {
    const { student } = await createUnpaidBooking();
    await fundWallet(student.id, 5000);

    const res = await api("/api/auth/currency", { method: "PUT", token: await tokenFor(student), body: { currency: "USD" } });
    expect(res.status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).currency).toBe("LKR");
  });

  it("is allowed with an empty wallet and nothing open", async () => {
    const student = await createUser("STUDENT");

    const res = await api("/api/auth/currency", { method: "PUT", token: await tokenFor(student), body: { currency: "USD" } });
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).currency).toBe("USD");
  });
});

describe("Changing account currency with open activity", () => {
  it("is refused while a top-up is awaiting approval", async () => {
    const student = await createUser("STUDENT");
    const wallet = await fundWallet(student.id, 0);
    await prisma.walletTransaction.create({
      data: { walletId: wallet.id, type: "TOP_UP", amount: 10000, status: "PENDING", description: "slip", slipUrl: "https://example.test/s.jpg" },
    });
    const res = await api("/api/auth/currency", { method: "PUT", token: await tokenFor(student), body: { currency: "USD" } });
    expect(res.status).toBe(400);
  });

  it("is refused for a teacher with a live class, so earnings aren't relabelled", async () => {
    const { teacher } = await createUnpaidBooking(); // teacher has a live post and an open booking
    const res = await api("/api/auth/currency", { method: "PUT", token: await tokenFor(teacher), body: { currency: "USD" } });
    expect(res.status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: teacher.id } })).currency).toBe("LKR");
  });
});

describe("Prices", () => {
  it("refuses to save a class with a zero or negative fee", async () => {
    const { teacher, post } = await createUnpaidBooking();
    for (const fee of [-5000, 0]) {
      const res = await api(`/api/posts/${post.id}`, {
        method: "PUT",
        token: await tokenFor(teacher),
        body: { title: "x", description: "x", subject: "Maths", fee, classTypes: ["INDIVIDUAL"] },
      });
      expect(res.status).toBe(400);
    }
    expect(Number((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).fee)).toBe(1000);
  });

  it("never pays out a booking with a non-positive fee", async () => {
    const { student, booking } = await createUnpaidBooking({ fee: 1000 });
    await prisma.booking.update({ where: { id: booking.id }, data: { fee: -500 } });
    await fundWallet(student.id, 5000);
    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("INVALID_FEE");
    expect((await walletOf(student.id)).released).toBe(5000);
  });
});

describe("Timing and races", () => {
  it("refuses payment once the class has started", async () => {
    const { student, slot, booking } = await createUnpaidBooking({ fee: 1000 });
    await prisma.timeSlot.update({ where: { id: slot.id }, data: { startTime: new Date(Date.now() - 3600_000) } });
    await fundWallet(student.id, 5000);
    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("CLASS_STARTED");
    expect((await walletOf(student.id)).released).toBe(5000);
  });

  it("refuses to accept a request once the class has started", async () => {
    const { teacher, slot, booking } = await createUnpaidBooking();
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "PENDING_CONFIRMATION" } });
    await prisma.timeSlot.update({ where: { id: slot.id }, data: { startTime: new Date(Date.now() - 600_000) } });
    const res = await api(`/api/bookings/${booking.id}/accept`, { method: "POST", token: await tokenFor(teacher) });
    expect(res.status).toBe(400);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_CONFIRMATION");
  });

  it("never leaves a booking charged-but-cancelled when pay and cancel race", async () => {
    for (let i = 0; i < 6; i++) {
      const { student, teacher, booking } = await createUnpaidBooking({ fee: 1000 });
      await fundWallet(student.id, 5000);
      const [teacherToken, studentToken] = [await tokenFor(teacher), await tokenFor(student)];
      await Promise.all([
        api("/api/payments/wallet", { method: "POST", token: studentToken, body: { bookingId: booking.id } }),
        api(`/api/bookings/${booking.id}/cancel`, { method: "POST", token: teacherToken, body: { reason: "race" } }),
      ]);
      const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
      const w = await walletOf(student.id);
      if (after.status === "CANCELLED") {
        // Either it was never charged, or it was charged and fully refunded.
        expect(w.released).toBe(5000);
      } else {
        expect(after.status).toBe("CONFIRMED");
        expect(after.cancelledAt).toBeNull();
        expect(w.released).toBe(4000);
      }
    }
  });
});

describe("Sign-up", () => {
  it("can't create an admin", async () => {
    const email = `signup-admin-${Date.now()}@test.local`;
    const res = await api("/api/auth/register", {
      method: "POST",
      body: { email, password: "Sup3r-secret-pass", firstName: "A", lastName: "B", role: "ADMIN" },
    });
    expect(res.status).toBe(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("rejects a bad email or a short password", async () => {
    const base = { firstName: "A", lastName: "B", role: "STUDENT" };
    expect((await api("/api/auth/register", { method: "POST", body: { ...base, email: "not-an-email", password: "Sup3r-secret-pass" } })).status).toBe(400);
    expect((await api("/api/auth/register", { method: "POST", body: { ...base, email: `s-${Date.now()}@test.local`, password: "1234567" } })).status).toBe(400);
  });
});

describe("Login", () => {
  it("locks an account after repeated wrong passwords", async () => {
    const email = `lock-${Date.now()}@test.local`;
    await api("/api/auth/register", { method: "POST", body: { email, password: "Sup3r-secret-pass", firstName: "L", lastName: "K", role: "STUDENT" } });
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await api("/api/auth/login", { method: "POST", body: { email, password: `wrong-${i}` } })).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
    // Even the right password waits out the lock.
    expect((await api("/api/auth/login", { method: "POST", body: { email, password: "Sup3r-secret-pass" } })).status).toBe(429);
  });
});
