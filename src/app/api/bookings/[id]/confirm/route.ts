import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { releaseBookingEscrow } from "@/lib/wallet";
import { createNotification } from "@/lib/notifications";
import { withinDisputeWindow } from "@/lib/disputeReasons";
import { CONFIRMABLE_STATUSES } from "@/lib/bookings";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const bookingId = params.id;
        const userId = session.sub;

        const booking = await prisma.booking.findUnique({
            where: { id: bookingId },
            include: { payment: { select: { status: true } }, timeSlot: { select: { startTime: true, endTime: true } } },
        });

        if (!booking) {
            return NextResponse.json({ error: "Booking not found" }, { status: 404 });
        }
        if (booking.studentId !== userId && booking.teacherId !== userId) {
            return NextResponse.json({ error: "Not authorized to confirm this booking" }, { status: 403 });
        }

        // A reported class is settled by an admin, not by confirming it, and only
        // a paid class can be confirmed (an unpaid request never became a class).
        if (!CONFIRMABLE_STATUSES.includes(booking.status) || booking.payment?.status !== "COMPLETED") {
            return NextResponse.json({ error: "This class can't be confirmed" }, { status: 400 });
        }
        if (booking.settlementOutcome) {
            return NextResponse.json({ error: "This class has already been settled" }, { status: 400 });
        }
        // Confirming says the class happened, and both confirming pays the teacher
        // straight away, so it only opens once the class has started and closes
        // with the report window.
        if (Date.now() < booking.timeSlot.startTime.getTime()) {
            return NextResponse.json({ error: "You can confirm the class once it has started" }, { status: 400 });
        }
        if (!withinDisputeWindow(booking.timeSlot.startTime, booking.timeSlot.endTime, Date.now(), booking.completedAt)) {
            return NextResponse.json({ error: "The window to confirm this class has closed" }, { status: 400 });
        }

        const updateData: any = {};
        if (booking.studentId === userId) updateData.studentConfirmed = true;
        if (booking.teacherId === userId) {
            updateData.teacherConfirmed = true;
            // Confirming overrides an earlier "student didn't show" from the teacher.
            updateData.teacherMarkedAbsent = false;
        }

        const updated = await prisma.booking.update({
            where: { id: bookingId },
            data: updateData,
        });

        if (updated.studentConfirmed && updated.teacherConfirmed) {
            // Both sides agree the class happened. Mark it complete if a finished
            // class hasn't already been auto-completed, then clear the escrow now
            // rather than waiting out the report window. releaseBookingEscrow is
            // idempotent, so confirming an already-paid class does nothing.
            await prisma.booking.update({
                where: { id: bookingId },
                data: {
                    ...(updated.status !== "COMPLETED" ? { status: "COMPLETED", completedAt: new Date() } : {}),
                    settlementOutcome: "COMPLETED",
                },
            });

            const release = await releaseBookingEscrow(bookingId);

            // Notify both sides only on the run that actually releases the money,
            // so the message is sent once.
            if (release.released) {
                for (const uid of [booking.studentId, booking.teacherId]) {
                    await createNotification({
                        userId: uid,
                        type: "CLASS_COMPLETION",
                        title: "Class confirmed",
                        message: "You both confirmed the class happened, so the teacher's earnings have been released from escrow.",
                        metadata: { bookingId },
                    });
                }
            }

            return NextResponse.json({ ...updated, status: "COMPLETED" });
        }

        return NextResponse.json(updated);
    } catch (error: any) {
        console.error("Error confirming booking:", error);
        return NextResponse.json({ error: error.message || "Failed to confirm booking" }, { status: 400 });
    }
}
