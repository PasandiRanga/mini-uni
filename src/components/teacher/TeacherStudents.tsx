'use client';

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Users, RefreshCw, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import StudentDetailPanel from "@/components/teacher/StudentDetailPanel";

interface StudentSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  classCount: number;
  completedCount: number;
  subjects: string[];
  types: string[];
  lastClass: string | null;
}

const StudentRow = ({ s, onOpen }: { s: StudentSummary; onOpen: (s: StudentSummary) => void }) => {
  const name = `${s.firstName} ${s.lastName}`.trim();
  const initials = `${s.firstName?.[0] || ""}${s.lastName?.[0] || ""}`.toUpperCase();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(s)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(s); } }}
      className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border/70 bg-background/40 p-3 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-4 sm:p-4"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full gradient-hero text-sm font-semibold text-primary-foreground sm:h-11 sm:w-11">
        {initials || "S"}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {s.subjects.length ? s.subjects.join(", ") : "-"}
        </p>
      </div>
      <div className="shrink-0 pl-2 text-right">
        <p className="flex items-center justify-end gap-1 whitespace-nowrap text-sm font-medium">
          <GraduationCap className="h-3.5 w-3.5 text-primary" />
          {s.classCount} {s.classCount === 1 ? "class" : "classes"}
        </p>
        {/* Hidden on small screens so the name isn't squeezed; full detail lives in the drawer. */}
        <p className="hidden whitespace-nowrap text-xs text-muted-foreground sm:block">
          {s.completedCount} completed
          {s.lastClass ? ` · last ${format(new Date(s.lastClass), "MMM d")}` : ""}
        </p>
      </div>
    </div>
  );
};

const TeacherStudents = () => {
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<StudentSummary | null>(null);

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/teachers/students");
      if (res.ok) setStudents(await res.json());
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  return (
    <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-soft">
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-5 sm:px-6">
        <h2 className="type-section">
          Your <span className="font-serif font-semibold">students</span>
          {students.length > 0 && <span className="ml-2 text-sm font-normal text-muted-foreground">({students.length})</span>}
        </h2>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={fetchStudents} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      <div className="p-4 sm:p-6">
        {loading && students.length === 0 ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : students.length === 0 ? (
          <div className="py-10 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">No students yet. They&apos;ll appear here once you have confirmed or completed classes.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {([
              { key: "INDIVIDUAL", label: "Individual classes" },
              { key: "GROUP", label: "Group classes" },
            ] as const).map(({ key, label }) => {
              const group = students.filter((s) => s.types?.includes(key));
              if (group.length === 0) return null;
              return (
                <div key={key} className="space-y-3">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    {label} <span className="text-muted-foreground/70">({group.length})</span>
                  </p>
                  {group.map((s) => <StudentRow key={s.id} s={s} onOpen={setSelected} />)}
                </div>
              );
            })}
            {/* Fallback for any student whose class type we couldn't read. */}
            {students.every((s) => !s.types?.length) && students.map((s) => <StudentRow key={s.id} s={s} onOpen={setSelected} />)}
          </div>
        )}
      </div>

      <StudentDetailPanel
        studentId={selected?.id ?? null}
        studentName={selected ? `${selected.firstName} ${selected.lastName}`.trim() : undefined}
        onOpenChange={(o) => { if (!o) setSelected(null); }}
      />
    </section>
  );
};

export default TeacherStudents;
