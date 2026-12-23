export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { respondToReschedule, RESCHEDULE_ERRORS, type RescheduleError } from "@/lib/reschedule";

/** { action: "accept" | "decline" } from the other side, or "withdraw" from the proposer. */
export async function POST(request: Request, props: { params: Promise<{ requestId: string }> }) {
    const { requestId } = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        const body = await request.json().catch(() => ({}));
        return NextResponse.json(await respondToReschedule(requestId, session.sub, body?.action, new URL(request.url).origin));
    } catch (error: any) {
        const mapped = RESCHEDULE_ERRORS[error?.message as RescheduleError];
        if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
        console.error("Error answering reschedule:", error);
        return NextResponse.json({ error: "Couldn't update the request" }, { status: 500 });
    }
}
