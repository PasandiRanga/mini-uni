'use client';

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

/** Bookings that still block a re-request: a cancelled/finished one doesn't. */
const DEAD = new Set(["CANCELLED", "COMPLETED", "DISPUTED"]);

/** "Requested" while it waits on the teacher, "Booked" once it's live. */
export function bookedLabel(status: string): string {
  return (status || "").toUpperCase() === "PENDING_CONFIRMATION" ? "Requested" : "Booked";
}

/**
 * For a student: the teacher posts they've already requested or booked, so the
 * "Request class" button can show the status instead of letting them book the
 * same class twice. Mirrors the server guard in POST /api/bookings/direct.
 */
export function useMyBookedPosts() {
  const { user } = useAuth();
  const isStudent = user?.role === "STUDENT";
  const [byPost, setByPost] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!isStudent || !user?.id) return;
    let active = true;
    fetch(`/api/bookings/student/${user.id}/upcoming?scope=all`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { status?: string; inquiry?: { postId?: string } }[]) => {
        if (!active || !Array.isArray(list)) return;
        const m = new Map<string, string>();
        for (const b of list) {
          const status = (b.status || "").toUpperCase();
          const postId = b.inquiry?.postId;
          if (!postId || DEAD.has(status) || m.has(postId)) continue;
          m.set(postId, status);
        }
        setByPost(m);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isStudent, user?.id]);

  const markBooked = useCallback((postId: string, status = "PENDING_CONFIRMATION") => {
    setByPost((prev) => {
      if (prev.has(postId)) return prev;
      return new Map(prev).set(postId, status);
    });
  }, []);

  return {
    bookingStatusFor: (postId: string) => byPost.get(postId) ?? null,
    hasBooked: (postId: string) => byPost.has(postId),
    markBooked,
  };
}
