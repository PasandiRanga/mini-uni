/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Calendar, Clock, Video, User, CheckCircle, XCircle, ChevronRight, RefreshCw, Loader2, Star, Flag, MessageSquareReply, UserX, Wallet, Link2, MessageSquare, CalendarClock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { formatMoney } from '@/lib/currency';
import { format } from 'date-fns';
import { slotDurationLabel } from '@/components/post/postCardBits';
import { Stars } from '@/components/reviews/StarRating';
import RateClassDialog, { type Review } from '@/components/reviews/RateClassDialog';
import { DisputeResponseDialog, DisputeSummary, ReportProblemDialog, ReportNoShowDialog, type BookingDispute } from '@/components/disputes/DisputeDialogs';
import BookingDetailsDialog from '@/components/classes/BookingDetailsDialog';
import { Input } from '@/components/ui/input';

interface Booking {
  id: string;
  status: string;
  timeSlot?: { startTime?: string; endTime?: string };
  inquiry?: { post?: { title?: string; subject?: string } };
  teacher?: { firstName?: string; lastName?: string };
  student?: { firstName?: string; lastName?: string };
  googleMeetLink?: string | null;
  fee?: number;
  review?: Review | null; // students only: their rating of a completed class
  dispute?: BookingDispute | null;
  canReport?: boolean; // students only: the class can still be reported
  canConfirm?: boolean; // the viewer can confirm this class happened
  canMarkAbsent?: boolean; // teachers only: report the student didn't show
  studentConfirmed?: boolean;
  teacherConfirmed?: boolean;
  teacherMarkedAbsent?: boolean;
  teacherNoShowNote?: string | null; // teacher's note when reporting a no-show
  teacherNoShowEvidence?: string[]; // evidence the teacher uploaded for a no-show
  settlementOutcome?: string | null; // COMPLETED | STUDENT_NO_SHOW | TEACHER_NO_SHOW | BOTH_NO_SHOW
  classType?: string; // INDIVIDUAL | GROUP
  unreadMessages?: number; // messages from the other side not read yet
  pendingReschedule?: {
    id: string;
    proposedById: string;
    newStartTime: string;
    newEndTime: string;
    note?: string | null;
  } | null;
}

type ViewId = 'upcoming' | 'completed' | 'cancelled';

const PREVIEW_COUNT = 3;

const VIEWS: {
  id: ViewId;
  label: string;
  statuses: string[];
  emptyIcon: typeof Calendar;
  emptyText: string;
}[] = [
  {
    id: 'upcoming',
    label: 'Upcoming',
    statuses: ['PENDING_CONFIRMATION', 'PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'],
    emptyIcon: Calendar,
    emptyText: 'No upcoming classes yet. Requested and confirmed classes appear here.',
  },
  {
    id: 'completed',
    label: 'Completed',
    statuses: ['COMPLETED', 'DISPUTED'],
    emptyIcon: CheckCircle,
    emptyText: 'No completed classes yet. Finished classes appear here.',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    statuses: ['CANCELLED'],
    emptyIcon: XCircle,
    emptyText: 'No cancelled classes.',
  },
];

interface MyClassesProps {
  /** Compact overview tile: upcoming only, no filters, capped at PREVIEW_COUNT. */
  preview?: boolean;
  /** "View all" handler for preview mode - usually switches the dashboard to the classes tab. */
  onViewAll?: () => void;
}

/** Plain-language status; a confirmed class that has started reads "In progress". */
const statusLabel = (b: Booking) => {
  const status = (b.status || '').toUpperCase();
  const now = Date.now();
  const started = b.timeSlot?.startTime && new Date(b.timeSlot.startTime).getTime() <= now;
  const ended = b.timeSlot?.endTime && new Date(b.timeSlot.endTime).getTime() <= now;
  if ((status === 'CONFIRMED' || status === 'IN_PROGRESS') && started && !ended) return 'In progress';
  return (
    {
      CONFIRMED: 'Confirmed',
      PENDING_CONFIRMATION: 'Awaiting confirmation',
      PAYMENT_COMPLETED: 'Paid',
      PENDING_PAYMENT: 'Awaiting payment',
      IN_PROGRESS: 'In progress',
      COMPLETED: 'Completed',
      CANCELLED: 'Cancelled',
      DISPUTED: 'Under review',
    } as Record<string, string>
  )[status] || status;
};

