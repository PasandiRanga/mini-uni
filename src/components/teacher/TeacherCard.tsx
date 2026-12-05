'use client';
import { Button } from "@/components/ui/button";
import { RatingBadge } from "@/components/reviews/StarRating";
import { formatMoneyCompact } from "@/lib/currency";
import { BadgeCheck } from "lucide-react";
import type { Teacher } from "@/hooks/useTeachers";

/**
 * One teacher in the directory grid: avatar, name, the subjects and level they
 * teach, and a stat row (rating, open classes, starting price), with a link
 * through to the full profile. Shared by Explore and Find Teachers.
 */
export function TeacherCard({ teacher: t, onView }: { teacher: Teacher; onView: () => void }) {
  const initials = `${(t.firstName || "").charAt(0)}${(t.lastName || "").charAt(0)}`;
  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-[1.5rem] border border-border/70 bg-card shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-elevated">
      {/* Header: avatar over a soft brand band */}
      <div className="relative px-6 pb-5 pt-6">
        <div className="absolute inset-x-0 top-0 h-16 gradient-hero opacity-[0.07]" aria-hidden />
        <div className="relative flex items-start gap-4">
          <button
            type="button"
            onClick={onView}
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl gradient-hero text-2xl font-bold text-primary-foreground shadow-soft ring-4 ring-card"
            aria-label={`View ${t.firstName} ${t.lastName}`}
          >
            {initials}
          </button>
          <div className="min-w-0 pt-1">
            <button
              type="button"
              onClick={onView}
              className="flex max-w-full items-center gap-1.5 truncate text-left text-lg font-bold transition-colors hover:text-primary"
            >
              <span className="truncate">{t.firstName} {t.lastName}</span>
              {t.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-primary" />}
            </button>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t.openClasses ? `${t.openClasses} class${t.openClasses === 1 ? "" : "es"} open` : "No classes open right now"}
              {(t.levels?.length ?? 0) > 0 && ` · ${t.levels!.join(", ")}`}
            </p>
          </div>
        </div>

        {/* Subjects */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {(t.subjects || []).slice(0, 3).map((s) => (
            <span key={s} className="rounded-full bg-primary/[0.08] px-2.5 py-0.5 text-xs font-medium text-primary">{s}</span>
          ))}
          {(t.subjects?.length ?? 0) === 0 && (
            <span className="text-xs text-muted-foreground">Subjects shown once classes are posted</span>
          )}
        </div>
      </div>

      {/* Stat tiles */}
      <div className="mt-auto grid grid-cols-2 gap-px border-t border-border/70 bg-border/70">
        <div className="flex flex-col items-center gap-0.5 bg-card px-4 py-3">
          <RatingBadge rating={t.rating} count={t.reviewCount} />
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Rating</span>
        </div>
        <div className="flex flex-col items-center gap-0.5 bg-card px-4 py-3">
          <span className="font-bold text-foreground">{t.startingPrice != null ? formatMoneyCompact(t.startingPrice, t.currency) : "—"}</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">From / class</span>
        </div>
      </div>

      <div className="border-t border-border/70 p-4">
        <Button className="w-full" onClick={onView}>View profile</Button>
      </div>
    </div>
  );
}
