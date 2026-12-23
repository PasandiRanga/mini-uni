export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import { reportError } from "@/lib/errorAlerts";
import { getSessionFromRequest } from "@/lib/auth";
import { payBookingFromWallet } from "@/lib/wallet";

/** Pays for a booking out of the student's wallet balance instead of by card. */
export async function POST(request: Request) {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { bookingId } = await request.json();
        if (!bookingId) {
            return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
        }

        // The teacher has already accepted the request by the time a student pays,
        // so paying confirms the class outright (escrow hold + Meet link + emails).
        const result = await payBookingFromWallet(session.sub, bookingId, new URL(request.url).origin);
        return NextResponse.json({ success: true, ...result });
    } catch (error: any) {
        const known: Record<string, { error: string; status: number }> = {
            BOOKING_NOT_FOUND: { error: "Booking not found", status: 404 },
            FORBIDDEN: { error: "This booking isn't yours", status: 403 },
            BOOKING_CANCELLED: { error: "This class has been cancelled", status: 400 },
            ALREADY_PAID: { error: "This class has already been paid for", status: 400 },
            INSUFFICIENT_FUNDS: { error: "Your wallet balance doesn't cover this class", status: 400 },
            NOT_AWAITING_PAYMENT: { error: "This class isn't waiting for payment : either the teacher hasn't accepted it yet or it was just cancelled. Refresh to see its latest status.", status: 400 },
            CLASS_STARTED: { error: "This class has already started, so it can't be paid for any more", status: 400 },
            INVALID_FEE: { error: "This class has no valid price, so it can't be paid for", status: 400 },
            CURRENCY_MISMATCH: { error: "This class is priced in a different currency from your account, so it can't be paid from your wallet", status: 400 },
        };

        const mapped = known[error?.message];
        if (mapped) return NextResponse.json({ error: mapped.error }, { status: mapped.status });

        await reportError("Wallet payment", error);
        return NextResponse.json({ error: error.message || "Payment failed" }, { status: 400 });
    }
}