const MyClasses: React.FC<MyClassesProps> = ({ preview = false, onViewAll }) => {
  const { user } = useAuth();
  const currency = user?.currency;
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<ViewId>('upcoming');
  const [showAll, setShowAll] = useState(false);
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [toRate, setToRate] = useState<Booking | null>(null);
  const [toReport, setToReport] = useState<Booking | null>(null);
  const [toAnswer, setToAnswer] = useState<Booking | null>(null);
  const [toView, setToView] = useState<Booking | null>(null);
  const { toast } = useToast();
  const isStudent = user?.role === 'STUDENT';
  const searchParams = useSearchParams();

  // Let a link preselect a sub-view, e.g. a "class cancelled" notification
  // opens straight on the Cancelled list (?view=cancelled). Any navigation
  // without a valid view param falls back to Upcoming, so moving from a
  // cancelled link to a plain classes link (e.g. "class link ready") lands
  // on Upcoming rather than staying on Cancelled. Preview mode ignores this.
  useEffect(() => {
    if (preview) return;
    const v = (searchParams?.get('view') || '').toLowerCase();
    setView(VIEWS.some((view) => view.id === v) ? (v as ViewId) : 'upcoming');
  }, [preview, searchParams]);

  const fetchBookings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const url = user.role === 'STUDENT'
        ? `/api/bookings/student/${user.id}/upcoming?scope=all`
        : `/api/bookings/teacher/${user.id}`;

      const res = await fetch(url, { headers: { 'Content-Type': 'application/json' } });
      if (!res.ok) throw new Error('Failed to load classes');
      const data = await res.json();
      setBookings(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Failed to fetch bookings', err);
      toast({ title: 'Error', description: err?.message || 'Failed to load classes', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    fetchBookings();
    const iv = setInterval(fetchBookings, 15000); // refresh every 15s
    return () => clearInterval(iv);
  }, [fetchBookings]);

  const startMs = (b: Booking) => new Date(b.timeSlot?.startTime || 0).getTime();

  const countFor = (statuses: string[]) =>
    bookings.filter((b) => statuses.includes((b.status || '').toUpperCase())).length;

  const activeView = preview ? VIEWS[0] : VIEWS.find((v) => v.id === view)!;

  // Upcoming reads soonest-first; finished and cancelled read most-recent-first.
  const items = bookings
    .filter((b) => activeView.statuses.includes((b.status || '').toUpperCase()))
    .sort((a, b) => (activeView.id === 'upcoming' ? startMs(a) - startMs(b) : startMs(b) - startMs(a)));

  const visible = showAll && !preview ? items : items.slice(0, PREVIEW_COUNT);

  const handleJoin = (link?: string | null) => {
    if (!link) {
      toast({ title: 'No meeting link', description: 'This class does not have a meeting link yet' });
      return;
    }
    window.open(link, '_blank');
  };

  const handleCancel = async () => {
    if (!toCancel) return;
    const reason = cancelReason.trim();
    if (!reason) return; // a reason is required
    setCancelling(true);
    try {
      const res = await fetch(`/api/bookings/${toCancel.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to cancel the class');

      toast({
        title: 'Class cancelled',
        description:
          data?.cancellationFee != null
            ? user?.role === 'STUDENT'
              ? `A 10% cancellation fee was kept. ${formatMoney(Number(data.cancellationFee), currency)} was charged.`
              : `A 10% cancellation fee was charged to your wallet.`
            : data?.refunded
              ? user?.role === 'STUDENT'
                ? 'The amount you paid is back in your wallet.'
                : "The student has been refunded to their wallet."
              : 'The time slot is free again.',
      });
      setToCancel(null);
      setCancelReason('');
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't cancel", description: err?.message || 'Try again', variant: 'destructive' });
    } finally {
      setCancelling(false);
    }
  };

  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const handleConfirm = async (b: Booking) => {
    setConfirmingId(b.id);
    try {
      const res = await fetch(`/api/bookings/${b.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not confirm the class');

      const bothConfirmed = data?.studentConfirmed && data?.teacherConfirmed;
      toast({
        title: 'Thanks for confirming',
        description: bothConfirmed
          ? isStudent
            ? "You both confirmed. Your teacher's payment has been released."
            : 'You both confirmed. Your earnings have been released from escrow.'
          : "We've recorded your confirmation. Waiting for the other side to confirm.",
      });
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't confirm", description: err?.message || 'Try again', variant: 'destructive' });
    } finally {
      setConfirmingId(null);
    }
  };

  const [toMarkAbsent, setToMarkAbsent] = useState<Booking | null>(null);

  const [payingId, setPayingId] = useState<string | null>(null);

  // The student pays for a request the teacher has accepted, confirming the class.
  const handlePay = async (b: Booking) => {
    setPayingId(b.id);
    try {
      const res = await fetch('/api/payments/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: b.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (/wallet balance/i.test(data?.error || '')) {
          toast({
            title: 'Not enough in your wallet',
            description: 'Top up your wallet from the Wallet tab, then pay to confirm this class.',
            variant: 'destructive',
          });
          return;
        }
        throw new Error(data?.error || 'Payment failed');
      }
      toast({ title: 'Class confirmed', description: `${formatMoney(Number(b.fee ?? 0), currency)} paid from your wallet. Your class is booked.` });
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't pay", description: err?.message || 'Try again', variant: 'destructive' });
    } finally {
      setPayingId(null);
    }
  };

  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [toDecline, setToDecline] = useState<Booking | null>(null);
  const [toMove, setToMove] = useState<Booking | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [moveNote, setMoveNote] = useState('');
  const [moving, setMoving] = useState(false);
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  const openMoveDialog = (b: Booking) => {
    const start = b.timeSlot?.startTime ? new Date(b.timeSlot.startTime) : new Date();
    setMoveDate(format(start, 'yyyy-MM-dd'));
    setMoveTime(format(start, 'HH:mm'));
    setMoveNote('');
    setToMove(b);
  };

  const handleProposeMove = async () => {
    if (!toMove || !moveDate || !moveTime) return;
    // The picker is in the viewer's local time; send an exact instant.
    const start = new Date(`${moveDate}T${moveTime}`);
    if (Number.isNaN(start.getTime())) return;
    setMoving(true);
    try {
      const res = await fetch(`/api/bookings/${toMove.id}/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startTime: start.toISOString(), note: moveNote.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't send the request");
      toast({ title: 'Request sent', description: `We'll let you know when ${isStudent ? 'the teacher' : 'the student'} answers.` });
      setToMove(null);
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't send the request", description: err?.message, variant: 'destructive' });
    } finally {
      setMoving(false);
    }
  };

  const handleAnswerMove = async (requestId: string, action: 'accept' | 'decline' | 'withdraw') => {
    setAnsweringId(requestId);
    try {
      const res = await fetch(`/api/reschedule/${requestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't update the request");
      toast({
        title: action === 'accept' ? 'Class moved' : action === 'decline' ? 'Kept the original time' : 'Request withdrawn',
        description: action === 'accept' ? 'Both of you have been notified of the new time.' : undefined,
      });
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't update the request", description: err?.message, variant: 'destructive' });
      fetchBookings();
    } finally {
      setAnsweringId(null);
    }
  };

  const [toLink, setToLink] = useState<Booking | null>(null);
  const [linkValue, setLinkValue] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  const markMessagesRead = useCallback((id: string) => {
    setBookings((prev) => prev.map((x) => (x.id === id && x.unreadMessages ? { ...x, unreadMessages: 0 } : x)));
  }, []);

  const openLinkDialog = (b: Booking) => {
    setLinkValue(b.googleMeetLink || '');
    setToLink(b);
  };

  const handleSaveLink = async () => {
    if (!toLink) return;
    const link = linkValue.trim();
    if (!link) return;
    setSavingLink(true);
    try {
      const res = await fetch(`/api/bookings/${toLink.id}/link`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ link }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't save the class link");
      const id = toLink.id;
      setBookings((prev) => prev.map((x) => (x.id === id ? { ...x, googleMeetLink: data.googleMeetLink } : x)));
      toast({ title: 'Class link saved', description: 'Your student can now join from My classes.' });
      setToLink(null);
      setLinkValue('');
    } catch (err: any) {
      toast({ title: "Couldn't save the link", description: err?.message, variant: 'destructive' });
    } finally {
      setSavingLink(false);
    }
  };
  const [declineReason, setDeclineReason] = useState('');

  const handleDecision = async (b: Booking, action: 'accept' | 'decline', reason?: string) => {
    setDecidingId(b.id);
    try {
      const res = await fetch(`/api/bookings/${b.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'decline' ? { reason: reason?.trim() || undefined } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not update the booking');
      toast(
        action === 'accept'
          ? { title: 'Request accepted', description: 'The student has been asked to pay. The class is confirmed on your schedule once they do.' }
          : { title: 'Request declined', description: 'The slot is free again. The student wasn’t charged.' }
      );
      setToDecline(null);
      setDeclineReason('');
      fetchBookings();
    } catch (err: any) {
      toast({ title: "Couldn't update", description: err?.message || 'Try again', variant: 'destructive' });
    } finally {
      setDecidingId(null);
    }
  };

  const statusClasses = (status: string) => {
    switch ((status || '').toUpperCase()) {
      case 'COMPLETED': return 'bg-success/10 text-success';
      case 'CANCELLED': return 'bg-destructive/10 text-destructive';
      case 'IN_PROGRESS': return 'bg-accent/10 text-accent';
      case 'CONFIRMED': return 'bg-primary/10 text-primary';
      case 'PENDING_CONFIRMATION': return 'bg-warning/10 text-warning';
      case 'DISPUTED': return 'bg-warning/10 text-warning';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const renderBookingCard = (b: Booking) => {
    const start = b.timeSlot?.startTime ? new Date(b.timeSlot.startTime) : null;
    const duration = b.timeSlot?.startTime && b.timeSlot?.endTime
      ? slotDurationLabel([{ startTime: b.timeSlot.startTime, endTime: b.timeSlot.endTime }])
      : null;
    const otherName = user?.role === 'STUDENT'
      ? `${b.teacher?.firstName || ''} ${b.teacher?.lastName || ''}`.trim()
      : `${b.student?.firstName || ''} ${b.student?.lastName || ''}`.trim();
    const title = b.inquiry?.post?.title || b.inquiry?.post?.subject || 'Class';
    const initials = (otherName || 'U').split(' ').map((n) => n.charAt(0)).slice(0, 2).join('');
    const isFuture = start ? start > new Date() : false;
    const end = b.timeSlot?.endTime ? new Date(b.timeSlot.endTime) : null;
    // Still joinable until the class ends, not just until it starts.
    const notEnded = end ? end > new Date() : isFuture;
    const canRate = isStudent && !preview && (b.status || '').toUpperCase() === 'COMPLETED';
    const canReport = isStudent && !preview && b.canReport;
    const canConfirm = !preview && b.canConfirm && (b.status || '').toUpperCase() !== 'DISPUTED';
    const canMarkAbsent = !isStudent && !preview && b.canMarkAbsent && (b.status || '').toUpperCase() !== 'DISPUTED';
    const iConfirmed = isStudent ? b.studentConfirmed : b.teacherConfirmed;
    const otherConfirmed = isStudent ? b.teacherConfirmed : b.studentConfirmed;
    const canAnswer = !isStudent && !preview && b.dispute?.status === 'OPEN';
    const status = (b.status || '').toUpperCase();
    const isPendingConfirm = status === 'PENDING_CONFIRMATION';
    const isAwaitingPayment = status === 'PENDING_PAYMENT';
    // The teacher accepts or declines a request that's waiting on them.
    const canDecide = !preview && !isStudent && isPendingConfirm;
    // The student pays once the teacher has accepted the request.
    const canPay = !preview && isStudent && isAwaitingPayment && isFuture;
    // Join only an active, paid class — never a cancelled, completed or
    // disputed one, even if it still carries its Meet link and future time.
    const isActivePaid = ['CONFIRMED', 'PAYMENT_COMPLETED', 'IN_PROGRESS'].includes(status);
    const canJoin = notEnded && !!b.googleMeetLink && isActivePaid;
    // The teacher adds their own link (Zoom, Meet, Teams…) when there's none,
    // e.g. Google Calendar isn't connected, or replaces the one there is.
    const canSetLink = !isStudent && !preview && notEnded && isActivePaid;
    const missingLink = notEnded && isActivePaid && !b.googleMeetLink;
    const cancellationCutoff = start ? new Date(start.getTime() - 60 * 60 * 1000) : null;
    const canCancel = isFuture
      && !!cancellationCutoff
      && cancellationCutoff.getTime() > Date.now()
      && !preview
      && (
        // The student can back out of a pending booking too (full refund, no fee);
        // the teacher uses accept/decline for those instead of a plain cancel.
        (isStudent && ['CONFIRMED', 'PAYMENT_COMPLETED', 'PENDING_PAYMENT', 'PENDING_CONFIRMATION'].includes(status))
        || (!isStudent && ['CONFIRMED', 'PAYMENT_COMPLETED', 'PENDING_PAYMENT'].includes(status))
      );
    // Notes to the other side: any class that's past the request stage and not cancelled.
    // (The server keeps messaging open until a week after the class ends.)
    const canMessage = !preview && !isPendingConfirm && status !== 'CANCELLED'
      && (!end || end.getTime() + 7 * 24 * 60 * 60 * 1000 > Date.now());
    const unread = b.unreadMessages || 0;
    const move = b.pendingReschedule || null;
    const iProposedMove = !!move && move.proposedById === user?.id;
    // One-to-one, paid classes can be moved until an hour before they start.
    const canMove = !preview && !move
      && (b.classType || 'INDIVIDUAL') === 'INDIVIDUAL'
      && ['CONFIRMED', 'PAYMENT_COMPLETED'].includes(status)
      && !!cancellationCutoff && cancellationCutoff.getTime() > Date.now();
    const hasActions = canJoin || canSetLink || canMessage || canMove || canCancel || canRate || canConfirm || canMarkAbsent || canReport || canAnswer || canDecide || canPay;

    return (
      <div key={b.id} className="rounded-2xl border border-border/70 bg-background/40 p-4 transition-colors hover:bg-muted/40">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setToView(b)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setToView(b); } }}
          className="flex cursor-pointer items-start gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          title="View class details"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl gradient-hero text-sm font-semibold text-primary-foreground">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="line-clamp-2 min-w-0 flex-1 break-words font-medium leading-snug">{title}</p>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${statusClasses(b.status)}`}>{statusLabel(b)}</span>
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <User className="h-3 w-3 shrink-0" /> <span className="truncate">{otherName || (isStudent ? 'Teacher' : 'Student')}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><Calendar className="h-3 w-3 shrink-0" />{start ? format(start, 'EEE, MMM d') : '-'}</span>
              <span className="flex items-center gap-1"><Clock className="h-3 w-3 shrink-0" />{start ? format(start, 'h:mm a') : '-'} · {duration || '-'}</span>
              {b.fee !== undefined && b.fee !== null && <span className="font-medium text-foreground">{formatMoney(b.fee, currency)}</span>}
            </div>
          </div>
        </div>

        {hasActions && (
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:justify-end">
            {canDecide && (
              <>
                <Button
                  size="sm"
                  variant="hero"
                  className="h-8"
                  disabled={decidingId === b.id}
                  onClick={() => handleDecision(b, 'accept')}
                >
                  {decidingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-destructive hover:text-destructive"
                  disabled={decidingId === b.id}
                  onClick={() => { setDeclineReason(''); setToDecline(b); }}
                >
                  <XCircle className="h-3.5 w-3.5" /> Decline
                </Button>
              </>
            )}
            {canPay && (
              <Button
                size="sm"
                variant="hero"
                className="h-8"
                disabled={payingId === b.id}
                onClick={() => handlePay(b)}
              >
                {payingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
                Pay {formatMoney(Number(b.fee ?? 0), currency)}
              </Button>
            )}
            {canJoin && (
              <Button size="sm" variant="hero" className="h-8" onClick={() => handleJoin(b.googleMeetLink)}>
                <Video className="h-3.5 w-3.5" /> Join
              </Button>
            )}
            {canSetLink && (
              b.googleMeetLink ? (
                <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => openLinkDialog(b)}>
                  <Link2 className="h-3.5 w-3.5" /> Edit link
                </Button>
              ) : (
                <Button size="sm" variant="hero" className="h-8" onClick={() => openLinkDialog(b)}>
                  <Link2 className="h-3.5 w-3.5" /> Add class link
                </Button>
              )
            )}
            {canMessage && (
              <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => setToView(b)}>
                <MessageSquare className="h-3.5 w-3.5" /> Message
                {unread > 0 && (
                  <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground" aria-label={`${unread} unread`}>
                    {unread}
                  </span>
                )}
              </Button>
            )}
            {canMove && (
              <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => openMoveDialog(b)}>
                <CalendarClock className="h-3.5 w-3.5" /> Move class
              </Button>
            )}
            {canCancel && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-destructive hover:text-destructive"
                onClick={() => setToCancel(b)}
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel
              </Button>
            )}
            {canRate && (b.review ? (
              <button
                type="button"
                onClick={() => setToRate(b)}
                className="rounded-md p-1 hover:bg-muted"
                title="Edit your review"
              >
                <Stars value={b.review.rating} className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Button size="sm" variant="outline" className="h-8" onClick={() => setToRate(b)}>
                <Star className="h-3.5 w-3.5" /> Rate
              </Button>
            ))}
            {canConfirm && (
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                disabled={confirmingId === b.id}
                onClick={() => handleConfirm(b)}
              >
                {confirmingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                It happened
              </Button>
            )}
            {canMarkAbsent && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-muted-foreground"
                onClick={() => setToMarkAbsent(b)}
              >
                <UserX className="h-3.5 w-3.5" />
                Student didn&apos;t show
              </Button>
            )}
            {canReport && (
              <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => setToReport(b)}>
                <Flag className="h-3.5 w-3.5" /> Report a problem
              </Button>
            )}
            {canAnswer && (
              <Button size="sm" variant="outline" className="h-8" onClick={() => setToAnswer(b)}>
                <MessageSquareReply className="h-3.5 w-3.5" /> {b.dispute?.teacherResponse ? 'Edit your side' : 'Add your side'}
              </Button>
            )}
          </div>
        )}
        {!preview && move && (
          <div className="mt-3 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs">
            <p className="text-foreground">
              {iProposedMove
                ? <>You asked to move this class to <span className="font-medium">{format(new Date(move.newStartTime), 'EEE, MMM d · h:mm a')}</span>. Waiting for {isStudent ? 'the teacher' : 'the student'} to answer.</>
                : <>{otherName || (isStudent ? 'The teacher' : 'The student')} asked to move this class to <span className="font-medium">{format(new Date(move.newStartTime), 'EEE, MMM d · h:mm a')}</span>.</>}
            </p>
            {move.note && <p className="mt-1 whitespace-pre-line text-muted-foreground">“{move.note}”</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {iProposedMove ? (
                <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" disabled={answeringId === move.id} onClick={() => handleAnswerMove(move.id, 'withdraw')}>
                  Withdraw request
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="hero" className="h-7" disabled={answeringId === move.id} onClick={() => handleAnswerMove(move.id, 'accept')}>
                    {answeringId === move.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                    Accept new time
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" disabled={answeringId === move.id} onClick={() => handleAnswerMove(move.id, 'decline')}>
                    Keep current time
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
        {!preview && missingLink && (
          <p className="mt-2 text-xs text-muted-foreground">
            {isStudent
              ? 'Your teacher hasn’t added the class link yet. You’ll get a notification, and a Join button appears here, as soon as they do.'
              : 'This class has no meeting link yet. Add your Zoom, Google Meet or Teams link so the student can join.'}
          </p>
        )}
        {!preview && isPendingConfirm && (
          <p className="mt-2 text-xs text-muted-foreground">
            {isStudent
              ? 'Waiting for the teacher to accept your request. Nothing is charged yet — once they accept, pay here to confirm the class.'
              : 'This student wants to take this class. Accept to hold it for them to pay, or decline to free the slot. No money moves until they pay.'}
          </p>
        )}
        {!preview && isAwaitingPayment && (
          <p className="mt-2 text-xs text-muted-foreground">
            {isStudent
              ? 'The teacher accepted your request. Pay to confirm the class — your seat is held until then, and until the class starts at the latest.'
              : 'You accepted this request. It’s confirmed and added to your schedule once the student pays.'}
          </p>
        )}
        {!preview && !b.dispute && !b.settlementOutcome && (!isStudent && b.teacherMarkedAbsent) && (
          <p className="mt-2 text-xs text-muted-foreground">
            You reported the student didn&apos;t show. If they don&apos;t contest within the window, this class won&apos;t be paid.
          </p>
        )}
        {!preview && !b.dispute && !(!isStudent && b.teacherMarkedAbsent) && (canConfirm || canMarkAbsent || (iConfirmed && !otherConfirmed)) && (
          <p className="mt-2 text-xs text-muted-foreground">
            {iConfirmed && !otherConfirmed
              ? isStudent
                ? 'You confirmed this class went ahead — nothing more to do. The teacher is paid when the report window closes, unless a problem is reported.'
                : 'You confirmed this class went ahead — nothing more to do. You’re paid when the report window closes, unless a problem is reported.'
              : isStudent
                ? (b.teacherMarkedAbsent
                    ? 'Your teacher marked you as not attending. If that is wrong, confirm the class or report a problem to contest within 24 hours.'
                    : 'Confirm if the class went ahead, or report a problem if the teacher did not show. You have up to 24 hours after the class.')
                : 'Confirm if the class went ahead, or mark the student as a no-show if they did not join. You have 24 hours.'}
          </p>
        )}
        {b.dispute && !preview && <DisputeSummary dispute={b.dispute} viewer={isStudent ? 'student' : 'teacher'} />}
      </div>
    );
  };

  const EmptyIcon = activeView.emptyIcon;

  return (
    <section className="overflow-hidden rounded-[1.5rem] border border-border/70 bg-card/80 shadow-card backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-5 sm:px-6">
        <h2 className="type-section min-w-0">
          {preview ? 'Upcoming' : 'My'} <span className="font-serif font-semibold">classes</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={fetchBookings} disabled={loading} aria-label="Refresh classes">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {preview && onViewAll && items.length > 0 && (
            <Button variant="ghost" size="sm" className="text-primary" onClick={onViewAll}>
              View all
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          )}
          {!preview && items.length > PREVIEW_COUNT && (
            <Button variant="ghost" size="sm" className="text-primary" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show less' : 'View all'}
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Status filters */}
      {!preview && (
        <div className="flex gap-1 overflow-x-auto border-b border-border/60 px-4 py-3 [scrollbar-width:none] sm:gap-1.5 sm:px-6">
          {VIEWS.map((v) => {
            const active = v.id === view;
            const count = countFor(v.statuses);
            return (
              <button
                key={v.id}
                onClick={() => { setView(v.id); setShowAll(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-4 sm:text-sm ${active
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  }`}
              >
                {v.label}
                <span className={`rounded-full px-1.5 text-[11px] ${active ? 'bg-primary-foreground/20' : 'bg-muted'}`}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="p-4 sm:p-6">
        {loading && items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <div className="py-8 text-center">
            <EmptyIcon className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">{activeView.emptyText}</p>
          </div>
        ) : (
          <div className="space-y-3">{visible.map(renderBookingCard)}</div>
        )}
      </div>

      <RateClassDialog
        bookingId={toRate?.id ?? null}
        teacherName={`${toRate?.teacher?.firstName || ''} ${toRate?.teacher?.lastName || ''}`.trim()}
        classTitle={toRate?.inquiry?.post?.title || toRate?.inquiry?.post?.subject || 'Class'}
        existing={toRate?.review}
        onOpenChange={(o) => { if (!o) setToRate(null); }}
        onSaved={(id, review) => setBookings((prev) => prev.map((x) => (x.id === id ? { ...x, review } : x)))}
      />

      <ReportProblemDialog
        bookingId={toReport?.id ?? null}
        classTitle={toReport?.inquiry?.post?.title || toReport?.inquiry?.post?.subject || 'Class'}
        onOpenChange={(o) => { if (!o) setToReport(null); }}
        onReported={() => fetchBookings()}
      />

      <DisputeResponseDialog
        bookingId={toAnswer?.id ?? null}
        dispute={toAnswer?.dispute}
        onOpenChange={(o) => { if (!o) setToAnswer(null); }}
        onSaved={(id, teacherResponse, teacherResponseEvidence) =>
          setBookings((prev) => prev.map((x) => (x.id === id && x.dispute ? { ...x, dispute: { ...x.dispute, teacherResponse, teacherResponseEvidence } } : x)))
        }
      />

      <ReportNoShowDialog
        bookingId={toMarkAbsent?.id ?? null}
        classTitle={toMarkAbsent?.inquiry?.post?.title || toMarkAbsent?.inquiry?.post?.subject || 'Class'}
        studentName={`${toMarkAbsent?.student?.firstName || ''} ${toMarkAbsent?.student?.lastName || ''}`.trim()}
        onOpenChange={(o) => { if (!o) setToMarkAbsent(null); }}
        onReported={() => fetchBookings()}
      />

      <BookingDetailsDialog
        booking={toView}
        viewer={isStudent ? 'student' : 'teacher'}
        onOpenChange={(o) => { if (!o) setToView(null); }}
        onMessagesRead={markMessagesRead}
      />

      <AlertDialog open={!!toMove} onOpenChange={(o) => { if (!o && !moving) setToMove(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move this class</AlertDialogTitle>
            <AlertDialogDescription>
              Pick a new start time. The class keeps its length, and {isStudent ? 'the teacher' : 'the student'} has to accept the change. Nothing is charged either way.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); handleProposeMove(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="move-date" className="text-sm font-medium">Date</label>
                <Input id="move-date" type="date" value={moveDate} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setMoveDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="move-time" className="text-sm font-medium">Start time</label>
                <Input id="move-time" type="time" value={moveTime} onChange={(e) => setMoveTime(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="move-note" className="text-sm font-medium">Note (optional)</label>
              <textarea
                id="move-note"
                value={moveNote}
                onChange={(e) => setMoveNote(e.target.value)}
                placeholder="Why you'd like to move it"
                rows={2}
                maxLength={500}
                className="w-full resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
              />
            </div>
          </form>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={moving}>Back</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleProposeMove(); }} disabled={moving || !moveDate || !moveTime}>
              {moving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send request
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toLink} onOpenChange={(o) => { if (!o && !savingLink) { setToLink(null); setLinkValue(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{toLink?.googleMeetLink ? 'Change the class link' : 'Add a class link'}</AlertDialogTitle>
            <AlertDialogDescription>
              Paste the meeting link for this class (Zoom, Google Meet, Microsoft Teams or similar). Your student is notified and joins from My classes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form
            onSubmit={(e) => { e.preventDefault(); handleSaveLink(); }}
            className="space-y-1.5"
          >
            <label htmlFor="class-link" className="text-sm font-medium">Meeting link</label>
            <Input
              id="class-link"
              type="text"
              inputMode="url"
              autoComplete="off"
              value={linkValue}
              onChange={(e) => setLinkValue(e.target.value)}
              placeholder="https://zoom.us/j/123456789"
              maxLength={500}
              autoFocus
            />
          </form>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={savingLink}>Back</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleSaveLink(); }}
              disabled={savingLink || !linkValue.trim()}
            >
              {savingLink && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toDecline} onOpenChange={(o) => { if (!o && decidingId !== toDecline?.id) { setToDecline(null); setDeclineReason(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Decline this request?</AlertDialogTitle>
            <AlertDialogDescription>
              The time slot is freed up and the student is told. Nothing was charged, so there is nothing to refund.
              You can add a reason (optional) — the student will see it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <textarea
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="Reason for declining (optional)"
            rows={3}
            className="w-full resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={decidingId === toDecline?.id}>Back</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); if (toDecline) handleDecision(toDecline, 'decline', declineReason); }}
              disabled={decidingId === toDecline?.id}
            >
              {decidingId === toDecline?.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Decline request
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toCancel} onOpenChange={(o) => { if (!o && !cancelling) { setToCancel(null); setCancelReason(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this class?</AlertDialogTitle>
            <AlertDialogDescription>
              The time slot is freed up straight away
              {toCancel && ['PENDING_CONFIRMATION', 'PENDING_PAYMENT'].includes((toCancel.status || '').toUpperCase())
                ? '. Nothing has been charged for this class, so there is nothing to refund.'
                : user?.role === 'STUDENT'
                  ? `. A 10% cancellation fee (${toCancel?.fee != null ? formatMoney(Number(toCancel.fee) * 0.1, currency) : '10%'}) is kept, and the remaining amount goes back to your wallet.`
                  : `. The student is refunded in full, and a 10% cancellation fee (${toCancel?.fee != null ? formatMoney(Number(toCancel.fee) * 0.1, currency) : '10%'}) is deducted from your wallet.`}
              {' '}Let {user?.role === 'STUDENT' ? 'the teacher' : 'the student'} know why — a reason is required.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancelling"
            rows={3}
            className="w-full resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Keep the class</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleCancel(); }}
              disabled={cancelling || !cancelReason.trim()}
            >
              {cancelling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Cancel class
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};

export default MyClasses;
