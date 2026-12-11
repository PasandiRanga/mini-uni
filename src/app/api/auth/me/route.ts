export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";

// Never cache the current-user check: a cached 401 would hide a valid session.
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
    try {
        const session = await getSessionFromRequest(request);

        if (!session || !session.sub) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
        }

        const user = await prisma.user.findUnique({
            where: { id: session.sub },
            select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                role: true,
                isActive: true,
                emailVerified: true,
                currency: true,
            },
        });

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE });
        }

        return NextResponse.json(user, { headers: NO_STORE });
    } catch (error) {
        console.error("Error fetching current user:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
