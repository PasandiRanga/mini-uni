export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/adminAuth";
import { AccountError, suspendStudent } from "@/lib/accounts";
import { buildNoticeEmail, sendEmail } from "@/lib/email";

/**
 * Admin: suspends a student. They're signed out and can't sign in; their
 * upcoming classes are cancelled with a full refund. Their wallet stays.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getAdminSession(request);
    if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
    if (!reason) return NextResponse.json({ error: "A reason is required to suspend" }, { status: 400 });

    try {
        const result = await suspendStudent(id, reason);
        const user = await prisma.user.findUnique({ where: { id }, select: { email: true, firstName: true } });
        if (user?.email) {
            sendEmail({
                to: user.email,
                ...buildNoticeEmail({
                    subject: "Your MiniUni account is suspended",
                    heading: "Your account is suspended",
                    body: `Hi ${user.firstName},\n\nYour MiniUni account has been suspended. Reason: ${reason}\n\n${result.cancelled ? `${result.cancelled} upcoming class${result.cancelled === 1 ? " was" : "es were"} cancelled and refunded to your wallet. ` : ""}Reply to this email if you think this is a mistake.`,
                    link: new URL(request.url).origin,
                    cta: "Visit MiniUni",
                }),
            }).catch((e) => console.error("Failed to send student suspension email:", e));
        }
        return NextResponse.json({ ok: true, ...result });
    } catch (error: any) {
        if (error instanceof AccountError) {
            const status = error.code === "NOT_FOUND" ? 404 : 409;
            const msg = error.code === "NOT_FOUND" ? "Student not found" : "This student is already suspended";
            return NextResponse.json({ error: msg, code: error.code }, { status });
        }
        console.error("Error suspending student:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
