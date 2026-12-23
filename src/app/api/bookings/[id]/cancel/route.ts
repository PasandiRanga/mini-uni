export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import { reportError } from "@/lib/errorAlerts";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { createNotification } from "@/lib/notifications";
import { cancelBooking } from "@/lib/bookings";

/**
 * Cancels a booking. Either side can cancel a class that hasn't happened yet;
 * anything already paid goes back to the student's wallet and comes off the
 * teacher's held balance.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const bookingId = params.id;
        const userId = session.sub;

        const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
        if (!booking) {
            return NextResponse.json({ error: "Booking not found" }, { status: 404 });
        }
        if (booking.studentId !== userId && booking.teacherId !== userId) {
            return NextResponse.json({ error: "Not authorized to cancel this booking" }, { status: 403 });
        }
        if (booking.status === "CANCELLED") {
            return NextResponse.json({ error: "This class is already cancelled" }, { status: 400 });
        }
        if (booking.status === "COMPLETED") {
            return NextResponse.json({ error: "A completed class can't be cancelled" }, { status: 400 });
        }

        const body = await request.json().catch(() => ({}));
        const reason: string | undefined = body?.reason?.toString().trim() || undefined;

        // A cancellation always needs a reason — the other party is told why.
        if (!reason) {
            return NextResponse.json(
                { error: "Please give a reason for cancelling.", code: "REASON_REQUIRED" },
                { status: 400 }
            );
        }

        const { booking: cancelled, refunded, cancellationFee } = await cancelBooking(bookingId, reason, userId);

        // Notify whoever didn't press cancel.
        const otherPartyId = userId === booking.studentId ? booking.teacherId : booking.studentId;
        await createNotification({
            userId: otherPartyId,
            type: "BOOKING_CANCELLED",
            title: "Class cancelled",
            message: reason
                ? `A booked class was cancelled: ${reason}`
                : "A booked class was cancelled.",
            metadata: { bookingId, refunded, cancellationFee },
        });

        return NextResponse.json({ ...cancelled, refunded, cancellationFee });
    } catch (error: any) {
        if (error?.message === "TOO_LATE_TO_CANCEL") {
            return NextResponse.json(
                { error: "Cancellation closes 1 hour before the class starts", code: "TOO_LATE_TO_CANCEL" },
                { status: 400 }
            );
        }
        if (error?.message === "CLASS_STARTED") {
            return NextResponse.json(
                { error: "This class has already started, so it can't be cancelled", code: "CLASS_STARTED" },
                { status: 400 }
            );
        }
        if (error?.message === "BOOKING_CHANGED") {
            return NextResponse.json(
                { error: "This class changed a moment ago (it may have just been paid for or cancelled). Refresh and try again.", code: "BOOKING_CHANGED" },
                { status: 409 }
            );
        }
        if (error?.message === "ESCROW_RELEASED") {
            return NextResponse.json(
                { error: "This class is already settled and can no longer be cancelled" },
                { status: 400 }
            );
        }
        await reportError("Cancelling a class", error);
        return NextResponse.json({ error: error.message || "Failed to cancel booking" }, { status: 400 });
    }
}
