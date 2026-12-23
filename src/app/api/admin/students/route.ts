export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/adminAuth";

/** Admin: students, newest first. ?status=active|suspended, ?q= name or email. */
export async function GET(request: Request) {
    const session = await getAdminSession(request);
    if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") === "suspended" ? "suspended" : "active";
    const q = (searchParams.get("q") || "").trim().slice(0, 100);

    const students = await prisma.user.findMany({
        where: {
            role: "STUDENT",
            deletedAt: null,
            isActive: status === "active",
            ...(q
                ? {
                      OR: [
                          { email: { contains: q, mode: "insensitive" } },
                          { firstName: { contains: q, mode: "insensitive" } },
                          { lastName: { contains: q, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        select: {
            id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true,
            emailVerified: true, isActive: true, suspensionReason: true, currency: true,
            wallet: { select: { releasedBalance: true } },
            _count: { select: { bookingsAsStudent: true, disputesOpened: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
    });

    return NextResponse.json({
        items: students.map(({ wallet, _count, ...s }) => ({
            ...s,
            name: `${s.firstName} ${s.lastName}`.trim(),
            balance: Number(wallet?.releasedBalance ?? 0),
            bookings: _count.bookingsAsStudent,
            reports: _count.disputesOpened,
        })),
    });
}
