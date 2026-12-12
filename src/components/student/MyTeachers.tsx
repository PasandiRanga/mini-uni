'use client';
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GraduationCap } from "lucide-react";
import { useTeacherProfile } from "@/contexts/TeacherProfileContext";

export type MyTeacher = {
  id: string;
  firstName: string;
  lastName: string;
  subjects: string[];
  classCount: number;
};

/**
 * The student's own teachers — everyone they've booked a class with — each
 * linking to that teacher's profile. Reached from the overview "Your teachers"
 * card's View All, or the sidebar.
 */
export default function MyTeachers({ teachers, loading }: { teachers: MyTeacher[]; loading?: boolean }) {
  const { openTeacherProfile } = useTeacherProfile();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="type-title">
          My <span className="font-serif italic font-semibold">teachers</span>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Teachers you&apos;ve taken classes with.</p>
      </div>

      {loading && teachers.length === 0 && (
        <p className="text-sm text-muted-foreground">Loading your teachers…</p>
      )}

      {!loading && teachers.length === 0 && (
        <div className="rounded-[1.5rem] border border-border/70 bg-card/80 p-10 text-center shadow-card">
          <GraduationCap className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">You haven&apos;t taken any classes yet.</p>
          <Button variant="hero" className="mt-4" asChild>
            <Link href="/teachers">Find a teacher</Link>
          </Button>
        </div>
      )}

      {teachers.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {teachers.map((t) => (
            <div key={t.id} className="flex h-full flex-col rounded-[1.5rem] border border-border/70 bg-card/85 p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-elevated">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl gradient-hero text-lg font-bold text-primary-foreground">
                  {(t.firstName || "T").charAt(0)}{(t.lastName || "").charAt(0)}
                </div>
                <span className="shrink-0 rounded-full bg-muted/60 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {t.classCount} class{t.classCount === 1 ? "" : "es"}
                </span>
              </div>

              {/* Name on its own full-width line so it never truncates. */}
              <button
                type="button"
                onClick={() => openTeacherProfile(t.id, `${t.firstName} ${t.lastName}`.trim())}
                className="text-left text-lg font-bold leading-snug transition-colors hover:text-primary"
              >
                {t.firstName} {t.lastName}
              </button>

              <div className="mt-3 mb-4 flex flex-wrap gap-1.5">
                {t.subjects.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No subjects yet</span>
                ) : (
                  t.subjects.map((s) => (
                    <span key={s} className="rounded-full bg-muted/50 px-2.5 py-0.5 text-xs text-muted-foreground">{s}</span>
                  ))
                )}
              </div>

              <Button variant="outline" className="mt-auto w-full" onClick={() => openTeacherProfile(t.id, `${t.firstName} ${t.lastName}`.trim())}>
                View profile
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
