'use client';

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import Link from "next/link";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatMoney } from "@/lib/currency";
import { CalendarClock, ShieldAlert, Loader2, Check, User, Users } from "lucide-react";

interface Slot {
  id: string;
  startTime: string;
  endTime: string;
  status?: string;
  bookedAs?: ClassType | null;
  _count?: { bookings?: number }; // seats already taken
}
type ClassType = "INDIVIDUAL" | "GROUP";
export interface BookablePost {
  id: string;
  title?: string;
  subject?: string;
  fee?: number | string;
  groupFee?: number | string | null;
  maxStudents?: number | null;
  classTypes?: string[];
  currency?: string;
  user?: { id?: string; firstName?: string; lastName?: string };
  timeSlots?: Slot[];
}

interface BookClassModalProps {
  post: BookablePost | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBooked?: () => void;
}

const TYPE_OPTIONS: { id: ClassType; label: string; hint: string; icon: typeof User }[] = [
  { id: "INDIVIDUAL", label: "Individual", hint: "Just you and the teacher", icon: User },
  { id: "GROUP", label: "Group", hint: "Share the class with other students", icon: Users },
];

const seatsTaken = (s: Slot) => s._count?.bookings ?? 0;

const BookClassModal = ({ post, open, onOpenChange, onBooked }: BookClassModalProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const currency = post?.currency || user?.currency;
  const emailVerified = Boolean(user?.emailVerified);

  // Types the student can pick from (Mass isn't bookable seat-by-seat yet).
  const offered = useMemo<ClassType[]>(() => {
    const types = (post?.classTypes || []).filter((t): t is ClassType => t === "INDIVIDUAL" || t === "GROUP");
    return types.length ? types : ["INDIVIDUAL"];
  }, [post]);
  const [classType, setClassType] = useState<ClassType>("INDIVIDUAL");
  const capacity = Math.max(post?.maxStudents ?? 0, 2);

  const [slotId, setSlotId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Future slots that can still take this type: an individual class needs an
  // empty slot; a group seat needs a slot that is empty or already a group
  // with room left.
  const slots = useMemo(() => {
    const now = Date.now();
    return (post?.timeSlots || [])
      .filter((s) => (s.status ? s.status === "AVAILABLE" : true) && new Date(s.startTime).getTime() > now)
      .filter((s) => {
        const taken = seatsTaken(s);
        if (classType === "INDIVIDUAL") return taken === 0;
        return (taken === 0 || s.bookedAs === "GROUP") && taken < capacity;
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [post, classType, capacity]);

  // Does the class have any upcoming time at all, booked or not? Judged by time
  // only - a fully booked slot turns BOOKED, so filtering on status would hide it
  // and make a full class look like one with no times. This is what tells "fully
  // booked" apart from "nothing scheduled".
  const hasFutureSlots = useMemo(
    () => (post?.timeSlots || []).some((s) => new Date(s.startTime).getTime() > Date.now()),
    [post]
  );

  // Is there an upcoming slot a group seat could still join? Used to nudge an
  // individual booker whose times are all taken toward a shared class.
  const groupSeatOpen = useMemo(() => {
    if (!offered.includes("GROUP")) return false;
    const now = Date.now();
    return (post?.timeSlots || []).some((s) => {
      if (new Date(s.startTime).getTime() <= now) return false;
      const taken = seatsTaken(s);
      return (taken === 0 || s.bookedAs === "GROUP") && taken < capacity;
    });
  }, [post, offered, capacity]);

  useEffect(() => {
    if (open) setClassType(offered[0]);
  }, [open, offered]);

  useEffect(() => {
    if (open) setSlotId(slots[0]?.id ?? null);
  }, [open, slots]);

  if (!post) return null;

  const fee = Number((classType === "GROUP" ? post.groupFee ?? post.fee : post.fee) ?? 0);
  const teacher = `${post.user?.firstName || ""} ${post.user?.lastName || ""}`.trim() || "Teacher";

  // "join" for a shared class, "book" for a one-to-one one.
  const isGroup = classType === "GROUP";
  const requestVerb = isGroup ? "join" : "book";

  const request = async () => {
    if (!slotId) return;
    setBusy(true);
    try {
      // Send the request only — no payment. The teacher accepts first, then the
      // student pays from My Classes to confirm the class.
      const res = await fetch("/api/bookings/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id, timeSlotId: slotId, classType }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "EMAIL_NOT_VERIFIED") throw new Error("Please verify your email before requesting a class.");
        throw new Error(data.error || "Couldn't send this request");
      }

      toast({
        title: "Request sent",
        description: `${teacher} will confirm your request. Once accepted, pay from My Classes to lock in the class.`,
      });
      onOpenChange(false);
      onBooked?.();
    } catch (err: unknown) {
      toast({ title: "Couldn't send request", description: err instanceof Error ? err.message : "Try again", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{post.title || post.subject || "Request a class"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <p className="text-sm text-muted-foreground">
            with <span className="font-medium text-foreground">{teacher}</span>
            {post.subject ? ` · ${post.subject}` : ""}
          </p>

          {/* Individual vs group, when the teacher offers both */}
          {offered.length > 1 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Class type</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {TYPE_OPTIONS.filter((o) => offered.includes(o.id)).map((o) => {
                  const active = o.id === classType;
                  const price = Number((o.id === "GROUP" ? post.groupFee ?? post.fee : post.fee) ?? 0);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setClassType(o.id)}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${active ? "border-primary bg-primary/[0.06]" : "border-border/70 hover:bg-muted/50"}`}
                    >
                      <o.icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{o.label} · {formatMoney(price, currency)}</span>
                        <span className="block text-xs text-muted-foreground">{o.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Slot selection */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-medium"><CalendarClock className="h-4 w-4 text-primary" /> Choose a time</p>
            {slots.length === 0 ? (
              <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/40 p-4 text-sm">
                {hasFutureSlots ? (
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                ) : (
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <div className="space-y-0.5">
                  {!hasFutureSlots ? (
                    <>
                      <p className="font-medium text-foreground">No times scheduled yet</p>
                      <p className="text-muted-foreground">Check back soon — the teacher hasn&apos;t added upcoming availability.</p>
                    </>
                  ) : classType === "INDIVIDUAL" && groupSeatOpen ? (
                    <>
                      <p className="font-medium text-foreground">All one-to-one times are booked</p>
                      <p className="text-muted-foreground">Switch to a group seat above to join a shared class.</p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-foreground">This class is fully booked</p>
                      <p className="text-muted-foreground">Every scheduled time has been taken. Check back later in case a seat frees up.</p>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="max-h-52 space-y-2 overflow-auto pr-1">
                {slots.map((s) => {
                  const active = s.id === slotId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlotId(s.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm transition-colors ${active ? "border-primary bg-primary/[0.06]" : "border-border/70 hover:bg-muted/50"}`}
                    >
                      <span>
                        <span className="font-medium">{format(new Date(s.startTime), "EEE, MMM d")}</span>
                        <span className="text-muted-foreground"> · {format(new Date(s.startTime), "h:mm a")}-{format(new Date(s.endTime), "h:mm a")}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {classType === "GROUP" && (
                          <span className="text-xs text-muted-foreground">{capacity - seatsTaken(s)} of {capacity} seats left</span>
                        )}
                        {active && <Check className="h-4 w-4 text-primary" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Price + how it works */}
          <div className="space-y-1.5 rounded-2xl border border-border/70 bg-muted/30 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Price{offered.length > 1 ? ` (${classType === "GROUP" ? "group seat" : "individual"})` : ""}</span>
              <span className="font-semibold">{formatMoney(fee, currency)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              You pay nothing now. Once {teacher} accepts, pay {formatMoney(fee, currency)} from My Classes to confirm the class.
            </p>
          </div>

          {/* Gates + action */}
          {!emailVerified ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/[0.08] px-4 py-3 text-sm">
              <span className="flex items-center gap-2 text-foreground"><ShieldAlert className="h-4 w-4 text-warning" /> Verify your email to request a class.</span>
              <Button variant="warm" size="sm" asChild><Link href="/verify-email">Verify</Link></Button>
            </div>
          ) : (
            <Button variant="hero" className="w-full" disabled={busy || !slotId} onClick={request}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</> : <>Request to {requestVerb} this class</>}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BookClassModal;
