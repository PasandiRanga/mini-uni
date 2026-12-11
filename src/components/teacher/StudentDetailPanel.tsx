'use client';

import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GraduationCap, CheckCircle2, XCircle, CalendarClock, Wallet, Calendar } from "lucide-react";
import { format } from "date-fns";
import { formatMoney } from "@/lib/currency";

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
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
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
                Upcoming bookings {data.upcoming.length > 0 && `(${data.upcoming.length})`}
              </p>
              {data.upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">No upcoming classes with this student.</p>
              ) : (
                <ul className="space-y-2">
                  {data.upcoming.map((u) => (
                    <li key={u.id} className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-background/50 p-3 text-sm">
                      <Calendar className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate font-medium">{u.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {u.startTime ? format(new Date(u.startTime), "MMM d · h:mm a") : "TBC"}
                      </span>
                    </li>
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
