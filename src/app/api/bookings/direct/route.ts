export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { reportError } from "@/lib/errorAlerts";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { SeatError, bookableClassTypes, claimSeat, feeFor, seatErrorMessage } from "@/lib/seats";
import { createNotification } from "@/lib/notifications";
import type { ClassType } from "@prisma/client";

/**
 * A student's request to join (group) or book (individual) a teacher's class
 * offering, with no prior inquiry or payment. Creates a synthetic inquiry
 * (Booking.inquiryId is required), a PENDING_CONFIRMATION booking, and claims a
 * seat on the chosen slot so it can't be double-booked while the teacher
 * decides. The teacher then accepts (→ PENDING_PAYMENT, the student pays) or
 * declines (→ cancelled, seat freed). No money moves until the teacher accepts
 * and the student pays via POST /api/payments/wallet.
 *
 * `classType` picks Individual or Group when the post offers both; it defaults
 * to the only type on offer. An individual booking takes the whole slot, while
 * group bookings share it up to the post's max students (see lib/seats).
 */
export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session || !session.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { postId, timeSlotId, classType: requestedType } = await request.json();
    if (!postId || !timeSlotId) {
      return NextResponse.json({ error: "postId and timeSlotId are required" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      select: { id: true, emailVerified: true, currency: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    // Gate: verified email required before booking/paying.
    if (!user.emailVerified) {
      return NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { timeSlots: true, user: { select: { currency: true, teacherProfile: { select: { verificationStatus: true } } } } },
    });
    if (
      !post ||
      post.type !== "TEACHER_OFFERING" ||
      !post.isActive ||
      post.user.teacherProfile?.verificationStatus !== "APPROVED"
    ) {
      return NextResponse.json({ error: "This class is not available for booking" }, { status: 400 });
    }
    if (post.userId === user.id) {
      return NextResponse.json({ error: "You can't book your own class" }, { status: 400 });
    }
    // Fees aren't converted between currencies, so a class can only be booked
    // from an account in the same currency (the wallet pays the fee as-is).
    const classCurrency = post.currency || "LKR";
    // The teacher is paid the fee as-is too, so their account must match as well.
    if (classCurrency !== (post.user.currency || "LKR")) {
      return NextResponse.json({ error: "This class is not available for booking" }, { status: 400 });
    }
    if (classCurrency !== (user.currency || "LKR")) {
      return NextResponse.json(
        { error: `This class is priced in ${classCurrency}, but your account uses ${user.currency || "LKR"}.`, code: "CURRENCY_MISMATCH" },
        { status: 400 }
      );
    }

    // One live request/booking per post: a student who's already requested or
    // booked this class can't send another until that one is cancelled or done.
    const existing = await prisma.booking.findFirst({
      where: {
        studentId: user.id,
        status: { notIn: ["CANCELLED", "COMPLETED", "DISPUTED"] },
        inquiry: { postId: post.id },
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "You've already requested this class.", code: "ALREADY_BOOKED" },
        { status: 409 }
      );
    }

    const slot = post.timeSlots.find((s) => s.id === timeSlotId);
    if (!slot) {
      return NextResponse.json({ error: "That time slot doesn't belong to this class" }, { status: 400 });
    }
    if (slot.status !== "AVAILABLE") {
      return NextResponse.json({ error: "That time slot is no longer available" }, { status: 409 });
    }

    const offered = bookableClassTypes(post);
    const classType: ClassType = requestedType ?? offered[0];
    if (!offered.includes(classType)) {
      return NextResponse.json({ error: "This class isn't offered as that type" }, { status: 400 });
    }
    if (new Date(slot.startTime).getTime() <= Date.now()) {
      return NextResponse.json({ error: "That time slot has already started" }, { status: 400 });
    }
    // Older posts were saved without a price check; never book one priced at zero or less.
    const fee = feeFor(post, classType);
    if (!fee.isFinite() || fee.lte(0)) {
      return NextResponse.json({ error: "This class has no valid price yet, so it can't be booked" }, { status: 400 });
    }

    const booking = await prisma.$transaction(async (tx) => {
      // Locks the slot, so a concurrent booking can't take the same seat.
      await claimSeat(tx, { slotId: slot.id, studentId: user.id, classType, post });

      // PENDING: the teacher accepts or rejects it from their Inquiries inbox
      // (or My Classes). The status tracks the booking from here on.
      const inquiry = await tx.inquiry.create({
        data: {
          postId: post.id,
          senderId: user.id,
          receiverId: post.userId,
          message: "Requested from the class post.",
          status: "PENDING",
          timeSlots: { connect: { id: slot.id } },
        },
      });

      // PENDING_CONFIRMATION with no payment: a request waiting on the teacher.
      return tx.booking.create({
        data: {
          inquiryId: inquiry.id,
          studentId: user.id,
          teacherId: post.userId,
          timeSlotId: slot.id,
          status: "PENDING_CONFIRMATION",
          classType,
          fee,
        },
      });
    });

    // Tell the teacher a student wants in, so they can accept or reject it.
    const classTitle = post.title || post.subject || "your class";
    await createNotification({
      userId: post.userId,
      type: "INQUIRY_RECEIVED",
      title: "New class request",
      message: `A student wants to ${classType === "GROUP" ? "join" : "book"} "${classTitle}". Accept it to ask them to pay, or decline. Find it in Inquiries or My Classes.`,
      metadata: { bookingId: booking.id },
    });

    return NextResponse.json({ bookingId: booking.id, fee: booking.fee, classType }, { status: 201 });
  } catch (error: any) {
    if (error instanceof SeatError) {
      return NextResponse.json({ error: seatErrorMessage(error.message) }, { status: 409 });
    }
    await reportError("Booking a class", error);
    return NextResponse.json({ error: error.message || "Failed to book" }, { status: 400 });
  }
}
