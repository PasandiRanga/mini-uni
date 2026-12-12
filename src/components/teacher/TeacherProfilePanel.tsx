'use client';

import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BadgeCheck, GraduationCap, Star, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";

type TeacherDetail = {
  id: string;
  firstName: string;
  lastName: string;
  subjects?: string[];
  rating?: number | null;
  reviewCount?: number;
  verified?: boolean;
  bio?: string | null;
  background?: string[];
  completedClasses?: number;
};

type Review = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  author: string;
  subject: string | null;
};

const StatTile = ({ icon: Icon, label, value, accent }: { icon: React.ElementType; label: string; value: React.ReactNode; accent?: string }) => (
  <div className="rounded-xl border border-border/70 bg-background/50 p-3">
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Icon className={`h-3.5 w-3.5 ${accent || ""}`} /> {label}
    </div>
    <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
  </div>
);

const TeacherProfilePanel: React.FC<{
  teacherId: string | null;
  teacherName?: string;
  onOpenChange: (open: boolean) => void;
}> = ({ teacherId, teacherName, onOpenChange }) => {
  const [data, setData] = useState<TeacherDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teacherId) return;
    let active = true;
    setData(null);
    setReviews([]);
    setError(null);
    setLoading(true);
    (async () => {
      try {
        const [detailRes, reviewRes] = await Promise.all([
          fetch(`/api/teachers/${teacherId}`),
          fetch(`/api/teachers/${teacherId}/reviews`),
        ]);
        if (!active) return;
        if (!detailRes.ok) {
          setError(detailRes.status === 404 ? "This teacher's profile isn't available." : "Couldn't load this teacher");
        } else {
          setData(await detailRes.json());
        }
        if (reviewRes.ok) setReviews(await reviewRes.json());
      } catch {
        if (active) setError("Couldn't load this teacher");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [teacherId]);

  const name = data ? `${data.firstName} ${data.lastName}`.trim() : teacherName || "Teacher";

  return (
    <Sheet open={!!teacherId} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:w-1/2 sm:max-w-none">
        <SheetHeader className="space-y-1 text-left">
          <SheetTitle className="flex items-center gap-2 pr-8">
            {name}
            {data?.verified && <BadgeCheck className="h-5 w-5 shrink-0 text-primary" />}
          </SheetTitle>
          <SheetDescription>Teacher profile</SheetDescription>
        </SheetHeader>

        {loading && <p className="py-6 text-sm text-muted-foreground">Loading…</p>}
        {error && !loading && <p className="py-6 text-sm text-muted-foreground">{error}</p>}

        {data && !loading && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-2 gap-2.5">
              <StatTile
                icon={Star}
                label="Rating"
                value={data.rating ? `${data.rating.toFixed(1)}${data.reviewCount ? ` (${data.reviewCount})` : ""}` : "New"}
                accent="text-amber-500"
              />
              <StatTile icon={CheckCircle2} label="Classes done" value={data.completedClasses ?? 0} accent="text-green-600" />
            </div>

            {data.bio && (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{data.bio}</p>
            )}

            {data.background && data.background.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Background</p>
                <ul className="space-y-1">
                  {data.background.map((line, i) => (
                    <li key={i} className="text-sm text-foreground/80">{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {data.subjects && data.subjects.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <GraduationCap className="h-3.5 w-3.5" /> Subjects
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.subjects.map((s) => (
                    <span key={s} className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground">{s}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Reviews {reviews.length > 0 && `(${reviews.length})`}
              </p>
              {reviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">No reviews yet.</p>
              ) : (
                <ul className="space-y-2">
                  {reviews.map((r) => (
                    <li key={r.id} className="rounded-xl border border-border/70 bg-background/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 text-sm font-medium">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {r.rating.toFixed(1)}
                        </span>
                        <span className="text-xs text-muted-foreground">{format(new Date(r.createdAt), "MMM d, yyyy")}</span>
                      </div>
                      {r.comment && <p className="mt-1.5 text-sm text-foreground/80">{r.comment}</p>}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {r.author}{r.subject ? ` · ${r.subject}` : ""}
                      </p>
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

export default TeacherProfilePanel;
