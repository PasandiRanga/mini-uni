export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { setDefaultClassLink } from "@/lib/classLink";

/** The teacher's default class link: added to new classes that get no Meet link. */
export async function GET(request: Request) {
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const profile = await prisma.teacherProfile.findUnique({
        where: { userId: session.sub },
        select: { defaultClassLink: true },
    });
    if (!profile) return NextResponse.json({ error: "Only teachers have a class link" }, { status: 403 });
    return NextResponse.json({ defaultClassLink: profile.defaultClassLink });
}

/** Saves it (empty clears it) and fills it into upcoming classes that have no link. */
export async function PUT(request: Request) {
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        const body = await request.json().catch(() => ({}));
        return NextResponse.json(await setDefaultClassLink(session.sub, body?.link));
    } catch (error: any) {
        if (error?.message === "INVALID_LINK") {
            return NextResponse.json({ error: "Paste a full meeting link, like https://zoom.us/j/123456789", code: "INVALID_LINK" }, { status: 400 });
        }
        if (error?.message === "NOT_TEACHER") {
            return NextResponse.json({ error: "Only teachers have a class link", code: "NOT_TEACHER" }, { status: 403 });
        }
        console.error("Error saving default class link:", error);
        return NextResponse.json({ error: "Couldn't save your class link" }, { status: 500 });
    }
}
