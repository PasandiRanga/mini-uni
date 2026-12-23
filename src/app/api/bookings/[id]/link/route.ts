export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { setClassLink } from "@/lib/classLink";

/**
 * The teacher adds or replaces the meeting link (Zoom, Meet, Teams…) of one of
 * their paid classes that hasn't ended. Needed whenever Google Calendar isn't
 * connected, since no Meet link is generated then.
 */
export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const result = await setClassLink(params.id, session.sub, body?.link);
        return NextResponse.json(result);
    } catch (error: any) {
        const known: Record<string, { error: string; status: number }> = {
            INVALID_LINK: { error: "Paste a full meeting link, like https://zoom.us/j/123456789", status: 400 },
            NOT_FOUND: { error: "Booking not found", status: 404 },
            FORBIDDEN: { error: "Only the class's teacher can set its link", status: 403 },
            NOT_LINKABLE: { error: "You can add a link only to a paid class that's still going ahead. Refresh and try again.", status: 409 },
            CLASS_ENDED: { error: "This class has already ended", status: 400 },
        };
        const mapped = known[error?.message];
        if (mapped) return NextResponse.json({ error: mapped.error, code: error.message }, { status: mapped.status });
        console.error("Error setting class link:", error);
        return NextResponse.json({ error: "Couldn't save the class link" }, { status: 500 });
    }
}
