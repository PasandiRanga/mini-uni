import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireSelfOrAdmin } from "@/lib/adminAuth";
import { inAfterClassWindow, settleFinishedBookings } from "@/lib/bookings";
import { backfillMeetLinks } from "@/lib/wallet";

export async function GET(request: Request, props: { params: Promise<{ teacherId: string }> }) {
    const params = await props.params;
    const auth = await requireSelfOrAdmin(request, params.teacherId);
    if (auth.error) return auth.error;

    try {
        const { teacherId } = params;
        // Finished classes become COMPLETED (and pay out once the report window closes) before they're listed.
        await settleFinishedBookings({ teacherId });
        // Fill Meet links for classes booked before this teacher connected Google.
        await backfillMeetLinks({ teacherId });

        const bookings = await prisma.booking.findMany({
            where: { teacherId },
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
                timeSlot: { select: { startTime: true, endTime: true } },
                payment: { select: { status: true } },
                inquiry: { include: { post: { select: { title: true, subject: true } } } },
                dispute: { select: { reason: true, details: true, evidenceUrls: true, status: true, teacherResponse: true, teacherResponseEvidence: true, resolutionNote: true, createdAt: true } },
                // Only to tell whether the teacher has been paid yet.
                walletTransactions: { where: { type: "RELEASE" }, select: { id: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 50,
        });

        return NextResponse.json(
            bookings.map(({ walletTransactions, ...b }) => {
                // Window is open: paid class ended, not reported, settled or paid out, and still in time.
                const open = inAfterClassWindow(b, walletTransactions.length > 0);
                return {
                    ...b,
                    canConfirm: open && !b.teacherConfirmed,
                    // The teacher can report the student didn't show, unless they've confirmed it happened.
                    canMarkAbsent: open && !b.teacherConfirmed && !b.teacherMarkedAbsent,
                };
            })
        );
    } catch (error) {
        console.error("Error fetching teacher bookings:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
