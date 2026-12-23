export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";

const LABELS: Record<string, string> = {
    TOP_UP: "Wallet top-up",
    PAYMENT: "Class payment",
    REFUND: "Refund",
    DEPOSIT: "Class payment received (on hold)",
    RELEASE: "Earnings released",
    WITHDRAWAL: "Withdrawal to bank",
    REVERSAL: "Payment reversed",
    COMMISSION: "MiniUni service fee",
    ABSENCE_FEE: "No-show absence fee",
    PENALTY: "No-show penalty",
};

/** A receipt for one completed wallet entry. Only its owner (or an admin) can see it. */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tx = await prisma.walletTransaction.findUnique({
        where: { id },
        select: {
            id: true, type: true, amount: true, status: true, description: true, reference: true, createdAt: true, updatedAt: true,
            wallet: { select: { userId: true, user: { select: { firstName: true, lastName: true, email: true, currency: true } } } },
            booking: {
                select: {
                    id: true, classType: true,
                    timeSlot: { select: { startTime: true, endTime: true } },
                    inquiry: { select: { post: { select: { title: true, subject: true } } } },
                    student: { select: { firstName: true, lastName: true } },
                    teacher: { select: { firstName: true, lastName: true } },
                },
            },
            withdrawal: { select: { status: true, bankName: true, bankAccountNumber: true, reference: true, processedAt: true, currency: true } },
        },
    });
    if (!tx) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });

    const isOwner = tx.wallet.userId === session.sub;
    const isAdmin = !isOwner && (await prisma.user.findUnique({ where: { id: session.sub }, select: { role: true } }))?.role === "ADMIN";
    if (!isOwner && !isAdmin) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    if (tx.status !== "COMPLETED") {
        return NextResponse.json({ error: "A receipt is available once the transaction completes", code: "NOT_COMPLETED" }, { status: 409 });
    }

    const u = tx.wallet.user;
    const b = tx.booking;
    const account = tx.withdrawal?.bankAccountNumber;
    return NextResponse.json({
        receiptNumber: `MU-${tx.createdAt.toISOString().slice(0, 10).replace(/-/g, "")}-${tx.id.slice(-8).toUpperCase()}`,
        id: tx.id,
        type: tx.type,
        label: LABELS[tx.type] ?? "Transaction",
        amount: Number(tx.amount),
        currency: tx.withdrawal?.currency || u.currency,
        description: tx.description,
        reference: tx.withdrawal?.reference || tx.reference,
        date: tx.createdAt,
        customer: { name: `${u.firstName} ${u.lastName}`.trim(), email: u.email },
        booking: b
            ? {
                  title: b.inquiry?.post?.title || b.inquiry?.post?.subject || "Class",
                  classType: b.classType,
                  startTime: b.timeSlot?.startTime,
                  endTime: b.timeSlot?.endTime,
                  teacher: `${b.teacher.firstName} ${b.teacher.lastName}`.trim(),
                  student: `${b.student.firstName} ${b.student.lastName}`.trim(),
              }
            : null,
        payout: tx.withdrawal
            ? {
                  status: tx.withdrawal.status,
                  bankName: tx.withdrawal.bankName,
                  accountEnding: account ? account.slice(-4) : null,
                  paidAt: tx.withdrawal.processedAt,
              }
            : null,
    });
}
