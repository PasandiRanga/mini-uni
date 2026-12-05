'use client';
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarDays, Clock, GraduationCap } from "lucide-react";
import PostDetail, { type DetailPost } from "@/components/post/PostDetail";
import { CLASS_TYPE_LABELS, isPostExpired, slotDateLabel, slotDurationLabel } from "@/components/post/postCardBits";
import { formatMoney } from "@/lib/currency";

type StudentDetail = {
  id: string;
  firstName: string;
  lastName: string;
  grade?: string | null;
  interests?: string[];
  classesTaken?: number;
};

interface StudentProfileProps {
  id?: string;
  /** Rendered inside another layout (e.g. the dashboard): no Navbar/Footer. */
  embedded?: boolean;
}

const StudentProfile: React.FC<StudentProfileProps> = ({ id: propId, embedded = false }) => {
  const params = useParams();
  const id = propId || (params?.id as string);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [posts, setPosts] = useState<DetailPost[]>([]);
  const [detailPost, setDetailPost] = useState<DetailPost | null>(null);
  const router = useRouter();

  const fetchPosts = useCallback(async () => {
    try {
      const res = await fetch(`/api/posts?userId=${id}&type=STUDENT_REQUEST`);
      if (res.ok) setPosts(await res.json());
    } catch (err) {
      console.error(err);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const res = await fetch(`/api/students/${id}`);
        if (res.ok) setStudent(await res.json());
        else if (res.status === 404) setNotFound(true);
      } catch (err) {
        console.error(err);
      }
    })();
    fetchPosts();
  }, [id, fetchPosts]);

  if (notFound) return (
    <div className={embedded ? "" : "min-h-screen bg-background"}>
      {!embedded && <Navbar />}
      <main className={embedded ? "px-1 py-10 text-center" : "container mx-auto px-4 py-16 text-center"}>
        <h1 className="type-title">Student not found</h1>
        <p className="mt-2 text-muted-foreground">This student isn&apos;t available right now.</p>
        <Button className="mt-6" variant="hero" onClick={() => router.push('/explore')}>Back to Explore</Button>
      </main>
      {!embedded && <Footer />}
    </div>
  );

  if (!student) return (
    <div className={embedded ? "" : "min-h-screen bg-background"}>
      {!embedded && <Navbar />}
      <main className={embedded ? "px-1 py-8 text-muted-foreground" : "container mx-auto px-4 py-8 text-muted-foreground"}>Loading…</main>
      {!embedded && <Footer />}
    </div>
  );

  const fullName = `${student.firstName} ${student.lastName}`;
  const interests = student.interests ?? [];

  return (
    <div className={embedded ? "" : "min-h-screen bg-background"}>
      {!embedded && <Navbar />}
      <main className={embedded ? "" : "container mx-auto px-4 pb-20 pt-28"}>
        <div className={embedded ? "space-y-6" : "mx-auto max-w-3xl space-y-6"}>
          {/* Header */}
          <section className="rounded-[2rem] border border-border/70 bg-card/85 p-6 shadow-elevated backdrop-blur-sm sm:p-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl gradient-hero text-2xl font-semibold text-primary-foreground sm:h-24 sm:w-24">
                {student.firstName.charAt(0)}{student.lastName.charAt(0)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="type-title">{fullName}</h1>
                  <Badge variant="secondary" className="gap-1"><GraduationCap className="h-3.5 w-3.5" /> Student</Badge>
                </div>
                {interests.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {interests.map((s) => (
                      <span key={s} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">{s}</span>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                  {student.grade && (
                    <span className="flex items-center gap-1"><GraduationCap className="h-4 w-4 text-primary" /> {student.grade}</span>
                  )}
                  <span>
                    <span className="font-semibold text-foreground">{student.classesTaken ?? 0}</span> {student.classesTaken === 1 ? 'class' : 'classes'} taken
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">{posts.length}</span> {posts.length === 1 ? 'request' : 'requests'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Requests — all of the student's posts, newest first; past ones stay
              listed (marked "Ended") so the profile reads like an activity feed. */}
          <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-card">
            <h2 className="type-section font-medium">Requests <span className="font-normal text-muted-foreground">({posts.length})</span></h2>
            <div className="mt-4 space-y-3">
              {posts.map((p) => {
                const duration = slotDurationLabel(p.timeSlots);
                const date = slotDateLabel(p.timeSlots);
                const ended = isPostExpired(p.timeSlots);
                const budget = (() => {
                  if (!p.syllabus) return null;
                  try {
                    const b = JSON.parse(p.syllabus)?.budget;
                    return b != null && b !== '' ? Number(b) : null;
                  } catch { return null; }
                })();
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setDetailPost(p); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') setDetailPost(p); }}
                    className={`flex cursor-pointer flex-col gap-3 rounded-2xl border border-border/70 bg-background/40 p-4 transition-colors hover:border-primary/30 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between ${ended ? 'opacity-70' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{p.title}</p>
                        {ended && <Badge variant="outline" className="text-[10px] uppercase tracking-wide">Ended</Badge>}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {p.subject && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{p.subject}</span>}
                        {p.grade && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{p.grade}</span>}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {budget != null && <span className="font-semibold text-foreground">Budget {formatMoney(budget, p.currency)} / class</span>}
                        {duration && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{duration}</span>}
                        {date && <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{date}</span>}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                      <BookOpen className="h-3.5 w-3.5" /> View request
                    </span>
                  </div>
                );
              })}
              {posts.length === 0 && <p className="text-sm text-muted-foreground">No requests posted yet.</p>}
            </div>
          </section>
        </div>
      </main>
      {!embedded && <Footer />}

      <Dialog open={!!detailPost} onOpenChange={(o) => !o && setDetailPost(null)}>
        <DialogContent className="max-h-[92vh] max-w-4xl gap-0 overflow-y-auto p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <DialogTitle className="sr-only">{detailPost?.title || "Request details"}</DialogTitle>
          <DialogDescription className="sr-only">Full details for this request.</DialogDescription>
          {detailPost && (
            <PostDetail
              key={detailPost.id}
              postId={detailPost.id}
              initialPost={detailPost}
              onNavigate={() => setDetailPost(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentProfile;
