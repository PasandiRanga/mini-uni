import { describe, expect, it } from "vitest";
import prisma from "@/lib/prisma";
import { payBookingFromWallet, settleNoShowBooking, settleDueBookings, type NoShowOutcome } from "@/lib/wallet";
import { claimSeat, SeatError } from "@/lib/seats";
import { DISPUTE_WINDOW_HOURS } from "@/lib/disputeReasons";
import { createUnpaidBooking, createUser, fundWallet, moveSlotToPast, walletOf } from "./helpers";

/**
 * The money rules, run against a real Postgres. Fee 1000, platform cut 10% (= 100).
 */
describe("Paying for a class from the wallet", () => {
  it("moves the fee from the student's wallet into the teacher's escrow", async () => {
    const { student, teacher, booking } = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(student.id, 5000);

    await payBookingFromWallet(student.id, booking.id);

    expect(await walletOf(student.id)).toMatchObject({ released: 4000, totalSpent: 1000 });
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 1000, released: 0 });

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
    expect(after.status).toBe("CONFIRMED");
    expect(after.payment?.status).toBe("COMPLETED");
  });

  it("refuses when the student can't afford it, and changes nothing", async () => {
    const { student, teacher, booking } = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(student.id, 999.99);

    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("INSUFFICIENT_FUNDS");

    expect((await walletOf(student.id)).released).toBe(999.99);
    expect((await walletOf(teacher.id)).pending).toBe(0);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_PAYMENT");
  });

  it("never charges twice for the same booking", async () => {
    const { student, booking } = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(student.id, 5000);

    await payBookingFromWallet(student.id, booking.id);
    await expect(payBookingFromWallet(student.id, booking.id)).rejects.toThrow("ALREADY_PAID");
    expect((await walletOf(student.id)).released).toBe(4000);
  });

  it("won't let another student pay for someone else's booking", async () => {
    const { booking } = await createUnpaidBooking();
    const stranger = await createUser("STUDENT");
    await fundWallet(stranger.id, 5000);
    await expect(payBookingFromWallet(stranger.id, booking.id)).rejects.toThrow("FORBIDDEN");
  });
});

describe("No-show settlement", () => {
  // [outcome, student's wallet after, teacher's released balance after]
  const cases: [NoShowOutcome, number, number][] = [
    ["STUDENT_NO_SHOW", 4900, 0], // refunded 1000 minus a 100 absence fee; teacher unpaid
    ["TEACHER_NO_SHOW", 5000, -100], // full refund; teacher charged a 100 penalty
    ["BOTH_NO_SHOW", 4900, -100], // both lose 10%
  ];

  it.each(cases)("%s: student ends with %d, teacher with %d", async (outcome, studentAfter, teacherAfter) => {
    const { student, teacher, booking } = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(student.id, 5000);
    await payBookingFromWallet(student.id, booking.id);

    const result = await settleNoShowBooking(booking.id, outcome);
    expect(result.settled).toBe(true);

    expect((await walletOf(student.id)).released).toBe(studentAfter);
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 0, released: teacherAfter });

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
    expect(after.status).toBe("CANCELLED");
    expect(after.settlementOutcome).toBe(outcome);
    expect(after.payment?.status).toBe("REFUNDED");
  });

  it("settling the same booking twice moves no more money", async () => {
    const { student, booking } = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(student.id, 5000);
    await payBookingFromWallet(student.id, booking.id);

    await settleNoShowBooking(booking.id, "STUDENT_NO_SHOW");
    const again = await settleNoShowBooking(booking.id, "STUDENT_NO_SHOW");

    expect(again.settled).toBe(false);
    expect((await walletOf(student.id)).released).toBe(4900);
  });
});

