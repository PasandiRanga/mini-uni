'use client';
import { useEffect, useState } from "react";

export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  grade?: string | null;
  interests?: string[];
  openRequests?: number;
  classesTaken?: number;
};

/**
 * The public student directory — active students, ordered by how active they
 * are (open requests, then completed classes) by /api/students. Shared by
 * Explore's Students tab.
 */
export function useStudents() {
  const [students, setStudents] = useState<Student[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/students`);
        if (!res.ok) {
          console.error("Students fetch failed", res.status, res.statusText);
          return;
        }
        const json = await res.json();
        const list: Student[] = Array.isArray(json) ? json : [];
        if (active) setStudents(list);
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

  return { students, isLoading };
}
