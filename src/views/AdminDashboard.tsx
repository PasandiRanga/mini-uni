'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import NotificationBell from "@/components/notifications/NotificationBell";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatMoney } from "@/lib/currency";
import {
  GraduationCap,
  ShieldCheck,
  Wallet,
  LogOut,
  Loader2,
  CheckCircle2,
  XCircle,
  FileText,
  Mail,
  Phone,
  MapPin,
  RefreshCw,
  ExternalLink,
  Ban,
  RotateCcw,
  UserX,
  Paperclip,
  Flag,
  Banknote,
  BarChart3,
  Users,
  Search,
} from "lucide-react";
import { DISPUTE_REASONS, DISPUTE_WINDOW_HOURS, type DisputeReason } from "@/lib/disputeReasons";
import { fetchJson } from "@/lib/fetchJson";

/* -------------------------------------------------------------------------- */

const DOC_LABELS: Record<string, string> = {
  ID: "Identity document",
  ID_FRONT: "ID - front",
  ID_BACK: "ID - back",
  UNIVERSITY_ID: "University ID",
  ADDRESS_PROOF: "Proof of address",
  BANK_DETAILS: "Bank details",
};

const docLabel = (t: string) => DOC_LABELS[t] || t;

const statusTone: Record<string, string> = {
  PENDING: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  APPROVED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  REJECTED: "bg-destructive/10 text-destructive border-destructive/20",
  SUSPENDED: "bg-destructive/10 text-destructive border-destructive/20",
  PROCESSING: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  PAID: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  COMPLETED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  FAILED: "bg-destructive/10 text-destructive border-destructive/20",
  CANCELLED: "bg-muted text-muted-foreground border-border",
  OPEN: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  REFUNDED: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  RELEASED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
};

