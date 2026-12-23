export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/adminAuth";
import { AccountError, reinstateStudent } from "@/lib/accounts";
import { buildNoticeEmail, sendEmail } from "@/lib/email";

/** Admin: lets a suspended student sign in and book again. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getAdminSession(request);
    if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    try {
        await reinstateStudent(id);
        const user = await prisma.user.findUnique({ where: { id }, select: { email: true, firstName: true } });
        if (user?.email) {
            const origin = new URL(request.url).origin;
            sendEmail({
                to: user.email,
                ...buildNoticeEmail({
                    subject: "Your MiniUni account is active again",
                    heading: "Welcome back",
                    body: `Hi ${user.firstName},\n\nYour MiniUni account has been reinstated. You can sign in and book classes again.`,
                    link: `${origin}/auth`,
                    cta: "Sign in",
                }),
            }).catch((e) => console.error("Failed to send reinstatement email:", e));
        }
        return NextResponse.json({ ok: true });
    } catch (error: any) {
        if (error instanceof AccountError) {
            const status = error.code === "NOT_FOUND" ? 404 : 409;
            const msg = error.code === "NOT_FOUND" ? "Student not found" : "This student isn't suspended";
            return NextResponse.json({ error: msg, code: error.code }, { status });
        }
        console.error("Error reinstating student:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
