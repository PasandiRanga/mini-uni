'use client';
import { GraduationCap, ArrowRight } from "lucide-react";
import type { Student } from "@/hooks/useStudents";

/**
 * One student in the directory grid: avatar, name, the level and subjects they're
 * after, and a stat row (open requests, classes taken). The whole card opens the
 * full profile. Students aren't rated.
 */
export function StudentCard({ student: s, onView }: { student: Student; onView: () => void }) {
  const initials = `${(s.firstName || "").charAt(0)}${(s.lastName || "").charAt(0)}`;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onView}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onView(); } }}
      className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-[1.5rem] border border-border/70 bg-card shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <div className="relative px-6 pb-5 pt-6">
        <div className="absolute inset-x-0 top-0 h-16 gradient-hero opacity-[0.07]" aria-hidden />
        <div className="relative flex items-start gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl gradient-hero text-2xl font-bold text-primary-foreground shadow-soft ring-4 ring-card">
            {initials}
          </span>
          <div className="min-w-0 pt-1">
            <p className="truncate text-lg font-bold transition-colors group-hover:text-primary">
              {s.firstName} {s.lastName}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <GraduationCap className="h-3.5 w-3.5" />
              {s.grade ? s.grade : "Student"}
            </p>
          </div>
        </div>

        {/* Subjects of interest */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {(s.interests || []).slice(0, 3).map((i) => (
            <span key={i} className="rounded-full bg-primary/[0.08] px-2.5 py-0.5 text-xs font-medium text-primary">{i}</span>
          ))}
          {(s.interests?.length ?? 0) === 0 && (
            <span className="text-xs text-muted-foreground">No subjects listed yet</span>
          )}
        </div>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 gap-px border-t border-border/70 bg-border/70">
        <div className="flex flex-col items-center gap-0.5 bg-card px-4 py-3">
          <span className="font-bold text-foreground">{s.openRequests ?? 0}</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Open requests</span>
        </div>
        <div className="flex flex-col items-center gap-0.5 bg-card px-4 py-3">
          <span className="font-bold text-foreground">{s.classesTaken ?? 0}</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Classes taken</span>
        </div>
      </div>

      <div className="flex items-center justify-end border-t border-border/70 px-6 py-3">
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
          View profile
          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
        </span>
      </div>
    </div>
  );
}
