export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { settleFinishedBookings } from "@/lib/bookings";

/**
 * Settlement job (see vercel.json "crons"): completes finished classes, releases
 * escrow / applies no-show outcomes once the report window closes, and expires
 * unpaid bookings — for every user. Reads still settle on demand as a fallback,
 * so correctness never depends on how often this runs.
 *
 * Auth mirrors the other cron: a Bearer CRON_SECRET when set, otherwise only
 * Vercel's cron runner (identified by its user-agent).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : (request.headers.get("user-agent") || "").startsWith("vercel-cron");
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await settleFinishedBookings(); // no `who` => every user's finished/due bookings
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Settlement cron failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
