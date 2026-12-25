'use client';

import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow, format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatMoney } from "@/lib/currency";
import { Inbox, Loader2, MessageSquare, RefreshCw, Send, X, Check, Calendar, Clock } from "lucide-react";

interface Booking {
  id: string;
  status?: string;
  classType?: string;
  fee?: number | string | null;
  cancellationReason?: string | null;
  timeSlot?: { startTime?: string; endTime?: string } | null;
}

interface Inquiry {
  id: string;
  message?: string;
  status?: string;
  createdAt: string;
  sender?: { firstName?: string; lastName?: string };
  receiver?: { firstName?: string; lastName?: string };
  post?: { id?: string; title?: string; subject?: string; type?: string };
  booking?: Booking | null;
}

type Box = "received" | "sent";

const statusClasses = (status?: string) => {
  switch ((status || "").toUpperCase()) {
    case "ACCEPTED": return "bg-success/10 text-success";
    case "REJECTED": case "CANCELLED": return "bg-destructive/10 text-destructive";
    case "RESPONDED": return "bg-accent/10 text-accent";
    default: return "bg-warning/10 text-warning"; // PENDING
  }
};

/** Plain-language status, from the teacher's side. */
const statusLabel = (status: string, box: Box) => {
  switch (status) {
    case "ACCEPTED": return box === "sent" ? "Student interested" : "Accepted";
    case "REJECTED": return "Declined";
    case "CANCELLED": return "Withdrawn";
    case "RESPONDED": return "Replied";
    default: return box === "sent" ? "Awaiting reply" : "New";
  }
};

const nameOf = (p?: { firstName?: string; lastName?: string }) =>
  `${p?.firstName || ""} ${p?.lastName || ""}`.trim() || "Student";

