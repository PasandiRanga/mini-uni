'use client';
import { RatingBadge } from "@/components/reviews/StarRating";
import { BadgeCheck, ArrowRight } from "lucide-react";
import type { Teacher } from "@/hooks/useTeachers";

/**
 * One teacher in the directory grid, kept deliberately simple: avatar, name and
 * rating. The whole card opens the full profile. Shared by Explore and Find
 * Teachers.
 */
export function TeacherCard({ teacher: t, onView }: { teacher: Teacher; onView: () => void }) {
  const initials = `${(t.firstName || "").charAt(0)}${(t.lastName || "").charAt(0)}`;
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
          <p className="flex items-center gap-1.5 text-lg font-bold transition-colors group-hover:text-primary">
            <span className="truncate">{t.firstName} {t.lastName}</span>
            {t.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-primary" />}
          </p>
          <span className="mt-1 flex items-center gap-1.5">
            <RatingBadge rating={t.rating} count={t.reviewCount} />
            <span className="text-xs text-muted-foreground">Rating</span>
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
