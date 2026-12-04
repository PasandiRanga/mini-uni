'use client';
import { useEffect, useState } from "react";

export type Teacher = {
  id: string;
  firstName: string;
  lastName: string;
  subjects?: string[];
  rating?: number;
  reviewCount?: number;
  startingPrice?: number;
  currency?: string;
  levels?: string[];
  openClasses?: number;
  verified?: boolean;
  bio?: string;
};

/**
 * The public teacher directory — admin-approved teachers, already ordered by
 * rating by /api/teachers. Subjects, levels and price are derived from each
 * teacher's open classes (see that route). Shared by Explore and Find Teachers
 * so both show the same data and order.
 */
export function useTeachers() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/teachers`);
        if (!res.ok) {
          console.error("Teachers fetch failed", res.status, res.statusText);
          return;
        }
        const json = await res.json();
        const rawList: any[] = Array.isArray(json)
          ? json
          : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.items)
              ? json.items
              : json && typeof json === "object"
                ? [json]
                : [];
        const list: Teacher[] = rawList.map((r: any) => ({
          id: r.id,
          firstName: r.firstName || r.user?.firstName || "",
          lastName: r.lastName || r.user?.lastName || "",
          subjects: r.subjects || r.teacherProfile?.subjects || [],
          levels: r.levels || [],
          openClasses: r.openClasses ?? 0,
          currency: r.currency || undefined,
          rating: r.rating ?? undefined,
          reviewCount: r.reviewCount ?? 0,
          startingPrice: r.startingPrice ?? undefined,
          verified: r.verified === true || r.teacherProfile?.verificationStatus === "APPROVED" || false,
          bio: r.teacherProfile?.bio || r.bio || undefined,
        }));
        if (active) setTeachers(list);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return { teachers, isLoading };
}

/** Lower-cased search text without a trailing "s", so "maths" matches "Mathematics". */
export const teacherSearchTerm = (s: string) => s.trim().toLowerCase().replace(/s$/, "");
