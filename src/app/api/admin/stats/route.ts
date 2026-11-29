export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/adminAuth";
import prisma from "@/lib/prisma";

const num = (v: unknown) => Number(v ?? 0);

/**
 * Platform stats for the admin console overview: people, classes and money.
 * Admin-only. Money figures are raw sums across accounts (launch is LKR-only;
 * the client labels the currency).
 */
export async function GET(request: Request) {
  const session = await getAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const now = new Date();
    const paidStatuses = ["PAYMENT_COMPLETED", "CONFIRMED", "IN_PROGRESS"] as const;

    const [
      students, teachers, activeTeachers, pendingVerifications,
      totalBookings, completedClasses, upcomingClasses, openDisputes,
      topUps, classPayments, serviceFees, escrow, withdrawalsPaid, withdrawalsPending,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({ where: { role: "TEACHER" } }),
      prisma.teacherProfile.count({ where: { verificationStatus: "APPROVED" } }),
      prisma.teacherProfile.count({ where: { verificationStatus: "PENDING" } }),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: "COMPLETED" } }),
      prisma.booking.count({ where: { status: { in: [...paidStatuses] }, timeSlot: { startTime: { gt: now } } } }),
      prisma.dispute.count({ where: { status: "OPEN" } }),
      prisma.walletTransaction.aggregate({ _sum: { amount: true }, where: { type: "TOP_UP", status: "COMPLETED" } }),
      prisma.walletTransaction.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED" } }),
      prisma.walletTransaction.aggregate({ _sum: { amount: true }, where: { type: "COMMISSION", status: "COMPLETED" } }),
      prisma.wallet.aggregate({ _sum: { pendingBalance: true } }),
      prisma.withdrawal.aggregate({ _sum: { amount: true }, where: { status: "PAID" } }),
      prisma.withdrawal.aggregate({ _sum: { amount: true }, where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    ]);

    return NextResponse.json({
      currency: "LKR",
      users: { students, teachers, activeTeachers, pendingVerifications },
      classes: { total: totalBookings, completed: completedClasses, upcoming: upcomingClasses },
      disputes: { open: openDisputes },
      money: {
        topUps: num(topUps._sum.amount),
        classPayments: num(classPayments._sum.amount),
        serviceFees: num(serviceFees._sum.amount),
        escrowHeld: num(escrow._sum.pendingBalance),
        withdrawalsPaid: num(withdrawalsPaid._sum.amount),
        withdrawalsPending: num(withdrawalsPending._sum.amount),
      },
    });
  } catch (error) {
    console.error("Error building admin stats:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
