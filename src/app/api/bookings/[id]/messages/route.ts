export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { listMessages, sendMessage, MAX_MESSAGE_LENGTH } from "@/lib/bookingMessages";
import { hit, isLimited } from "@/lib/rateLimit";

const ERRORS: Record<string, { error: string; status: number }> = {
    NOT_FOUND: { error: "Class not found", status: 404 },
    FORBIDDEN: { error: "Only the student and teacher of this class can message here", status: 403 },
    EMPTY: { error: "Write a message first", status: 400 },
    TOO_LONG: { error: `Keep messages under ${MAX_MESSAGE_LENGTH} characters`, status: 400 },
    CLOSED: { error: "Messaging for this class has closed", status: 400 },
};

function fail(error: any, what: string) {
    const mapped = ERRORS[error?.message];
    if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
    console.error(`Error ${what} class messages:`, error);
    return NextResponse.json({ error: `Couldn't ${what} messages` }, { status: 500 });
}

/** The message thread of one booked class (student and teacher only). */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        return NextResponse.json(await listMessages({ bookingId: id, userId: session.sub }));
    } catch (error) {
        return fail(error, "load");
    }
}

/** Sends a message to the other side of the class. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const key = `msg:${session.sub}`;
    const limit = isLimited(key, 20);
    if (limit.limited) {
        return NextResponse.json(
            { error: "You're sending messages too quickly. Wait a moment and try again.", code: "TOO_MANY" },
            { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
        );
    }
    hit(key, 60_000);

    try {
        const body = await request.json().catch(() => ({}));
        const message = await sendMessage({ bookingId: id, userId: session.sub }, body?.body, new URL(request.url).origin);
        return NextResponse.json(message, { status: 201 });
    } catch (error) {
        return fail(error, "send");
    }
}