describe("Settling finished classes when the report window closes", () => {
  async function paidFinishedClass(flags: { studentConfirmed?: boolean; teacherMarkedAbsent?: boolean }) {
    const setup = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(setup.student.id, 5000);
    await payBookingFromWallet(setup.student.id, setup.booking.id);
    await moveSlotToPast(setup.slot.id, DISPUTE_WINDOW_HOURS + 1);
    await prisma.booking.update({ where: { id: setup.booking.id }, data: { status: "COMPLETED", ...flags } });
    return setup;
  }

  it("pays the teacher their 90% once the student confirms the class happened", async () => {
    const { teacher, booking } = await paidFinishedClass({ studentConfirmed: true });

    await settleDueBookings({ teacherId: teacher.id });

    expect(await walletOf(teacher.id)).toMatchObject({ pending: 0, released: 900, totalEarnings: 900 });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).settlementOutcome).toBe("COMPLETED");
  });

  it("treats silence from both sides as the class having happened", async () => {
    const { student, teacher, booking } = await paidFinishedClass({});

    await settleDueBookings({ teacherId: teacher.id });

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).settlementOutcome).toBe("COMPLETED");
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 0, released: 900 });
    expect((await walletOf(student.id)).released).toBe(4000); // no refund
  });

  it("still settles an uncontested teacher no-show report as a student no-show", async () => {
    const { teacher, booking } = await paidFinishedClass({ teacherMarkedAbsent: true });

    await settleDueBookings({ teacherId: teacher.id });

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).settlementOutcome).toBe("STUDENT_NO_SHOW");
    expect((await walletOf(teacher.id)).released).toBe(0);
  });

  it("sends a teacher-says-absent / student-says-it-happened conflict to an admin", async () => {
    const { teacher, booking } = await paidFinishedClass({ studentConfirmed: true, teacherMarkedAbsent: true });

    await settleDueBookings({ teacherId: teacher.id });

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { dispute: true } });
    expect(after.status).toBe("DISPUTED");
    expect(after.dispute?.reason).toBe("STUDENT_NO_SHOW");
    expect((await walletOf(teacher.id)).pending).toBe(1000); // money stays held
  });

  it("leaves classes alone while the report window is still open", async () => {
    const setup = await createUnpaidBooking({ fee: 1000 });
    await fundWallet(setup.student.id, 5000);
    await payBookingFromWallet(setup.student.id, setup.booking.id);
    await moveSlotToPast(setup.slot.id, 1);
    await prisma.booking.update({ where: { id: setup.booking.id }, data: { status: "COMPLETED", studentConfirmed: true } });

    await settleDueBookings({ teacherId: setup.teacher.id });

    expect(await walletOf(setup.teacher.id)).toMatchObject({ pending: 1000, released: 0 });
  });

  it("gives a class marked complete late its full window before settling it", async () => {
    // Ended long ago, but only just completed (e.g. by the daily run), so both
    // sides have only now been asked whether it happened.
    const { teacher, booking } = await paidFinishedClass({});
    await prisma.booking.update({ where: { id: booking.id }, data: { completedAt: new Date() } });

    await settleDueBookings({ teacherId: teacher.id });

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).settlementOutcome).toBeNull();
    expect(await walletOf(teacher.id)).toMatchObject({ pending: 1000, released: 0 });
  });
});

describe("Booking seats (row locking in Postgres)", () => {
  it("lets only one of two students racing for the same one-to-one slot get it", async () => {
    const { slot, post } = await createUnpaidBooking();
    await prisma.booking.deleteMany({ where: { timeSlotId: slot.id } }); // start with an empty slot
    const [a, b] = [await createUser("STUDENT"), await createUser("STUDENT")];

    const results = await Promise.allSettled(
      [a, b].map((s) =>
        prisma.$transaction(async (tx) => {
          await claimSeat(tx, { slotId: slot.id, studentId: s.id, classType: "INDIVIDUAL", post });
          // Book inside the same transaction, as the real booking route does.
          const inquiry = await tx.inquiry.create({ data: { postId: post.id, senderId: s.id, receiverId: post.userId, message: "race" } });
          await tx.booking.create({ data: { inquiryId: inquiry.id, studentId: s.id, teacherId: post.userId, timeSlotId: slot.id, fee: 1000 } });
        }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failure.reason).toBeInstanceOf(SeatError);
    expect(failure.reason.message).toBe("SLOT_TAKEN");
    expect(await prisma.booking.count({ where: { timeSlotId: slot.id } })).toBe(1);
  });

  it("fills a group slot up to its cap, then refuses", async () => {
    const { slot, post } = await createUnpaidBooking();
    await prisma.booking.deleteMany({ where: { timeSlotId: slot.id } });

    for (let i = 0; i < 3; i++) {
      const s = await createUser("STUDENT");
      await prisma.$transaction(async (tx) => {
        await claimSeat(tx, { slotId: slot.id, studentId: s.id, classType: "GROUP", post });
        const inquiry = await tx.inquiry.create({ data: { postId: post.id, senderId: s.id, receiverId: post.userId, message: "group" } });
        await tx.booking.create({ data: { inquiryId: inquiry.id, studentId: s.id, teacherId: post.userId, timeSlotId: slot.id, classType: "GROUP", fee: 800 } });
      });
    }
    expect((await prisma.timeSlot.findUniqueOrThrow({ where: { id: slot.id } })).status).toBe("BOOKED");

    const fourth = await createUser("STUDENT");
    await expect(
      prisma.$transaction((tx) => claimSeat(tx, { slotId: slot.id, studentId: fourth.id, classType: "GROUP", post })),
    ).rejects.toThrow("SLOT_FULL");
  });
});