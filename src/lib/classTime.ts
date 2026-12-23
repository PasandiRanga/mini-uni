/**
 * Class times in emails and notifications. The server runs in UTC, so times are
 * written in Sri Lanka time (where MiniUni's classes are scheduled) and labelled.
 */
export const CLASS_TIME_ZONE = "Asia/Colombo";

export function formatClassTime(date: Date): string {
  const when = date.toLocaleString("en-US", {
    timeZone: CLASS_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${when} (Sri Lanka time)`;
}
