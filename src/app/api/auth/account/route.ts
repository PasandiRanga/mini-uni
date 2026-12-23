export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { accountBlockers, AccountError, deleteOwnAccount } from "@/lib/accounts";
import { hit, isLimited, reset } from "@/lib/rateLimit";

/** What still has to be settled before this account can be deleted. */
export async function GET(request: Request) {
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ blockers: await accountBlockers(session.sub) });
}

/**
 * Deletes the signed-in user's account. Body: { password } (or
 * { confirmText: "DELETE" } for Google-only accounts). Signs them out.
 */
export async function DELETE(request: Request) {
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const key = `delete:${session.sub}`;
    if (isLimited(key, 5).limited) {
        return NextResponse.json({ error: "Too many attempts. Try again in a few minutes.", code: "TOO_MANY_ATTEMPTS" }, { status: 429 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        await deleteOwnAccount(session.sub, { password: body?.password, confirmText: body?.confirmText });
        reset(key);
        const response = NextResponse.json({ deleted: true });
        response.cookies.set("token", "", { httpOnly: true, expires: new Date(0), path: "/" });
        return response;
    } catch (error: any) {
        if (error instanceof AccountError) {
            if (error.code === "WRONG_PASSWORD") hit(key, 15 * 60_000);
            const map: Record<string, [string, number]> = {
                NOT_FOUND: ["Account not found", 404],
                ADMIN: ["Admin accounts can't be deleted here", 403],
                WRONG_PASSWORD: ["That password isn't right", 400],
                CONFIRM_TEXT: ["Type DELETE to confirm", 400],
                BLOCKED: ["Some things need settling before your account can be deleted", 409],
            };
            const [msg, status] = map[error.code] ?? ["Couldn't delete the account", 400];
            return NextResponse.json({ error: msg, code: error.code, blockers: error.detail }, { status });
        }
        console.error("Error deleting account:", error);
        return NextResponse.json({ error: "Couldn't delete the account" }, { status: 500 });
    }
}
