export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { declinePendingBooking } from "@/lib/bookings";

/** The teacher declines a paid, pending booking; the student is refunded in full. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const reason: string | undefined = body?.reason?.toString().trim() || undefined;
        const result = await declinePendingBooking(params.id, session.sub, reason);
        return NextResponse.json(result);
    } catch (error: any) {
        const known: Record<string, { error: string; status: number }> = {
            NOT_FOUND: { error: "Booking not found", status: 404 },
            FORBIDDEN: { error: "This booking isn't yours to decline", status: 403 },
            NOT_PENDING: { error: "This booking isn't waiting for your confirmation", status: 400 },
        };
        const mapped = known[error?.message];
        if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
        console.error("Error declining booking:", error);
        return NextResponse.json({ error: error.message || "Couldn't decline the booking" }, { status: 400 });
    }
}
