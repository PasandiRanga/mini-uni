export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { proposeReschedule, RESCHEDULE_ERRORS, type RescheduleError } from "@/lib/reschedule";

/** Proposes moving a one-to-one class to a new start time (same length). */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        const body = await request.json().catch(() => ({}));
        const req = await proposeReschedule(id, session.sub, body?.startTime, body?.note, new URL(request.url).origin);
        return NextResponse.json(req, { status: 201 });
    } catch (error: any) {
        const mapped = RESCHEDULE_ERRORS[error?.message as RescheduleError];
        if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
        console.error("Error proposing reschedule:", error);
        return NextResponse.json({ error: "Couldn't send the request" }, { status: 500 });
    }
}
