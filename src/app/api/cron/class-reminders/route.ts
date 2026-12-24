export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { reportError } from "@/lib/errorAlerts";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { sendClassReminders } from "@/lib/reminders";

/**
 * Sends "class tomorrow" and "class starting soon" reminders. Call it every
 * 15 minutes with `Authorization: Bearer $CRON_SECRET` (Vercel Hobby crons only
 * run daily, so an external scheduler such as cron-job.org drives this one).
 * Each reminder is sent once, however often this runs.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const origin = new URL(request.url).origin;
    let sent;
    try {
      sent = await sendClassReminders(origin);
    } catch (error) {
      // A database that was asleep can miss the first connection; try once more.
      if (!(error instanceof Prisma.PrismaClientInitializationError)) throw error;
      await new Promise((r) => setTimeout(r, 2000));
      sent = await sendClassReminders(origin);
    }
    return NextResponse.json({ ok: true, sent });
  } catch (error) {
    await reportError("Class reminders cron", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
