export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { CURRENCIES } from "@/lib/currency";

// GET : current account currency
export async function GET(request: Request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      select: { currency: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json(user);
  } catch (error) {
    console.error("currency GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT : change account currency. Does not convert existing balances; affects
// formatting and the currency of future posts/payments.
export async function PUT(request: Request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { currency } = await request.json();
    if (!CURRENCIES.includes(currency)) {
      return NextResponse.json({ error: "Unsupported currency" }, { status: 400 });
    }
    const current = await prisma.user.findUnique({ where: { id: session.sub }, select: { currency: true } });
    if (current?.currency === currency) return NextResponse.json({ success: true, currency });

    // Balances are plain numbers that aren't converted, so switching currency
    // with money in the wallet would relabel it (Rs 10,000 -> $10,000). Only an
    // empty wallet, with no withdrawal still being paid out, can switch.
    // A top-up awaiting approval is credited in whatever currency the account
    // has when it's approved, so it counts as money in the wallet too.
    const wallet = await prisma.wallet.findUnique({
      where: { userId: session.sub },
      select: {
        releasedBalance: true,
        pendingBalance: true,
        _count: {
          select: {
            withdrawals: { where: { status: { in: ["PENDING", "PROCESSING"] } } },
            transactions: { where: { type: "TOP_UP", status: "PENDING" } },
          },
        },
      },
    });
    const holdsMoney =
      !!wallet &&
      (!wallet.releasedBalance.isZero() ||
        !wallet.pendingBalance.isZero() ||
        wallet._count.withdrawals > 0 ||
        wallet._count.transactions > 0);
    if (holdsMoney) {
      return NextResponse.json(
        { error: "You can't change currency while your wallet has a balance, money on hold, a top-up awaiting approval or a withdrawal in progress.", code: "WALLET_NOT_EMPTY" },
        { status: 400 }
      );
    }

    // Live posts, offers and classes carry prices in the current currency, and
    // their money would land in the wallet under the new one (an Rs 3,000 class
    // paid out as $3,000). They have to be finished, closed or withdrawn first.
    const me = session.sub as string;
    const [livePosts, openOffers, openBookings] = await Promise.all([
      prisma.post.count({ where: { userId: me, isActive: true } }),
      prisma.inquiry.count({ where: { senderId: me, status: "PENDING", proposedFee: { not: null } } }),
      prisma.booking.count({
        where: {
          OR: [{ studentId: me }, { teacherId: me }],
          status: { not: "CANCELLED" },
          NOT: { status: "COMPLETED", settlementOutcome: { not: null } },
        },
      }),
    ]);
    if (livePosts + openOffers + openBookings > 0) {
      return NextResponse.json(
        { error: "You can't change currency while you have live posts, open offers or classes that aren't settled yet. Close or finish them first.", code: "HAS_OPEN_ACTIVITY" },
        { status: 400 }
      );
    }
    await prisma.user.update({ where: { id: session.sub }, data: { currency } });
    return NextResponse.json({ success: true, currency });
  } catch (error) {
    console.error("currency PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
