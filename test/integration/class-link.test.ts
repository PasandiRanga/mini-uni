import { describe, expect, it } from "vitest";
import prisma from "@/lib/prisma";
import { encrypt } from "@/lib/auth";
import { payBookingFromWallet } from "@/lib/wallet";
import { api, createUnpaidBooking, fundWallet } from "./helpers";

/** Teachers without Google Calendar add their own meeting link to a paid class. */
const tokenFor = (user: { id: string; role: string }) => encrypt({ sub: user.id, role: user.role });

async function paidBooking() {
  const made = await createUnpaidBooking({ fee: 1000 });
  await fundWallet(made.student.id, 5000);
  await payBookingFromWallet(made.student.id, made.booking.id);
  return made;
}

const setLink = async (bookingId: string, user: { id: string; role: string }, link: unknown) =>
  api(`/api/bookings/${bookingId}/link`, { method: "PUT", token: await tokenFor(user), body: { link } });

describe("Adding a class link", () => {
  it("asks the teacher for a link when a class is confirmed without one", async () => {
    const { teacher, booking } = await paidBooking();
    const prompt = await prisma.notification.findFirst({ where: { userId: teacher.id, title: "Add a class link" } });
    expect(prompt).not.toBeNull();
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).googleMeetLink).toBeNull();
  });

  it("lets the teacher save a link, and tells the student", async () => {
    const { student, teacher, booking } = await paidBooking();
    const res = await setLink(booking.id, teacher, "zoom.us/j/123456789");
    expect(res.status).toBe(200);

    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.googleMeetLink).toBe("https://zoom.us/j/123456789");
    const note = await prisma.notification.findFirst({ where: { userId: student.id, type: "MEETING_LINK_CREATED" } });
    expect(note?.title).toBe("Class link ready");

    // The student's class list carries it, so their Join button appears.
    const list = await api(`/api/bookings/student/${student.id}/upcoming`, { token: await tokenFor(student) });
    expect(list.status).toBe(200);
    const body = list.json;
    const rows = Array.isArray(body) ? body : body.bookings ?? body.data ?? [];
    expect(rows.find((b: { id: string }) => b.id === booking.id)?.googleMeetLink).toBe("https://zoom.us/j/123456789");
  });

  it("refuses the student, a stranger, and bad links", async () => {
    const { student, booking } = await paidBooking();
    const other = await createUnpaidBooking({ fee: 1000 });

    expect((await setLink(booking.id, student, "https://zoom.us/j/1")).status).toBe(403);
    expect((await setLink(booking.id, other.teacher, "https://zoom.us/j/1")).status).toBe(403);
    expect((await setLink(booking.id, (await paidBooking()).teacher, "javascript:alert(1)")).status).toBe(400);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).googleMeetLink).toBeNull();
  });

  it("refuses unpaid, cancelled and ended classes", async () => {
    const unpaid = await createUnpaidBooking({ fee: 1000 });
    expect((await setLink(unpaid.booking.id, unpaid.teacher, "https://zoom.us/j/1")).status).toBe(409);

    const cancelled = await paidBooking();
    await prisma.booking.update({ where: { id: cancelled.booking.id }, data: { status: "CANCELLED" } });
    expect((await setLink(cancelled.booking.id, cancelled.teacher, "https://zoom.us/j/1")).status).toBe(409);

    const ended = await paidBooking();
    await prisma.timeSlot.update({
      where: { id: ended.slot.id },
      data: { startTime: new Date(Date.now() - 2 * 3600_000), endTime: new Date(Date.now() - 3600_000) },
    });
    expect((await setLink(ended.booking.id, ended.teacher, "https://zoom.us/j/1")).status).toBe(400);
  });
});
