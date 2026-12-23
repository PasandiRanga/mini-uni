import { NextResponse } from "next/server";
import { expireStaleReschedules } from "@/lib/reschedule";
import prisma from "@/lib/prisma";
import { requireSelfOrAdmin } from "@/lib/adminAuth";
import { inAfterClassWindow, settleFinishedBookings } from "@/lib/bookings";
import { backfillMeetLinks } from "@/lib/wallet";
import { withinDisputeWindow } from "@/lib/disputeReasons";

const REPORTABLE = ["PAYMENT_COMPLETED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"];

export async function GET(request: Request, props: { params: Promise<{ studentId: string }> }) {
    const params = await props.params;
    const auth = await requireSelfOrAdmin(request, params.studentId);
    if (auth.error) return auth.error;

    try {
        const { studentId } = params;
        // Finished classes become COMPLETED before they're listed.
        await settleFinishedBookings({ studentId });
        // Fill Meet links for classes booked before the teacher connected Google.
        await backfillMeetLinks({ studentId });
        // ?scope=all returns finished and cancelled classes too, for history
        // views and stats. The default stays limited to active bookings.
        const all = new URL(request.url).searchParams.get("scope") === "all";

        await expireStaleReschedules();
        const bookings = await prisma.booking.findMany({
            where: {
                studentId,
                ...(all ? {} : { status: { notIn: ["CANCELLED", "COMPLETED"] } }),
            },
            include: {
                teacher: { select: { id: true, firstName: true, lastName: true } },
                timeSlot: { select: { startTime: true, endTime: true } },
                payment: { select: { status: true } },
                inquiry: { include: { post: { select: { title: true, subject: true } } } },
                review: { select: { rating: true, comment: true } },
                dispute: { select: { reason: true, details: true, evidenceUrls: true, status: true, teacherResponse: true, teacherResponseEvidence: true, resolutionNote: true, createdAt: true } },
                // Only to tell whether the teacher has been paid yet.
                walletTransactions: { where: { type: "RELEASE" }, select: { id: true } },
                rescheduleRequests: {
                    where: { status: "PENDING" },
                    select: { id: true, proposedById: true, newStartTime: true, newEndTime: true, note: true, createdAt: true },
                    take: 1,
                },
                _count: { select: { messages: { where: { senderId: { not: studentId }, readAt: null } } } },
            },
            orderBy: { createdAt: "desc" },
            take: all ? 100 : 20,
        });

        return NextResponse.json(
            bookings.map(({ walletTransactions, rescheduleRequests, _count, ...b }) => ({
                ...b,
                unreadMessages: _count.messages,
                pendingReschedule: rescheduleRequests[0] ?? null,
                // Mirrors canReportBooking, so the button only shows when the report will be accepted.
                canReport:
                    !b.dispute &&
                    REPORTABLE.includes(b.status) &&
                    walletTransactions.length === 0 &&
                    withinDisputeWindow(b.timeSlot.startTime, b.timeSlot.endTime, Date.now(), b.completedAt),
                // The student can confirm a class that has ended, isn't disputed or
                // cancelled, hasn't paid out yet, and that they haven't confirmed.
                canConfirm: inAfterClassWindow(b, walletTransactions.length > 0) && !b.studentConfirmed,
            }))
        );
    } catch (error) {
        console.error("Error fetching student bookings:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
