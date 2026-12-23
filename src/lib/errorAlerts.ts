import prisma from "./prisma";
import { sendEmail } from "./email";

/**
 * Emails admins when something that moves money or runs on a schedule fails,
 * so a broken payment or settlement run doesn't go unnoticed until someone
 * opens the Vercel logs. Recipients: ALERT_EMAIL (comma-separated) if set,
 * otherwise every active admin. At most one email per `context` every 30
 * minutes per server instance. Never throws.
 */
const QUIET_MS = 30 * 60 * 1000;
const lastSent = new Map<string, number>();

export async function reportError(context: string, err: unknown, details?: Record<string, unknown>) {
  console.error(`[alert] ${context}:`, err);
  try {
    const now = Date.now();
    if ((lastSent.get(context) ?? 0) > now - QUIET_MS) return;
    lastSent.set(context, now);

    const configured = (process.env.ALERT_EMAIL || "").split(",").map((s) => s.trim()).filter(Boolean);
    const recipients = configured.length
      ? configured
      : (await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { email: true } })).map((a) => a.email);
    if (!recipients.length) return;

    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    const stack = err instanceof Error && err.stack ? err.stack.split("\n").slice(0, 8).join("\n") : "";
    const extra = details ? `\n\nDetails: ${JSON.stringify(details).slice(0, 1000)}` : "";
    const env = process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown";
    const text = `Something failed on MiniUni (${env}).\n\nWhere: ${context}\nWhen: ${new Date(now).toISOString()}\nError: ${message}${extra}\n\n${stack}\n\nCheck the Vercel runtime logs for the full trace. Further failures of this kind are muted for 30 minutes.`;
    const escape = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

    await Promise.all(
      recipients.map((to) =>
        sendEmail({
          to,
          subject: `[MiniUni alert] ${context} failed`,
          text,
          html: `<pre style="font-family: ui-monospace, Menlo, monospace; font-size: 13px; white-space: pre-wrap;">${escape(text)}</pre>`,
        }).catch((e) => console.error("Failed to send error alert:", e))
      )
    );
  } catch (alertErr) {
    console.error("Error alert itself failed:", alertErr);
  }
}
