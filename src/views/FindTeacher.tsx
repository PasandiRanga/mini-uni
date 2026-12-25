'use client';
import React, { useEffect, useMemo, useState } from "react";
import { formatMoneyCompact } from "@/lib/currency";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useRouter } from "next/navigation";
import { useTeacherProfile } from "@/contexts/TeacherProfileContext";
import { useAuth } from "@/contexts/AuthContext";
import Footer from "@/components/layout/Footer";
import DashboardLayout from "@/components/layout/DashboardLayout";
import Navbar from "@/components/layout/Navbar";
import { RatingBadge } from "@/components/reviews/StarRating";
import { SuggestInput } from "@/components/ui/suggest-input";
import { TeacherCard } from "@/components/teacher/TeacherCard";
import { useTeachers, teacherSearchTerm as searchTerm } from "@/hooks/useTeachers";
import { LEVEL_GROUPS, splitGrade } from "@/lib/classLevels";
import { Search, Filter, LayoutGrid, LayoutList, MessageCircle } from "lucide-react";

const FindTeacher: React.FC = () => {
  const { teachers, isLoading } = useTeachers();
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [grade, setGrade] = useState<string | null>(null);

  const [minPrice, setMinPrice] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [minRating, setMinRating] = useState<number | null>(null);

  const [showFilters, setShowFilters] = useState(false);
  const [viewType, setViewType] = useState<'grid' | 'compact'>('grid');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const { openTeacherProfile } = useTeacherProfile();

  // Teachers don't browse for teachers - send them back to their dashboard.
  useEffect(() => {
    if (user?.role === "TEACHER") router.replace("/teacher/dashboard");
  }, [user?.role, router]);

  const filtered = useMemo(() => {
    return teachers.filter((t) => {
      if (query) {
        const hay = `${t.firstName} ${t.lastName} ${(t.subjects || []).join(' ')} `.toLowerCase();
        if (!hay.includes(searchTerm(query))) return false;
      }
      // Free-text subject: "maths" finds "Combined Mathematics".
      if (subject && !(t.subjects || []).some((s) => s.toLowerCase().includes(searchTerm(subject)))) return false;
      if (grade && !(t.levels || []).some((l) => l.toLowerCase() === splitGrade(grade).level.toLowerCase())) return false;

      if (minPrice != null && (t.startingPrice == null || t.startingPrice < minPrice)) return false;
      if (maxPrice != null && (t.startingPrice == null || t.startingPrice > maxPrice)) return false;
      if (minRating != null && (t.rating == null || t.rating < minRating)) return false;
      return true;
    });
  }, [teachers, query, subject, grade, minPrice, maxPrice, minRating]);

  // Signed-in students browse inside their dashboard; guests get the public site header.
  const Shell = isAuthenticated ? DashboardLayout : PublicShell;

  return (
    <div className="min-h-screen bg-background">
      <Shell>
        <main className={isAuthenticated ? "page-container pb-20 pt-6" : "page-container pb-20 pt-28"}>
          <div className="mx-auto mb-8 max-w-4xl text-center">
            <h1 className="type-page-title">Find <span className="font-serif italic text-gradient font-semibold">teachers</span></h1>
            <p className="text-muted-foreground">Browse verified teachers, compare prices and book classes.</p>
          </div>

          <div className={`${viewType === 'grid' ? 'max-w-6xl' : 'max-w-4xl'} mx-auto mb-6`}>
            <div className="surface-glass flex flex-col items-center justify-between gap-4 rounded-[1.5rem] p-3 md:flex-row">
              <div className="flex gap-3 flex-1 w-full">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or subject..." className="pl-12 h-12" />
                </div>
                <Button variant="outline" onClick={() => setShowFilters(s => !s)} className="gap-2 h-12"><Filter className="w-4 h-4" />Filters</Button>
              </div>

              <div className="flex shrink-0 rounded-xl bg-muted/80 p-1">
                <button
                  onClick={() => setViewType('grid')}
                  className={`p-2 rounded-lg transition-all ${viewType === 'grid' ? 'bg-card shadow-soft text-primary' : 'text-muted-foreground'}`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewType('compact')}
                  className={`p-2 rounded-lg transition-all ${viewType === 'compact' ? 'bg-card shadow-soft text-primary' : 'text-muted-foreground'}`}
                  title="Compact View"
                >
                  <LayoutList className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="mt-4 rounded-2xl border border-border/70 bg-card/85 p-5 shadow-card backdrop-blur-sm">
                <div className="grid md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-sm font-medium">Subject</label>
                    <Input placeholder="Subject (e.g. Mathematics)" value={subject ?? ''} onChange={(e) => setSubject(e.target.value || null)} />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Grade / Level</label>
                    <SuggestInput
                      value={grade || ''}
                      onChange={(v) => setGrade(v || null)}
                      groups={LEVEL_GROUPS}
                      placeholder="Any level"
                      searchPlaceholder="Search levels…"
                    />
                  </div>
                  <div />
                </div>

                <div className="grid md:grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className="text-sm font-medium">Min price</label>
                    <Input type="number" placeholder="Min" value={minPrice ?? ''} onChange={(e) => setMinPrice(e.target.value ? Number(e.target.value) : null)} />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Max price</label>
                    <Input type="number" placeholder="Max" value={maxPrice ?? ''} onChange={(e) => setMaxPrice(e.target.value ? Number(e.target.value) : null)} />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Min rating</label>
                    <Input type="number" placeholder="e.g. 4" value={minRating ?? ''} onChange={(e) => setMinRating(e.target.value ? Number(e.target.value) : null)} />
                  </div>
                </div>

                <div className="grid md:grid-cols-3 gap-3 mt-3">
                  <div />
                  <div />
                  <div className="flex items-end justify-end">
                    <Button variant="outline" onClick={() => { setSubject(null); setGrade(null); setMinPrice(null); setMaxPrice(null); setMinRating(null); }}>Reset Filters</Button>
                  </div>
                </div>

              </div>
            )}
          </div>

          <div className={`${viewType === 'grid' ? 'max-w-6xl' : 'max-w-4xl'} mx-auto`}>
            <div className={viewType === 'grid' ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "space-y-4"}>
              {isLoading && <div className="text-center text-muted-foreground w-full py-10">Loading teachers...</div>}
              {!isLoading && filtered.length === 0 && (
                <div className="text-center text-muted-foreground w-full py-10">No teachers found matching your criteria.</div>
              )}
              {filtered.map((t) => {
                const isExpanded = expandedId === t.id;

                if (viewType === 'compact') {
                  return (
                    <div key={t.id} className="space-y-2">
                      <article className={`bg-card rounded-xl p-4 shadow-sm border border-border/50 hover:border-primary/30 transition-all flex items-center justify-between gap-4 ${isExpanded ? 'border-primary/50 ring-1 ring-primary/5' : ''}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 shrink-0 rounded-lg gradient-hero flex items-center justify-center text-sm font-semibold text-primary-foreground`}>{(t.firstName || '').charAt(0)}{(t.lastName || '').charAt(0)}</div>
                          <div className="min-w-0">
                            <h3 className="font-semibold text-sm truncate">{t.firstName} {t.lastName}</h3>
                            <p className="text-xs text-muted-foreground truncate">{(t.subjects || []).join(', ')}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {t.startingPrice != null && <span className="text-sm font-bold text-primary">{formatMoneyCompact(t.startingPrice, t.currency)}</span>}
                          <Button
                            variant={isExpanded ? "secondary" : "ghost"}
                            size="sm"
                            className="h-8 px-3"
                            onClick={() => setExpandedId(isExpanded ? null : t.id)}
                          >
                            {isExpanded ? 'Close' : 'View'}
                          </Button>
                        </div>
                      </article>

                      {isExpanded && (
                        <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                          <div className="bg-card p-6 rounded-2xl shadow-elevated border border-primary/20">
                            <div className="flex items-start justify-between mb-4">
                              <div className="flex items-center gap-4">
                                <div className="w-14 h-14 rounded-2xl gradient-hero flex items-center justify-center text-primary-foreground font-bold text-xl">{(t.firstName || '').charAt(0)}{(t.lastName || '').charAt(0)}</div>
                                <div>
                                  <button type="button" onClick={() => openTeacherProfile(t.id, `${t.firstName} ${t.lastName}`.trim())} className="text-left font-bold text-xl hover:text-primary transition-colors">{t.firstName} {t.lastName}</button>
                                  <div className="flex items-center gap-2 mt-1">
                                    <Badge variant="secondary" className="text-[10px] h-5">Verified</Badge>
                                    <RatingBadge rating={t.rating} count={t.reviewCount} className="text-sm" />
                                  </div>
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-xl font-bold text-primary">{formatMoneyCompact(t.startingPrice, t.currency)}<span className="text-xs text-muted-foreground font-normal">/class</span></div>
                                <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">Online Classes</div>
                              </div>
                            </div>
                            <p className="text-muted-foreground text-sm leading-relaxed mb-4 line-clamp-3">{t.bio || 'No bio available yet.'}</p>
                            <div className="flex flex-wrap gap-2 mb-6">
                              {(t.subjects || []).map(s => <Badge key={s} variant="outline" className="bg-muted/50 border-none font-medium">{s}</Badge>)}
                            </div>
                            <div className="flex gap-3 pt-4 border-t border-border">
                              <Button className="flex-1 gradient-hero shadow-soft h-11" onClick={() => router.push(`/teachers/${t.id}`)}>Book a Class</Button>
                              <Button variant="outline" className="h-11 px-5" onClick={() => router.push(`/teachers/${t.id}`)}><MessageCircle className="w-5 h-5" /></Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <TeacherCard
                    key={t.id}
                    teacher={t}
                    onView={() => openTeacherProfile(t.id, `${t.firstName} ${t.lastName}`.trim())}
                  />
                );
              })}
            </div>
          </div>
        </main>
      </Shell>
      {!isAuthenticated && <Footer />}
    </div>
  );
};

const PublicShell = ({ children }: { children: React.ReactNode }) => (
  <>
    <Navbar />
    {children}
  </>
);

export default FindTeacher;
