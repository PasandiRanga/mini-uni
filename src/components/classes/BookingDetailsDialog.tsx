import React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Calendar, Clock, User, Video, UserX } from "lucide-react";
import { format } from "date-fns";
import { formatMoney } from "@/lib/currency";
import { slotDurationLabel } from "@/components/post/postCardBits";
import { Stars } from "@/components/reviews/StarRating";
import { DisputeSummary, evidenceIcon, type BookingDispute } from "@/components/disputes/DisputeDialogs";
import ClassMessages from "@/components/classes/ClassMessages";

export type DetailsBooking = {
  id: string;
  status: string;
  timeSlot?: { startTime?: string; endTime?: string };
  inquiry?: { post?: { title?: string; subject?: string } };
  teacher?: { firstName?: string; lastName?: string };
  student?: { firstName?: string; lastName?: string };
  googleMeetLink?: string | null;
  fee?: number;
  review?: { rating: number; comment?: string | null } | null;
  dispute?: BookingDispute | null;
  teacherMarkedAbsent?: boolean;
  teacherNoShowNote?: string | null;
  teacherNoShowEvidence?: string[];
  settlementOutcome?: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Confirmed",
  PENDING_CONFIRMATION: "Awaiting confirmation",
  PAYMENT_COMPLETED: "Paid",
  PENDING_PAYMENT: "Awaiting payment",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  DISPUTED: "Under review",
};

const OUTCOME_LABELS: Record<string, string> = {
  COMPLETED: "Class went ahead",
  STUDENT_NO_SHOW: "Student didn't attend",
  TEACHER_NO_SHOW: "Teacher didn't attend",
  BOTH_NO_SHOW: "Neither side attended",
};

const statusClasses = (status: string) => {
  switch ((status || "").toUpperCase()) {
    case "COMPLETED": return "bg-success/10 text-success";
    case "CANCELLED": return "bg-destructive/10 text-destructive";
    case "IN_PROGRESS": return "bg-accent/10 text-accent";
    case "CONFIRMED": return "bg-primary/10 text-primary";
    case "DISPUTED": return "bg-warning/10 text-warning";
    default: return "bg-muted text-muted-foreground";
  }
};

const Row: React.FC<{ icon: React.ElementType; children: React.ReactNode }> = ({ icon: Icon, children }) => (
  <div className="flex items-center gap-2 text-sm text-muted-foreground">
    <Icon className="h-4 w-4 shrink-0 text-primary" />
    <span className="min-w-0">{children}</span>
  </div>
);

/** Read-only details for one booking — opened by clicking a class card. */
const BookingDetailsDialog: React.FC<{
  booking: DetailsBooking | null;
  viewer: "student" | "teacher";
  onOpenChange: (open: boolean) => void;
  /** Called once the thread is opened, so the card can clear its unread count. */
  onMessagesRead?: (bookingId: string) => void;
}> = ({ booking, viewer, onOpenChange, onMessagesRead }) => {
  const bookingId = booking?.id;
  const handleRead = React.useCallback(() => { if (bookingId) onMessagesRead?.(bookingId); }, [bookingId, onMessagesRead]);
  if (!booking) return null;

  const start = booking.timeSlot?.startTime ? new Date(booking.timeSlot.startTime) : null;
  const duration = booking.timeSlot?.startTime && booking.timeSlot?.endTime
    ? slotDurationLabel([{ startTime: booking.timeSlot.startTime, endTime: booking.timeSlot.endTime }])
    : null;
  const other = viewer === "student"
    ? `${booking.teacher?.firstName || ""} ${booking.teacher?.lastName || ""}`.trim()
    : `${booking.student?.firstName || ""} ${booking.student?.lastName || ""}`.trim();
  const title = booking.inquiry?.post?.title || booking.inquiry?.post?.subject || "Class";
  const status = (booking.status || "").toUpperCase();
  const outcome = booking.settlementOutcome ? OUTCOME_LABELS[booking.settlementOutcome] : null;
  const noShowEvidence = booking.teacherNoShowEvidence || [];
  const showNoShow = Boolean(booking.teacherMarkedAbsent || booking.teacherNoShowNote || noShowEvidence.length);

  return (
    <Dialog open={!!booking} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6">{title}</DialogTitle>
          <DialogDescription>{booking.inquiry?.post?.subject || "Class details"}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${statusClasses(status)}`}>
            {STATUS_LABELS[status] || status}
          </span>
          {outcome && <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{outcome}</span>}
        </div>

        <div className="space-y-2.5">
          <Row icon={User}>{other || (viewer === "student" ? "Teacher" : "Student")} <span className="text-xs">· {viewer === "student" ? "Teacher" : "Student"}</span></Row>
          <Row icon={Calendar}>{start ? format(start, "EEEE, MMMM d, yyyy") : "-"}</Row>
          <Row icon={Clock}>{start ? format(start, "h:mm a") : "-"}{duration ? ` · ${duration}` : ""}</Row>
          {booking.fee !== undefined && booking.fee !== null && (
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-foreground">{formatMoney(booking.fee)}</span>
              <span className="text-muted-foreground">/ class</span>
            </div>
          )}
          {booking.googleMeetLink && !["COMPLETED", "CANCELLED", "DISPUTED"].includes(status) && (
            <a
              href={booking.googleMeetLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Video className="h-4 w-4" /> Meeting link
            </a>
          )}
          {!booking.googleMeetLink && ["CONFIRMED", "PAYMENT_COMPLETED", "IN_PROGRESS"].includes(status) && (
            <Row icon={Video}>
              {viewer === "student" ? "Your teacher hasn’t added the class link yet" : "No class link yet : add one from My classes"}
            </Row>
          )}
        </div>

        {viewer === "student" && booking.review && (
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
            <p className="mb-1 text-sm font-medium">Your rating</p>
            <Stars value={booking.review.rating} className="h-4 w-4" />
            {booking.review.comment && <p className="mt-1.5 whitespace-pre-line text-sm text-muted-foreground">{booking.review.comment}</p>}
          </div>
        )}

        {/* The teacher's no-show report: note + evidence, shown to both sides. */}
        {showNoShow && !booking.dispute && (
          <div className="rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <UserX className="h-4 w-4 text-warning" />
              {viewer === "teacher" ? "You reported the student didn't show" : "The teacher reported you didn't show"}
            </p>
            {booking.teacherNoShowNote && <p className="mt-1.5 whitespace-pre-line text-muted-foreground">{booking.teacherNoShowNote}</p>}
            {noShowEvidence.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {noShowEvidence.map((url, i) => {
                  const Icon = evidenceIcon(url);
                  return (
                    <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-1 text-[11px] text-foreground hover:bg-muted">
                      <Icon className="h-3 w-3" /> Evidence {i + 1}
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {booking.dispute && <DisputeSummary dispute={booking.dispute} viewer={viewer} />}

        {/* Waiting on the teacher to accept: nothing to discuss on the class itself yet. */}
        {status !== "PENDING_CONFIRMATION" && (
          <ClassMessages bookingId={booking.id} otherName={other.split(" ")[0]} onRead={handleRead} />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BookingDetailsDialog;
