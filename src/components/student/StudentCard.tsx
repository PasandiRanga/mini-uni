'use client';
import { GraduationCap, ArrowRight } from "lucide-react";
import type { Student } from "@/hooks/useStudents";

/**
 * One student in the directory grid, kept deliberately simple to match the
 * teacher card: avatar, name and the level they study at. The whole card opens
 * the full profile. Students aren't rated.
 */
export function StudentCard({ student: s, onView }: { student: Student; onView: () => void }) {
  const initials = `${(s.firstName || "").charAt(0)}${(s.lastName || "").charAt(0)}`;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onView}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onView(); } }}
      className="group flex h-full cursor-pointer flex-col rounded-[1.5rem] border border-border/70 bg-card p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <div className="flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl gradient-hero text-xl font-bold text-primary-foreground shadow-soft">
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold transition-colors group-hover:text-primary">
            {s.firstName} {s.lastName}
          </p>
          <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <GraduationCap className="h-4 w-4 text-primary" />
            {s.grade ? s.grade : "Student"}
          </span>
        </div>
      </div>

      <span className="mt-4 inline-flex items-center gap-1 self-end text-sm font-medium text-primary">
        View profile
        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
      </span>
    </div>
  );
}
