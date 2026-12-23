/**
 * Who may run a cron endpoint: a caller with `Authorization: Bearer $CRON_SECRET`
 * when CRON_SECRET is set (Vercel cron and external schedulers like
 * cron-job.org both send it), otherwise only Vercel's cron runner.
 */
export function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : (request.headers.get("user-agent") || "").startsWith("vercel-cron");
}
