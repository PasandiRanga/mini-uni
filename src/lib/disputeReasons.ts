/**
 * Dispute settings shared by the server and the UI (no database imports, so
 * client components can use it).
 */

/** How long after a class ends the student can still report a problem. The teacher's payout waits this long. */
export const DISPUTE_WINDOW_HOURS = 12;
export const DISPUTE_WINDOW_MS = DISPUTE_WINDOW_HOURS * 60 * 60 * 1000;

export const DISPUTE_REASONS = {
  NO_SHOW: "The teacher didn't show up",
  ENDED_EARLY: "The class was much shorter than booked",
  QUALITY: "The class wasn't what was advertised",
  TECHNICAL: "Technical problems stopped the class",
  OTHER: "Something else",
} as const;

export type DisputeReason = keyof typeof DISPUTE_REASONS;

export const isDisputeReason = (v: unknown): v is DisputeReason =>
  typeof v === "string" && v in DISPUTE_REASONS;

/**
 * When the report window closes: DISPUTE_WINDOW_HOURS after the later of the
 * class end and the moment it was marked complete. Completion is when both
 * sides get the "did your class happen?" prompt, and it can lag the end when
 * nobody opens the app until the daily settlement run, so counting from it
 * always leaves them the full window to confirm, report or mark a no-show.
 */
export function reportWindowClosesAt(endTime: string | Date, completedAt?: string | Date | null): Date {
  const end = new Date(endTime).getTime();
  const done = completedAt ? new Date(completedAt).getTime() : end;
  return new Date(Math.max(end, done) + DISPUTE_WINDOW_MS);
}

/** Whether a class can still be reported or confirmed: it has started and the window hasn't closed. */
export function withinDisputeWindow(
  startTime: string | Date,
  endTime: string | Date,
  now = Date.now(),
  completedAt?: string | Date | null,
): boolean {
  return new Date(startTime).getTime() <= now && now <= reportWindowClosesAt(endTime, completedAt).getTime();
}
