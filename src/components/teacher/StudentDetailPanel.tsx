'use client';

import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GraduationCap, CheckCircle2, XCircle, CalendarClock, Wallet } from "lucide-react";
import { format } from "date-fns";
import { formatMoney } from "@/lib/currency";

type HistoryItem = {
  id: string;
  title: string;
  subject: string | null;
  classType: string | null;
  status: string;
  startTime: string | null;
  fee: number | null;
  earned: number | null;
};

type Detail = {
  student: { id: string; firstName: string; lastName: string; grade: string | null; interests: string[] };
  stats: {
    totalClasses: number;
    completedCount: number;
    cancelledCount: number;
    upcomingCount: number;
    earnings: number;
    subjects: string[];
    types: string[];
    lastClass: string | null;
  };
  upcoming: { id: string; title: string; subject: string | null; startTime: string | null; status: string }[];
  history: HistoryItem[];
};

// Friendly label + colour for each booking status shown in the history list.
const statusMeta = (status: string): { label: string; className: string } => {
  switch (status) {
    case "COMPLETED":
      return { label: "Completed", className: "bg-green-100 text-green-700" };
    case "CANCELLED":
      return { label: "Cancelled", className: "bg-destructive/10 text-destructive" };
    case "DISPUTED":
      return { label: "Reported", className: "bg-amber-100 text-amber-700" };
    case "IN_PROGRESS":
      return { label: "In progress", className: "bg-primary/10 text-primary" };
    case "CONFIRMED":
      return { label: "Confirmed", className: "bg-primary/10 text-primary" };
    case "PENDING_CONFIRMATION":
      return { label: "To confirm", className: "bg-primary/10 text-primary" };
    case "PAYMENT_COMPLETED":
      return { label: "Booked", className: "bg-primary/10 text-primary" };
    default:
      return { label: status.replace(/_/g, " ").toLowerCase(), className: "bg-muted text-muted-foreground" };
  }
};

const ClassRow = ({ c }: { c: HistoryItem }) => {
  const meta = statusMeta(c.status);
  return (
    <li className="rounded-xl border border-border/70 bg-background/50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{c.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {c.subject || "Class"}
            {c.classType ? ` · ${c.classType.toLowerCase()}` : ""}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.className}`}>
          {meta.label}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{c.startTime ? format(new Date(c.startTime), "EEE, MMM d, yyyy · h:mm a") : "Date to be confirmed"}</span>
        {c.status === "COMPLETED" && c.earned != null ? (
          <span className="shrink-0 font-medium text-green-700">+{formatMoney(c.earned)}</span>
        ) : c.fee != null ? (
          <span className="shrink-0">{formatMoney(c.fee)}</span>
        ) : null}
      </div>
    </li>
  );
};

const StatTile = ({ icon: Icon, label, value, accent }: { icon: React.ElementType; label: string; value: React.ReactNode; accent?: string }) => (
  <div className="rounded-xl border border-border/70 bg-background/50 p-3">
    <div className={`flex items-center gap-1.5 text-xs text-muted-foreground`}>
      <Icon className={`h-3.5 w-3.5 ${accent || ""}`} /> {label}
    </div>
    <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
  </div>
);

const StudentDetailPanel: React.FC<{
  studentId: string | null;
  studentName?: string;
  onOpenChange: (open: boolean) => void;
}> = ({ studentId, studentName, onOpenChange }) => {
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    setData(null);
    setError(null);
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(`/api/teachers/students/${studentId}`);
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json?.error || "Couldn't load this student");
        } else {
          setData(json);
        }
      } catch {
        if (active) setError("Couldn't load this student");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [studentId]);

  const name = data ? `${data.student.firstName} ${data.student.lastName}`.trim() : studentName || "Student";

  return (
    <Sheet open={!!studentId} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:w-1/2 sm:max-w-none">
        <SheetHeader className="space-y-1 text-left">
          <SheetTitle className="pr-8">{name}</SheetTitle>
          <SheetDescription>
            {data?.student.grade || "Your history with this student"}
          </SheetDescription>
        </SheetHeader>

        {loading && <p className="py-6 text-sm text-muted-foreground">Loading…</p>}
        {error && !loading && <p className="py-6 text-sm text-muted-foreground">{error}</p>}

        {data && !loading && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-2 gap-2.5">
              <StatTile icon={CheckCircle2} label="Completed" value={data.stats.completedCount} accent="text-green-600" />
              <StatTile icon={CalendarClock} label="Upcoming" value={data.stats.upcomingCount} accent="text-primary" />
              <StatTile icon={XCircle} label="Cancelled" value={data.stats.cancelledCount} accent="text-destructive" />
              <StatTile icon={Wallet} label="Earned" value={formatMoney(data.stats.earnings)} accent="text-primary" />
            </div>

            {(data.stats.subjects.length > 0 || data.student.interests.length > 0) && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <GraduationCap className="h-3.5 w-3.5" /> Subjects
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(data.stats.subjects.length ? data.stats.subjects : data.student.interests).map((s) => (
                    <span key={s} className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground">{s}</span>
                  ))}
                </div>
              </div>
            )}

            {data.stats.lastClass && (
              <p className="text-xs text-muted-foreground">
                Last completed class · {format(new Date(data.stats.lastClass), "EEE, MMM d, yyyy")}
              </p>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Class history {data.history.length > 0 && `(${data.history.length})`}
              </p>
              {data.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No classes with this student yet.</p>
              ) : (
                <ul className="space-y-2">
                  {data.history.map((c) => (
                    <ClassRow key={c.id} c={c} />
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default StudentDetailPanel;