const TeacherInquiries = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [box, setBox] = useState<Box>("received");
  const [received, setReceived] = useState<Inquiry[]>([]);
  const [sent, setSent] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchInquiries = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [r, s] = await Promise.all([
        fetch(`/api/inquiries/teacher/${user.id}`),
        fetch(`/api/inquiries/teacher/${user.id}?box=sent`),
      ]);
      if (r.ok) setReceived(await r.json());
      if (s.ok) setSent(await s.json());
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  const withdraw = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/inquiries/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't withdraw");
      toast({ title: "Response withdrawn" });
      fetchInquiries();
    } catch (err: unknown) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Try again", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  // A student's request to join/book a class from a post: actionable here.
  const isRequest = (inq: Inquiry) => !!inq.booking && inq.post?.type === "TEACHER_OFFERING";

  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const decideRequest = async (inq: Inquiry, action: "accept" | "decline") => {
    if (!inq.booking?.id) return;
    setActingId(inq.id);
    try {
      const res = await fetch(`/api/bookings/${inq.booking.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "decline" ? { reason: reason.trim() || undefined } : {}),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Action failed");
      toast(
        action === "accept"
          ? { title: "Request accepted", description: "The student has been asked to pay. It's confirmed once they do." }
          : { title: "Request declined", description: "The slot is free again. The student wasn't charged." }
      );
      setRejectingId(null);
      setReason("");
      fetchInquiries();
    } catch (err: unknown) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Try again", variant: "destructive" });
    } finally {
      setActingId(null);
    }
  };

  const items = box === "received" ? received : sent;

  return (
    <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-soft">
      <div className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="type-section">
            Your <span className="font-serif font-semibold">inquiries</span>
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Questions about your classes, and your responses to students&apos; requests.
          </p>
        </div>
        <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" onClick={fetchInquiries} disabled={loading} aria-label="Refresh inquiries">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 px-4 pt-5 sm:px-6">
        {([
          { id: "received", label: "Received", icon: Inbox, count: received.length },
          { id: "sent", label: "My responses", icon: Send, count: sent.length },
        ] as const).map((t) => (
          <button
            key={t.id}
            onClick={() => setBox(t.id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm sm:gap-2 sm:px-3.5 font-medium transition-colors ${
              box === t.id ? "border-primary bg-primary/[0.08] text-primary" : "border-border/70 text-muted-foreground hover:bg-muted/60"
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
            {t.count > 0 && <span className="text-xs text-muted-foreground">({t.count})</span>}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-6">
        {loading && items.length === 0 ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center">
            <MessageSquare className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">
              {box === "received"
                ? "No inquiries yet. When students ask about your classes, they'll show up here."
                : "You haven't responded to any requests yet. Find students looking for a teacher in Explore → Students."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((inq) => {
              const person = nameOf(box === "received" ? inq.sender : inq.receiver);
              const initials = person.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase() || "S";
              const status = (inq.status || "PENDING").toUpperCase();
              const req = isRequest(inq);
              const bStatus = (inq.booking?.status || "").toUpperCase();
              const start = inq.booking?.timeSlot?.startTime ? new Date(inq.booking.timeSlot.startTime) : null;
              const reqLabel =
                bStatus === "PENDING_CONFIRMATION" ? "New request"
                  : bStatus === "PENDING_PAYMENT" ? "Accepted · awaiting payment"
                    : bStatus === "CANCELLED" ? (status === "REJECTED" ? "Declined" : "Withdrawn")
                      : "Booked";
              return (
                <div key={inq.id} className="flex items-start gap-4 rounded-2xl border border-border/70 bg-background/40 p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full gradient-hero text-sm font-semibold text-primary-foreground">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{box === "sent" ? `To ${person}` : person}</p>
                      <Badge className={`rounded-full ${statusClasses(status)}`}>{req ? reqLabel : statusLabel(status, box)}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {box === "sent" ? "Request: " : ""}
                      {inq.post?.title || inq.post?.subject || "Class"}
                    </p>
                    {req ? (
                      <p className="mt-1.5 text-sm text-muted-foreground">
                        Wants to {inq.booking?.classType === "GROUP" ? "join" : "book"} this class.
                      </p>
                    ) : inq.message ? (
                      <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{inq.message}</p>
                    ) : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {inq.createdAt ? formatDistanceToNow(new Date(inq.createdAt), { addSuffix: true }) : ""}
                    </p>

                    {/* A class request from a post: its time/price + accept/reject */}
                    {req && (
                      <>
                        {start && (
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
                            <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-primary" />{format(start, "EEE, MMM d")}</span>
                            <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-primary" />{format(start, "h:mm a")}{inq.booking?.timeSlot?.endTime ? `–${format(new Date(inq.booking.timeSlot.endTime), "h:mm a")}` : ""}</span>
                            {inq.booking?.fee != null && <span className="font-semibold">{formatMoney(Number(inq.booking.fee), user?.currency)}</span>}
                          </div>
                        )}

                        {bStatus === "PENDING_CONFIRMATION" && rejectingId !== inq.id && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button size="sm" onClick={() => decideRequest(inq, "accept")} disabled={actingId === inq.id} className="gap-1.5">
                              {actingId === inq.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                              Accept
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => { setRejectingId(inq.id); setReason(""); }} disabled={actingId === inq.id} className="gap-1.5 text-destructive">
                              <X className="h-4 w-4" /> Reject
                            </Button>
                          </div>
                        )}

                        {bStatus === "PENDING_CONFIRMATION" && rejectingId === inq.id && (
                          <div className="mt-3 space-y-2">
                            <textarea
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Reason for declining (optional) — the student will see this."
                              rows={2}
                              className="w-full resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button size="sm" variant="outline" onClick={() => decideRequest(inq, "decline")} disabled={actingId === inq.id} className="gap-1.5 text-destructive">
                                {actingId === inq.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                                Confirm reject
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => { setRejectingId(null); setReason(""); }} disabled={actingId === inq.id}>
                                Back
                              </Button>
                            </div>
                          </div>
                        )}

                        {bStatus === "PENDING_PAYMENT" && (
                          <p className="mt-2 text-sm text-success">Accepted. Waiting for {person} to pay — it&apos;s confirmed on your schedule once they do.</p>
                        )}
                        {["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(bStatus) && (
                          <p className="mt-2 text-sm text-success">Paid and confirmed. Find it in My Classes.</p>
                        )}
                        {bStatus === "CANCELLED" && status === "REJECTED" && inq.booking?.cancellationReason && (
                          <p className="mt-2 text-sm text-muted-foreground">You declined: {inq.booking.cancellationReason}</p>
                        )}
                      </>
                    )}

                    {box === "sent" && status === "ACCEPTED" && (
                      <p className="mt-2 text-sm text-success">
                        {person} is interested. Make sure you have a class with open times. They&apos;ll book it from your profile.
                      </p>
                    )}
                    {box === "sent" && status === "PENDING" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-3 gap-1.5 text-destructive"
                        onClick={() => withdraw(inq.id)}
                        disabled={busyId === inq.id}
                      >
                        {busyId === inq.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                        Withdraw
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export default TeacherInquiries;
