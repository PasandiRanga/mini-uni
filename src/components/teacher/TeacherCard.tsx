'use client';
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RatingBadge } from "@/components/reviews/StarRating";
import { formatMoneyCompact } from "@/lib/currency";
import type { Teacher } from "@/hooks/useTeachers";

/**
 * One teacher in the directory grid: name, subjects, rating and starting price,
 * with a link through to the full profile. Shared by Explore and Find Teachers.
 */
export function TeacherCard({ teacher: t, onView }: { teacher: Teacher; onView: () => void }) {
  const initials = `${(t.firstName || "").charAt(0)}${(t.lastName || "").charAt(0)}`;
  return (
    <div className="flex h-full flex-col rounded-[1.5rem] border border-border/70 bg-card/85 p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-elevated">
      <div className="mb-4 flex flex-1 items-start gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl gradient-hero text-2xl font-bold text-primary-foreground">
          {initials}
        </div>
        <div className="min-w-0">
          <Link href={`/teachers/${t.id}`} className="block truncate text-xl font-bold transition-colors hover:text-primary">
            {t.firstName} {t.lastName}
          </Link>
          <div className="mt-1 flex flex-wrap gap-1">
            {(t.subjects || []).slice(0, 3).map((s) => (
              <span key={s} className="rounded-full bg-muted/50 px-2 py-0.5 text-xs text-muted-foreground">{s}</span>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t.openClasses ? `${t.openClasses} class${t.openClasses === 1 ? "" : "es"} open` : "No classes open right now"}
            {(t.levels?.length ?? 0) > 0 && ` · ${t.levels!.join(", ")}`}
          </p>
        </div>
      </div>

      <div className="mt-auto flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
        <div className="flex items-center gap-4">
          <div className="text-center">
            <RatingBadge rating={t.rating} count={t.reviewCount} />
            <div className="text-[10px] font-medium uppercase text-muted-foreground">Rating</div>
          </div>
          <div className="text-center">
            <div className="font-bold text-foreground">{t.startingPrice != null ? formatMoneyCompact(t.startingPrice, t.currency) : "-"}</div>
            <div className="text-[10px] font-medium uppercase text-muted-foreground">From / class</div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {t.verified && <Badge variant="secondary" className="hidden sm:inline-flex">Verified</Badge>}
          <Button onClick={onView}>View Profile</Button>
        </div>
      </div>
    </div>
  );
}
