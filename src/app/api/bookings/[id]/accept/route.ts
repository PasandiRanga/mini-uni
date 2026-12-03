export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { acceptPendingBooking } from "@/lib/bookings";

/** The teacher accepts a paid, pending booking, turning it into a confirmed class. */
export async function POST(request: Request, { params }: { params: { id: string } }) {
    const session = await getSessionFromRequest(request);
    if (!session?.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const result = await acceptPendingBooking(params.id, session.sub, new URL(request.url).origin);
        return NextResponse.json(result);
    } catch (error: any) {
        const known: Record<string, { error: string; status: number }> = {
            NOT_FOUND: { error: "Booking not found", status: 404 },
            FORBIDDEN: { error: "This booking isn't yours to confirm", status: 403 },
            NOT_PENDING: { error: "This booking isn't waiting for your confirmation", status: 400 },
        };
        const mapped = known[error?.message];
        if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
        console.error("Error accepting booking:", error);
        return NextResponse.json({ error: error.message || "Couldn't confirm the booking" }, { status: 400 });
    }
}