const StatusBadge = ({ status }: { status: string }) => (
  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusTone[status] || "bg-muted text-muted-foreground border-border"}`}>
    {status}
  </span>
);

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "-";

/** Number of items waiting, shown on a tab. Hidden at zero. */
const CountBadge = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="min-w-[20px] rounded-full bg-primary px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums text-primary-foreground">
      {n > 99 ? "99+" : n}
    </span>
  ) : null;

/* -------------------------------------------------------------------------- */

const AdminDashboard = () => {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  // Waiting-item counts for the tab badges, kept fresh while the console is open.
  const [counts, setCounts] = useState<{ teachers: number; topups: number; withdrawals: number; disputes: number }>({ teachers: 0, topups: 0, withdrawals: 0, disputes: 0 });
  const refreshCounts = useCallback(async () => {
    try {
      const [t, u, w, d] = await Promise.all([
        fetch("/api/admin/teachers?status=PENDING"),
        fetch("/api/admin/topups?status=PENDING"),
        fetch("/api/admin/withdrawals?status=PENDING"),
        fetch("/api/admin/disputes?scope=open"),
      ]);
      const tj = t.ok ? await t.json() : null;
      const uj = u.ok ? await u.json() : null;
      const wj = w.ok ? await w.json() : null;
      const dj = d.ok ? await d.json() : null;
      setCounts((c) => ({
        teachers: tj?.count ?? c.teachers,
        topups: uj?.count ?? c.topups,
        withdrawals: wj?.count ?? c.withdrawals,
        disputes: Array.isArray(dj) ? dj.length : c.disputes,
      }));
    } catch {
      /* keep the last counts */
    }
  }, []);
  useEffect(() => {
    refreshCounts();
    const timer = setInterval(refreshCounts, 60_000);
    const onVisible = () => document.visibilityState === "visible" && refreshCounts();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshCounts]);

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/");
    } catch {
      /* no-op */
    }
  };

  return (
    <div className="relative min-h-screen overflow-clip bg-background">
      <div className="pointer-events-none absolute -right-48 -top-48 h-[38rem] w-[38rem] rounded-full bg-primary/[0.07] blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 -left-48 h-[32rem] w-[32rem] rounded-full bg-accent/[0.05] blur-3xl" />
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-card/70 backdrop-blur-xl">
        <div className="page-container flex items-center justify-between py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full gradient-hero">
              <GraduationCap className="h-5 w-5 text-primary-foreground" />
            </div>
            <span className="text-lg font-semibold tracking-tight">
              Mini<span className="font-serif italic font-normal">Uni</span>
            </span>
            <Badge variant="secondary" className="ml-1 gap-1">
              <ShieldCheck className="h-3 w-3" /> Admin
            </Badge>
          </Link>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {user ? `${user.firstName} ${user.lastName}` : "Admin"}
            </span>
            <Button variant="ghost" size="icon" onClick={handleLogout} title="Logout" className="rounded-full border border-border/70">
              <LogOut className="h-[18px] w-[18px]" />
            </Button>
          </div>
        </div>
      </header>

      <main className="page-container relative py-8 lg:py-10">
        <div className="mb-8 rounded-[1.75rem] border border-border/70 bg-card/75 p-6 shadow-card backdrop-blur-xl sm:p-8">
          <h1 className="type-title">Admin <span className="font-serif font-semibold">console</span></h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review teacher verifications, process withdrawal payouts and settle reported classes.
          </p>
        </div>

        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="mb-6 flex h-auto w-full max-w-full justify-start overflow-x-auto rounded-2xl border border-border/70 bg-card/75 p-1.5 shadow-soft backdrop-blur-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-fit">
            <TabsTrigger value="overview" className="shrink-0 gap-2">
              <BarChart3 className="h-4 w-4" /> Overview
            </TabsTrigger>
            <TabsTrigger value="teachers" className="shrink-0 gap-2">
              <ShieldCheck className="h-4 w-4" /> Teacher verification
              <CountBadge n={counts.teachers} />
            </TabsTrigger>
            <TabsTrigger value="students" className="shrink-0 gap-2">
              <Users className="h-4 w-4" /> Students
            </TabsTrigger>
            <TabsTrigger value="topups" className="shrink-0 gap-2">
              <Banknote className="h-4 w-4" /> Top-ups
              <CountBadge n={counts.topups} />
            </TabsTrigger>
            <TabsTrigger value="withdrawals" className="shrink-0 gap-2">
              <Wallet className="h-4 w-4" /> Withdrawals
              <CountBadge n={counts.withdrawals} />
            </TabsTrigger>
            <TabsTrigger value="disputes" className="shrink-0 gap-2">
              <Flag className="h-4 w-4" /> Disputes
              <CountBadge n={counts.disputes} />
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <Overview />
          </TabsContent>
          <TabsContent value="teachers">
            <TeacherReview toast={toast} onChanged={refreshCounts} />
          </TabsContent>
          <TabsContent value="students">
            <StudentAdmin toast={toast} />
          </TabsContent>
          <TabsContent value="topups">
            <TopUpReview toast={toast} onChanged={refreshCounts} />
          </TabsContent>
          <TabsContent value="withdrawals">
            <WithdrawalReview toast={toast} onChanged={refreshCounts} />
          </TabsContent>
          <TabsContent value="disputes">
            <DisputeReview toast={toast} onChanged={refreshCounts} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

/* -------------------------------------------------------------------------- *
 * Overview — platform stats
 * -------------------------------------------------------------------------- */

const Overview = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setData(await fetchJson<any>("/api/admin/stats", { timeoutMs: 12_000 }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  if (loading && !data) return <Loading />;
  if (failed && !data) return <LoadFailed onRetry={load} />;
  if (!data) return null;

  const cur: string = data.currency || "LKR";
  const money = (v: number) => formatMoney(v, cur);
  const sections: { group: string; items: { label: string; value: string | number }[] }[] = [
    {
      group: "People",
      items: [
        { label: "Students", value: data.users.students },
        { label: "Teachers", value: data.users.teachers },
        { label: "Approved teachers", value: data.users.activeTeachers },
        { label: "Pending verifications", value: data.users.pendingVerifications },
      ],
    },
    {
      group: "Classes",
      items: [
        { label: "Total bookings", value: data.classes.total },
        { label: "Completed", value: data.classes.completed },
        { label: "Upcoming", value: data.classes.upcoming },
        { label: "Open disputes", value: data.disputes.open },
      ],
    },
    {
      group: "Money",
      items: [
        { label: "Top-ups received", value: money(data.money.topUps) },
        { label: "Class payments", value: money(data.money.classPayments) },
        { label: "Service fees earned", value: money(data.money.serviceFees) },
        { label: "Held in escrow", value: money(data.money.escrowHeld) },
        { label: "Paid out to teachers", value: money(data.money.withdrawalsPaid) },
        { label: "Withdrawals pending", value: money(data.money.withdrawalsPending) },
      ],
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">A snapshot of the platform. Money shown in {cur}.</p>
        <Button variant="ghost" size="sm" onClick={load} className="gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>
      {sections.map((sec) => (
        <section key={sec.group}>
          <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{sec.group}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {sec.items.map((s) => (
              <div key={s.label} className="min-w-0 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-card sm:p-5">
                <p className="break-words text-xl font-semibold tabular-nums sm:text-2xl">{s.value}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

/* -------------------------------------------------------------------------- *
 * Teacher verification queue
 * -------------------------------------------------------------------------- */

const TEACHER_FILTERS = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"] as const;

const TeacherReview = ({ toast, onChanged }: { toast: any; onChanged: () => void }) => {
  const [status, setStatus] = useState<(typeof TEACHER_FILTERS)[number]>("PENDING");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  // A failed load must not look like an empty queue.
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(`/api/admin/teachers?status=${status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setItems(data.items || []);
    } catch {
      setItems([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
    // New submissions arrive while the console sits open: re-check on return.
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TEACHER_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                status === f
                  ? "border-primary bg-primary/[0.08] text-primary"
                  : "border-border/70 text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {f.charAt(0) + f.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={load} className="gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {loading ? (
        <Loading />
      ) : loadError ? (
        <LoadFailed onRetry={load} />
      ) : items.length === 0 ? (
        <Empty
          icon={ShieldCheck}
          title={status === "PENDING" ? "No teachers awaiting review" : `No ${status.toLowerCase()} teachers`}
          subtitle={status === "PENDING" ? "New submissions that reach 100% will appear here." : undefined}
        />
      ) : (
        <div className="grid gap-3">
          {items.map((t) => (
            <button
              key={t.userId}
              onClick={() => setSelected(t.userId)}
              className="group flex items-center gap-4 rounded-2xl border border-border/70 bg-card/80 p-4 text-left shadow-card transition-all hover:border-primary/40 hover:shadow-soft"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full gradient-hero text-sm font-semibold text-primary-foreground">
                {(t.name || t.email || "?").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium">{t.fullName || t.name}</p>
                  <StatusBadge status={t.verificationStatus} />
                </div>
                <p className="truncate text-sm text-muted-foreground">{t.email}</p>
                {t.subjects?.length > 0 && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.subjects.join(" · ")}</p>
                )}
              </div>
              <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
                <p>{t.documentCount} doc{t.documentCount === 1 ? "" : "s"}</p>
                <p>Submitted {fmtDate(t.submittedAt)}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <TeacherDetailDialog
          userId={selected}
          onClose={() => setSelected(null)}
          onReviewed={() => {
            setSelected(null);
            load();
            onChanged();
          }}
          toast={toast}
        />
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- *
 * Students — find, suspend and reinstate
 * -------------------------------------------------------------------------- */

const STUDENT_FILTERS = ["active", "suspended"] as const;

const StudentAdmin = ({ toast }: { toast: any }) => {
  const [status, setStatus] = useState<(typeof STUDENT_FILTERS)[number]>("active");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [toSuspend, setToSuspend] = useState<any | null>(null);
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const params = new URLSearchParams({ status });
      if (search) params.set("q", search);
      const res = await fetch(`/api/admin/students?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setItems(data.items || []);
    } catch {
      setItems([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => { load(); }, [load]);

  const suspend = async () => {
    if (!toSuspend || !reason.trim()) return;
    setBusyId(toSuspend.id);
    try {
      const res = await fetch(`/api/admin/students/${toSuspend.id}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't suspend");
      toast({
        title: "Student suspended",
        description: data.cancelled ? `${data.cancelled} upcoming class${data.cancelled === 1 ? " was" : "es were"} cancelled and refunded.` : "They've been signed out.",
      });
      setToSuspend(null);
      setReason("");
      load();
    } catch (err: any) {
      toast({ title: "Couldn't suspend", description: err?.message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const reinstate = async (s: any) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/students/${s.id}/reinstate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't reinstate");
      toast({ title: "Student reinstated", description: `${s.name} can sign in again.` });
      load();
    } catch (err: any) {
      toast({ title: "Couldn't reinstate", description: err?.message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {STUDENT_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                status === f
                  ? "border-primary bg-primary/[0.08] text-primary"
                  : "border-border/70 text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}
        >
          <label htmlFor="student-search" className="sr-only">Search students</label>
          <Input
            id="student-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or email"
            className="h-9 w-56"
          />
          <Button type="submit" variant="outline" size="sm" className="gap-2">
            <Search className="h-4 w-4" /> Search
          </Button>
        </form>
      </div>

      {loading ? (
        <Loading />
      ) : loadError ? (
        <LoadFailed onRetry={load} />
      ) : items.length === 0 ? (
        <Empty icon={Users} title={search ? "No students match that search" : `No ${status} students`} />
      ) : (
        <div className="grid gap-3">
          {items.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-card">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full gradient-hero text-sm font-semibold text-primary-foreground">
                {(s.name || s.email || "?").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
                <p className="truncate text-sm text-muted-foreground">{s.email}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Joined {fmtDate(s.createdAt)} · {s.bookings} booking{s.bookings === 1 ? "" : "s"} · {s.reports} report{s.reports === 1 ? "" : "s"} · Wallet {formatMoney(s.balance, s.currency)}
                </p>
                {!s.isActive && s.suspensionReason && (
                  <p className="mt-1 text-xs text-destructive">Suspended: {s.suspensionReason}</p>
                )}
              </div>
              {s.isActive ? (
                <Button variant="outline" size="sm" className="gap-2 text-destructive hover:text-destructive" onClick={() => { setReason(""); setToSuspend(s); }}>
                  <Ban className="h-4 w-4" /> Suspend
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="gap-2" disabled={busyId === s.id} onClick={() => reinstate(s)}>
                  {busyId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Reinstate
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!toSuspend} onOpenChange={(o) => { if (!o && !busyId) setToSuspend(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Suspend {toSuspend?.name}?</DialogTitle>
            <DialogDescription>
              They&apos;re signed out and can&apos;t sign in. Their upcoming classes are cancelled and refunded in full to their wallet. They&apos;re emailed the reason. You can reinstate them later.
            </DialogDescription>
          </DialogHeader>
          <label htmlFor="suspend-reason" className="text-sm font-medium">Reason</label>
          <Textarea
            id="suspend-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Repeated abusive messages to teachers"
            rows={3}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setToSuspend(null)} disabled={!!busyId}>Back</Button>
            <Button variant="destructive" onClick={suspend} disabled={!reason.trim() || !!busyId} className="gap-2">
              {busyId && <Loader2 className="h-4 w-4 animate-spin" />} Suspend student
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

/** Shown when a list or detail couldn't be fetched, with a retry. */
const LoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <div className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/[0.04] px-6 py-10 text-center">
    <p className="text-sm font-medium">Couldn&apos;t load this. It may be a server or database problem.</p>
    <Button variant="outline" size="sm" className="gap-2" onClick={onRetry}>
      <RefreshCw className="h-4 w-4" /> Try again
    </Button>
  </div>
);

/**
 * ID scans are stored as data: URLs, which browsers refuse to open in a new
 * tab. Turn one into a blob URL first so images and PDFs both open.
 */
const openDocument = async (e: React.MouseEvent, url: string) => {
  if (!url?.startsWith("data:")) return;
  e.preventDefault();
  // Open synchronously (inside the click) so pop-up blockers allow it.
  const win = window.open("", "_blank");
  try {
    const blob = await (await fetch(url)).blob();
    const objectUrl = URL.createObjectURL(blob);
    if (win) win.location.href = objectUrl;
    else window.location.href = objectUrl;
  } catch {
    win?.close();
  }
};

const Field = ({ label, value }: { label: string; value?: string | null }) => (
  <div>
    <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="text-sm">{value && value.trim() ? value : "-"}</p>
  </div>
);

const TeacherDetailDialog = ({
  userId,
  onClose,
  onReviewed,
  toast,
}: {
  userId: string;
  onClose: () => void;
  onReviewed: () => void;
  toast: any;
}) => {
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [rejecting, setRejecting] = useState(false);
  const [suspending, setSuspending] = useState(false);
  // Cancel and refund the teacher's upcoming classes when suspending (on by default).
  const [cancelUpcoming, setCancelUpcoming] = useState(true);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const res = await fetch(`/api/admin/teachers/${userId}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (active) setDetail(data);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, reloadKey]);

  const act = async (kind: "approve" | "reject" | "suspend" | "reinstate") => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/teachers/${userId}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:
          kind === "reject"
            ? JSON.stringify({ reason: reason.trim() })
            : kind === "suspend"
              ? JSON.stringify({ reason: reason.trim(), cancelUpcoming })
              : undefined,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // Already decided (another admin, or a double click): show the latest state.
        if (res.status === 409) onReviewed();
        throw new Error(err.error || "Action failed");
      }
      const result = await res.json().catch(() => ({}));
      const messages = {
        approve: ["Teacher approved", "They can now post classes and take bookings."],
        reject: ["Teacher rejected", "They've been told what to fix and can re-submit."],
        suspend: [
          "Teacher suspended",
          `Their classes are hidden.${result.cancelled ? ` ${result.cancelled} upcoming class${result.cancelled === 1 ? "" : "es"} cancelled and refunded.` : ""}${
            result.notCancelled ? ` ${result.notCancelled} couldn't be cancelled (already paid out).` : ""
          }`,
        ],
        reinstate: ["Teacher reinstated", "Their classes are visible again."],
      } as const;
      toast({ title: messages[kind][0], description: messages[kind][1] });
      onReviewed();
    } catch (e: any) {
      toast({ title: "Error", description: e?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const p = detail?.personal;
  const a = detail?.academic;
  const isPending = detail?.verificationStatus === "PENDING";
  const isApproved = detail?.verificationStatus === "APPROVED";
  const isSuspended = detail?.verificationStatus === "SUSPENDED";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {detail ? p?.fullName || `${detail.user.firstName} ${detail.user.lastName}` : "Loading…"}
            {detail && <StatusBadge status={detail.verificationStatus} />}
          </DialogTitle>
          <DialogDescription>Review the submitted details and documents before deciding.</DialogDescription>
        </DialogHeader>

        {loadError ? (
          <LoadFailed onRetry={() => setReloadKey((n) => n + 1)} />
        ) : loading || !detail ? (
          <Loading />
        ) : (
          <div className="space-y-6">
            {/* Contact */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/60 bg-muted/30 p-4 sm:grid-cols-2">
              <div className="flex items-center gap-2 text-sm">
                <Mail className="h-4 w-4 text-muted-foreground" /> {detail.user.email}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Phone className="h-4 w-4 text-muted-foreground" /> {p?.contactNumber || detail.user.phone || "-"}
              </div>
              <div className="flex items-center gap-2 text-sm sm:col-span-2">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                {[p?.address, p?.postalCode, p?.country].filter(Boolean).join(", ") || "-"}
              </div>
            </div>

            {/* Personal */}
            <section>
              <h3 className="mb-3 text-sm font-semibold">Personal details</h3>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Full name" value={p?.fullName} />
                <Field label="Name with initials" value={p?.nameWithInitials} />
                <Field label="Secondary contact" value={p?.contactNumber2} />
                <Field label="ID type" value={detail.identity?.idType} />
              </div>
            </section>

            {/* Academic */}
            <section>
              <h3 className="mb-3 text-sm font-semibold">Academic / professional</h3>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Employment status" value={a?.employmentStatus} />
                {a?.employmentStatus === "STUDENT" ? (
                  <>
                    <Field label="School" value={a?.universityName} />
                    <Field label="Country" value={a?.universityCountry} />
                    <Field label="A/L stream" value={a?.stream} />
                    <Field label="A/L exam year" value={a?.examYear} />
                  </>
                ) : a?.employmentStatus === "UNDERGRADUATE" ? (
                  <>
                    <Field label="University" value={a?.universityName} />
                    <Field label="University country" value={a?.universityCountry} />
                  </>
                ) : a?.employmentStatus === "GRADUATE" ? (
                  <>
                    <Field label="Working status" value={a?.workingStatus} />
                    <Field label="Profession" value={a?.profession} />
                    <Field label="Employer" value={a?.employer} />
                  </>
                ) : a?.employmentStatus === "OTHER" ? (
                  <Field label="Background" value={a?.otherBackground} />
                ) : null}
              </div>
            </section>

            {/* Teaching */}
            {(detail.teaching?.subjects?.length > 0 || detail.teaching?.bio) && (
              <section>
                <h3 className="mb-3 text-sm font-semibold">Teaching</h3>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Subjects" value={detail.teaching?.subjects?.join(", ")} />
                  <Field label="Experience" value={detail.teaching?.experience != null ? `${detail.teaching.experience} yrs` : null} />
                </div>
                {detail.teaching?.bio && <p className="mt-3 text-sm text-muted-foreground">{detail.teaching.bio}</p>}
              </section>
            )}

            {/* Documents */}
            <section>
              <h3 className="mb-3 text-sm font-semibold">Documents ({detail.documents.length})</h3>
              {detail.documents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents uploaded.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {detail.documents.map((d: any) => (
                    <a
                      key={d.id}
                      href={d.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => openDocument(e, d.documentUrl)}
                      className="group relative block overflow-hidden rounded-xl border border-border/70 bg-muted/30"
                    >
                      {/\.(png|jpe?g|gif|webp|avif)$/i.test(d.documentUrl) || d.documentUrl?.startsWith("data:image") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={d.documentUrl} alt={docLabel(d.documentType)} className="aspect-[4/3] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[4/3] w-full items-center justify-center">
                          <FileText className="h-8 w-8 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 border-t border-border/60 px-2.5 py-2">
                        <span className="truncate text-xs font-medium">{docLabel(d.documentType)}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </section>

            {isPending && detail.complete === false && (
              <p className="rounded-xl border border-warning/40 bg-warning/[0.08] px-4 py-3 text-sm">
                Not ready to approve: missing{" "}
                {(detail.steps || []).filter((s: any) => !s.complete).map((s: any) => s.label.toLowerCase()).join(", ")}.
              </p>
            )}

            {isSuspended && detail.suspensionReason && (
              <p className="rounded-xl border border-destructive/30 bg-destructive/[0.04] px-4 py-3 text-sm">
                <span className="font-medium">Suspended:</span> {detail.suspensionReason}
              </p>
            )}

            {/* Suspend: reason + what happens to booked classes */}
            {suspending && (
              <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
                <div>
                  <label className="mb-2 block text-sm font-medium">Reason for suspension</label>
                  <Textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="The teacher will see this…"
                    rows={3}
                  />
                </div>
                {detail.upcomingBookings > 0 ? (
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[hsl(var(--destructive))]"
                      checked={cancelUpcoming}
                      onChange={(e) => setCancelUpcoming(e.target.checked)}
                    />
                    <span>
                      Cancel their {detail.upcomingBookings} upcoming booked class{detail.upcomingBookings === 1 ? "" : "es"} and refund the
                      students
                      <span className="block text-xs text-muted-foreground">
                        Untick to let those classes go ahead. No new bookings either way.
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="text-xs text-muted-foreground">They have no upcoming booked classes.</p>
                )}
              </div>
            )}

            {/* Reject reason input */}
            {rejecting && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
                <label className="mb-2 block text-sm font-medium">Reason for rejection</label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Tell the teacher what to fix so they can re-submit…"
                  rows={3}
                />
              </div>
            )}
          </div>
        )}

        {detail && isApproved && (
          <DialogFooter className="gap-2 sm:gap-2">
            {suspending ? (
              <>
                <Button variant="ghost" onClick={() => setSuspending(false)} disabled={submitting}>
                  Back
                </Button>
                <Button variant="destructive" onClick={() => act("suspend")} disabled={submitting || !reason.trim()} className="gap-2">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
                  Confirm suspension
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setSuspending(true)} className="gap-2 text-destructive">
                <Ban className="h-4 w-4" /> Suspend teacher
              </Button>
            )}
          </DialogFooter>
        )}

        {detail && isSuspended && (
          <DialogFooter>
            <Button onClick={() => act("reinstate")} disabled={submitting} className="gap-2">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Reinstate
            </Button>
          </DialogFooter>
        )}

        {detail && isPending && (
          <DialogFooter className="gap-2 sm:gap-2">
            {rejecting ? (
              <>
                <Button variant="ghost" onClick={() => setRejecting(false)} disabled={submitting}>
                  Back
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => act("reject")}
                  disabled={submitting || !reason.trim()}
                  className="gap-2"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                  Confirm rejection
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setRejecting(true)} disabled={submitting} className="gap-2 text-destructive">
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
                <Button onClick={() => act("approve")} disabled={submitting || detail.complete === false} className="gap-2">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Approve
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

/* -------------------------------------------------------------------------- *
 * Top-up queue
 * -------------------------------------------------------------------------- */

const TOPUP_FILTERS = ["PENDING", "COMPLETED", "FAILED"] as const;

/**
 * Wallet top-up queue. A student deposits to the MiniUni account and uploads
 * their slip; the admin checks the amount against the slip and approves (which
 * credits the wallet) or rejects with a reason.
 */
const TopUpReview = ({ toast, onChanged }: { toast: any; onChanged: () => void }) => {
  const [status, setStatus] = useState<(typeof TOPUP_FILTERS)[number]>("PENDING");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/topups?status=${status}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, action: "approve" | "reject", extra?: Record<string, string>) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/topups/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Action failed");
      }
      toast({
        title: action === "approve" ? "Top-up approved" : "Top-up rejected",
        description:
          action === "approve" ? "The student's wallet has been credited." : "The student has been notified.",
      });
      setRejectId(null);
      setNote("");
      load();
      onChanged();
    } catch (e: any) {
      toast({ title: "Error", description: e?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TOPUP_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                status === f
                  ? "border-primary bg-primary/[0.08] text-primary"
                  : "border-border/70 text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {f.charAt(0) + f.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={load} className="gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty icon={Banknote} title={`No ${status.toLowerCase()} top-ups`} />
      ) : (
        <div className="grid gap-3">
          {items.map((u) => (
            <div key={u.id} className="rounded-2xl border border-border/70 bg-card/80 p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-lg font-semibold">{formatMoney(u.amount, u.currency)}</p>
                    <StatusBadge status={u.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {u.student?.name || "Unknown student"} · {u.student?.email}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Submitted {fmtDate(u.createdAt)}</p>
                </div>
                {u.slipUrl && (
                  <a
                    href={u.slipUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative shrink-0"
                    title="Open the full slip"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={u.slipUrl}
                      alt="Deposit slip"
                      className="h-20 w-28 rounded-lg border border-border/70 object-cover transition-opacity group-hover:opacity-80"
                    />
                    <span className="absolute bottom-1 right-1 rounded-md bg-background/80 p-1 text-muted-foreground">
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                )}
              </div>

              {u.status === "FAILED" && u.description && (
                <p className="mt-2 text-sm text-muted-foreground">{u.description}</p>
              )}

              {u.status === "PENDING" && (
                <div className="mt-4">
                  {rejectId === u.id ? (
                    <div className="space-y-2">
                      <Input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Reason (e.g. amount doesn't match the slip)"
                      />
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => { setRejectId(null); setNote(""); }} disabled={busyId === u.id}>
                          Cancel
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => act(u.id, "reject", { note: note.trim() })}
                          disabled={busyId === u.id || !note.trim()}
                          className="gap-2"
                        >
                          {busyId === u.id && <Loader2 className="h-4 w-4 animate-spin" />} Confirm reject
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setRejectId(u.id)} disabled={busyId === u.id} className="text-destructive">
                        Reject
                      </Button>
                      <Button size="sm" onClick={() => act(u.id, "approve")} disabled={busyId === u.id} className="gap-2">
                        {busyId === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Approve &amp; credit
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- *
 * Withdrawal queue
 * -------------------------------------------------------------------------- */

const WITHDRAWAL_FILTERS = ["PENDING", "PROCESSING", "PAID", "REJECTED"] as const;

const WithdrawalReview = ({ toast, onChanged }: { toast: any; onChanged: () => void }) => {
  const [status, setStatus] = useState<(typeof WITHDRAWAL_FILTERS)[number]>("PENDING");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/withdrawals?status=${status}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, action: "process" | "paid" | "reject", extra?: Record<string, string>) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/withdrawals/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Action failed");
      }
      toast({ title: "Done", description: `Withdrawal marked ${action === "process" ? "processing" : action}.` });
      setRejectId(null);
      setNote("");
      load();
      onChanged();
    } catch (e: any) {
      toast({ title: "Error", description: e?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {WITHDRAWAL_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                status === f
                  ? "border-primary bg-primary/[0.08] text-primary"
                  : "border-border/70 text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {f.charAt(0) + f.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={load} className="gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty icon={Wallet} title={`No ${status.toLowerCase()} withdrawals`} />
      ) : (
        <div className="grid gap-3">
          {items.map((w) => {
            const open = w.status === "PENDING" || w.status === "PROCESSING";
            return (
              <div key={w.id} className="rounded-2xl border border-border/70 bg-card/80 p-4 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-lg font-semibold">{formatMoney(w.amount, w.currency)}</p>
                      <StatusBadge status={w.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {w.teacher?.name || "Unknown teacher"} · {w.teacher?.email}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Requested {fmtDate(w.createdAt)}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-muted/30 p-3 text-sm sm:grid-cols-4">
                  <Field label="Account name" value={w.bankAccountName} />
                  <Field label="Account no." value={w.bankAccountNumber} />
                  <Field label="Bank" value={w.bankName} />
                  <Field label="Branch" value={w.bankBranch} />
                </div>

                {w.note && <p className="mt-2 text-sm text-muted-foreground">Note: {w.note}</p>}
                {w.reference && <p className="mt-1 text-xs text-muted-foreground">Ref: {w.reference}</p>}

                {open && (
                  <div className="mt-4">
                    {rejectId === w.id ? (
                      <div className="space-y-2">
                        <Input
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Reason for rejection (returns money to the teacher)"
                        />
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => { setRejectId(null); setNote(""); }} disabled={busyId === w.id}>
                            Cancel
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => act(w.id, "reject", { note: note.trim() })}
                            disabled={busyId === w.id || !note.trim()}
                            className="gap-2"
                          >
                            {busyId === w.id && <Loader2 className="h-4 w-4 animate-spin" />} Confirm reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setRejectId(w.id)} disabled={busyId === w.id} className="text-destructive">
                          Reject
                        </Button>
                        {w.status === "PENDING" && (
                          <Button variant="outline" size="sm" onClick={() => act(w.id, "process")} disabled={busyId === w.id} className="gap-2">
                            {busyId === w.id && <Loader2 className="h-4 w-4 animate-spin" />} Mark processing
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() => {
                            const reference = window.prompt("Payout reference (optional)") || undefined;
                            act(w.id, "paid", reference ? { reference } : undefined);
                          }}
                          disabled={busyId === w.id}
                          className="gap-2"
                        >
                          {busyId === w.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Mark paid
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */

const DisputeReview = ({ toast, onChanged }: { toast: any; onChanged: () => void }) => {
  const [scope, setScope] = useState<"open" | "resolved">("open");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The decision being confirmed, with the admin's note.
  const [deciding, setDeciding] = useState<{ id: string; action: "refund" | "release" | "student_no_show" | "teacher_no_show" } | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/admin/disputes?scope=${scope}`);
      if (!res.ok) throw new Error();
      setItems(await res.json());
    } catch {
      setItems([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async () => {
    if (!deciding) return;
    setBusyId(deciding.id);
    try {
      const res = await fetch(`/api/admin/disputes/${deciding.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: deciding.action, note: note.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Action failed");
      }
      const titleByAction: Record<string, string> = {
        refund: "Student refunded",
        release: "Teacher paid",
        student_no_show: "Settled as student no-show",
        teacher_no_show: "Settled as teacher no-show",
      };
      toast({ title: titleByAction[deciding.action] ?? "Report settled", description: "Both sides have been notified." });
      setDeciding(null);
      setNote("");
      load();
      onChanged();
    } catch (e: any) {
      toast({ title: "Error", description: e?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const fmtWhen = (d: string) =>
    new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["open", "resolved"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScope(s)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                scope === s ? "border-primary bg-primary/[0.08] text-primary" : "border-border/70 text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {s === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={load} className="gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {loading ? (
        <Loading />
      ) : failed ? (
        <LoadFailed onRetry={load} />
      ) : items.length === 0 ? (
        <Empty
          icon={Flag}
          title={scope === "open" ? "No open reports" : "No resolved reports yet"}
          subtitle={scope === "open" ? `Students can report a class from when it starts until ${DISPUTE_WINDOW_HOURS} hours after it ends.` : undefined}
        />
      ) : (
        <div className="grid gap-3">
          {items.map((d) => (
            <div key={d.id} className="rounded-2xl border border-border/70 bg-card/80 p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{DISPUTE_REASONS[d.reason as DisputeReason] ?? (d.reason === "STUDENT_NO_SHOW" ? "Teacher reports student no-show" : d.reason)}</p>
                    <StatusBadge status={d.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {d.title} · {fmtWhen(d.startTime)} · {d.classType === "GROUP" ? "Group" : "Individual"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Reported {fmtWhen(d.createdAt)}</p>
                </div>
                <p className="text-lg font-semibold">{formatMoney(d.amount, d.currency)}</p>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Student: {d.student.firstName} {d.student.lastName}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{d.student.email}</p>
                  <p className="mt-2 whitespace-pre-line">{d.details}</p>
                  {Array.isArray(d.evidenceUrls) && d.evidenceUrls.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {d.evidenceUrls.map((url: string, i: number) => (
                        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2 py-1 text-[11px] text-foreground hover:bg-muted">
                          <Paperclip className="h-3 w-3" /> Evidence {i + 1}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Teacher: {d.teacher.firstName} {d.teacher.lastName}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{d.teacher.email}</p>
                  <p className={`mt-2 whitespace-pre-line ${d.teacherResponse ? "" : "italic text-muted-foreground"}`}>
                    {d.teacherResponse || "No response yet."}
                  </p>
                  {Array.isArray(d.teacherResponseEvidence) && d.teacherResponseEvidence.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {d.teacherResponseEvidence.map((url: string, i: number) => (
                        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2 py-1 text-[11px] text-foreground hover:bg-muted">
                          <Paperclip className="h-3 w-3" /> Evidence {i + 1}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {d.resolutionNote && <p className="mt-2 text-sm text-muted-foreground">Note: {d.resolutionNote}</p>}
              {d.resolvedAt && <p className="mt-1 text-xs text-muted-foreground">Decided {fmtWhen(d.resolvedAt)}</p>}

              {d.status === "OPEN" && (
                <div className="mt-4">
                  {deciding?.id === d.id ? (
                    <div className="space-y-2">
                      <Textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        rows={2}
                        placeholder={
                          deciding?.action === "release"
                            ? "Optional note for both sides"
                            : "Why you decided this (both sides see this)"
                        }
                      />
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => { setDeciding(null); setNote(""); }} disabled={busyId === d.id}>
                          Cancel
                        </Button>
                        <Button
                          variant={deciding?.action === "release" ? "default" : "destructive"}
                          size="sm"
                          onClick={decide}
                          disabled={busyId === d.id || (deciding?.action !== "release" && !note.trim())}
                          className="gap-2"
                        >
                          {busyId === d.id && <Loader2 className="h-4 w-4 animate-spin" />}
                          {deciding?.action === "release"
                            ? "Pay the teacher in full"
                            : deciding?.action === "refund"
                              ? `Refund ${formatMoney(d.amount, d.currency)} in full`
                              : deciding?.action === "student_no_show"
                                ? "Charge the student 10%, refund the rest"
                                : "Refund student, charge teacher 10%"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" size="sm" className="gap-2" onClick={() => setDeciding({ id: d.id, action: "release" })}>
                        <CheckCircle2 className="h-4 w-4" /> Class happened — pay teacher
                      </Button>
                      <Button variant="outline" size="sm" className="gap-2" onClick={() => setDeciding({ id: d.id, action: "student_no_show" })}>
                        <UserX className="h-4 w-4" /> Student no-show
                      </Button>
                      <Button variant="outline" size="sm" className="gap-2 text-destructive" onClick={() => setDeciding({ id: d.id, action: "teacher_no_show" })}>
                        <UserX className="h-4 w-4" /> Teacher no-show
                      </Button>
                      <Button variant="outline" size="sm" className="gap-2 text-destructive" onClick={() => setDeciding({ id: d.id, action: "refund" })}>
                        <RotateCcw className="h-4 w-4" /> Full refund (no fault)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */

const Loading = () => (
  <div className="flex items-center justify-center py-16">
    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
  </div>
);

const Empty = ({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/70 py-16 text-center">
    <Icon className="mb-3 h-8 w-8 text-muted-foreground" />
    <p className="font-medium">{title}</p>
    {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
  </div>
);

export default AdminDashboard;
