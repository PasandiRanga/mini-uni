'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCreatePostModal } from "@/contexts/CreatePostModalContext";
import { useToast } from "@/hooks/use-toast";
import {
  GraduationCap,
  Home,
  Calendar,
  Wallet,
  Settings,
  LogOut,
  Plus,
  Clock,
  Users,
  DollarSign,
  CheckCircle2,
  Sparkles,
  ChevronRight,
  ArrowUpRight,
  Search,
  FileText,
  MessageSquare,
  MoreHorizontal,
  ShieldAlert,
  Video,
  X,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import MyClasses from '@/components/classes/MyClasses';
import EmailVerificationBanner from "@/components/auth/EmailVerificationBanner";
import { formatMoney, formatMoneyCompact } from "@/lib/currency";
import { formatDistanceToNow } from "date-fns";
import TeacherSettings from "@/components/teacher/TeacherSettings";
import ScheduleCalendar from "@/components/calendar/ScheduleCalendar";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import TeacherStudents from "@/components/teacher/TeacherStudents";
import ExploreContent from "@/components/explore/ExploreContent";
import TeacherPosts from "@/components/teacher/TeacherPosts";
import TeacherInquiries from "@/components/teacher/TeacherInquiries";
import TeacherWallet from "@/components/teacher/TeacherWallet";
import NotificationBell from "@/components/notifications/NotificationBell";
import AppSidebar, { type SidebarSection } from "@/components/layout/AppSidebar";
import { CustomizeWidgets, useWidgetPrefs, type WidgetDef } from "@/components/dashboard/CustomizeWidgets";

// Same wording as the wallet page's history.
const TX_LABELS: Record<string, string> = {
  DEPOSIT: "Payment received",
  RELEASE: "Earnings released",
  COMMISSION: "Service fee",
  WITHDRAWAL: "Withdrawal",
  REFUND: "Refund",
  REVERSAL: "Class cancelled",
  PENALTY: "No-show penalty",
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
};

const todayLabel = () =>
  new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

const TEACHER_WIDGETS: WidgetDef[] = [
  { id: "stats", label: "Key numbers", description: "Balance, earnings and classes" },
  { id: "classes", label: "Upcoming classes" },
  { id: "inquiries", label: "Inquiries" },
  { id: "calendar", label: "Calendar" },
  { id: "wallet", label: "Wallet summary" },
];

const TeacherDashboard = () => {
  // Teacher keeps the default purple theme; set it explicitly so the role is deterministic.
  useEffect(() => {
    document.documentElement.setAttribute("data-role", "teacher");
    return () => document.documentElement.removeAttribute("data-role");
  }, []);
  const [activeTab, setActiveTab] = useState("overview");
  // Links such as /teacher/dashboard?tab=inquiries open that tab.
  const searchParams = useSearchParams();
  useEffect(() => {
    const t = searchParams?.get("tab");
    if (t) setActiveTab(t);
  }, [searchParams]);
  const [moreOpen, setMoreOpen] = useState(false);
  // Approval is a one-time confirmation - remember (per teacher) once it's been dismissed.
  const [approvedDismissed, setApprovedDismissed] = useState(false);
  const [profileNudgeDismissed, setProfileNudgeDismissed] = useState(false);
  const [completion, setCompletion] = useState<{ percent: number; verificationStatus?: string; rejectionReason?: string | null; suspensionReason?: string | null; hasBio?: boolean; hasSubjects?: boolean } | null>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [inquiryUnreadCount, setInquiryUnreadCount] = useState(0);
  const [wallet, setWallet] = useState<any>(null);
  const [googleStatus, setGoogleStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [googleNudgeDismissed, setGoogleNudgeDismissed] = useState(false);
  const { user, logout } = useAuth();
  const dismissKey = `miniuni:approvedBannerDismissed:${user?.id ?? ""}`;
  const profileNudgeKey = `miniuni:profileNudgeDismissed:${user?.id ?? ""}`;
  const googleNudgeKey = `miniuni:googleNudgeDismissed:${user?.id ?? ""}`;
  useEffect(() => {
    if (!user?.id) return;
    try {
      setApprovedDismissed(localStorage.getItem(dismissKey) === "1");
      setProfileNudgeDismissed(localStorage.getItem(profileNudgeKey) === "1");
      setGoogleNudgeDismissed(localStorage.getItem(googleNudgeKey) === "1");
    } catch {
      /* storage unavailable: show it */
    }
  }, [user?.id, dismissKey, profileNudgeKey, googleNudgeKey]);
  const { openCreatePost } = useCreatePostModal();
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    const fetchAll = async () => {
      try {
        // Profile completion and verification status (banners, badge, Create Post).
        const cRes = await fetch(`/api/teachers/profile-completion`);
        if (cRes.ok) setCompletion(await cRes.json());

        // bookings for teacher
        if (user?.id) {
          const bRes = await fetch(`/api/bookings/teacher/${user.id}`);
          if (bRes.ok) {
            const data = await bRes.json();
            setBookings(data);
          }

          // inquiries
          const iRes = await fetch(`/api/inquiries/teacher/${user.id}`);
          if (iRes.ok) {
            const data = await iRes.json();
            setInquiries(data);
          }
        }

        // wallet for current user
        const wRes = await fetch(`/api/wallets/me`);
        if (wRes.ok) setWallet(await wRes.json());

        // Google Calendar connection - drives the "connect to generate Meet links" nudge.
        const gRes = await fetch(`/api/google`);
        if (gRes.ok) setGoogleStatus(await gRes.json());
      } catch (err) {
        console.error('Failed to fetch teacher dashboard data', err);
      }
    };

    fetchAll();
  }, [user?.id]);

  // An admin may approve or reject while this tab is open: re-check on return.
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/teachers/profile-completion`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setCompletion(d))
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, []);

  useEffect(() => {
    if (!user?.id) return;

    const loadInquiryUnread = async () => {
      try {
        const res = await fetch("/api/notifications");
        if (!res.ok) return;
        const data = await res.json();
        setInquiryUnreadCount(
          (data.items || []).filter(
            (item: { type: string; isRead: boolean }) =>
              item.type === "INQUIRY_RECEIVED" && !item.isRead
          ).length
        );
      } catch {
        // Offline/transient: keep the last known badge.
      }
    };

    loadInquiryUnread();
    const timer = window.setInterval(loadInquiryUnread, 60_000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  useEffect(() => {
    if (activeTab !== "inquiries" || inquiryUnreadCount === 0) return;
    setInquiryUnreadCount(0);
    fetch("/api/notifications/read-all?type=INQUIRY_RECEIVED", { method: "POST" }).catch(() => {});
  }, [activeTab, inquiryUnreadCount]);

  const verificationStatus = completion?.verificationStatus;

  const handleLogout = async () => {
    try {
      await logout();
      toast({
        title: "Logged out successfully",
        description: "You have been logged out. Redirecting to home...",
      });
      router.replace("/");
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to logout",
        variant: "destructive",
      });
    }
  };

  const navItems = [
    { id: "overview", label: "Overview", icon: Home },
    { id: "explore", label: "Explore", icon: Search },
    { id: "posts", label: "My Posts", icon: FileText },
    { id: "inquiries", label: "Inquiries", icon: MessageSquare },
    { id: "classes", label: "My Classes", icon: GraduationCap },
    { id: "schedule", label: "Schedule", icon: Calendar },
    { id: "students", label: "Students", icon: Users },
    { id: "wallet", label: "Wallet", icon: Wallet },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const goTab = (id: string) => {
    setActiveTab(id);
    // Keep the URL in step with the tab, so Overview lands on the bare
    // dashboard and every other tab is linkable/refreshable.
    router.push(id === "overview" ? "/teacher/dashboard" : `/teacher/dashboard?tab=${id}`);
  };

  const unreadCount = inquiryUnreadCount;

  // Overview widgets the teacher can switch on and off.
  const widgetPrefs = useWidgetPrefs("miniuni.widgets.teacher");
  const show = widgetPrefs.isVisible;
  const showRight = show("inquiries") || show("calendar");
  // Left column stacks the classes preview and the wallet so the wallet fills
  // the space when there are few upcoming classes, instead of sitting below.
  const showLeft = show("classes") || show("wallet");

  // Same links as the mobile dock, grouped for the desktop sidebar.
  const byId = (id: string) => navItems.find((i) => i.id === id)!;
  const sidebarSections: SidebarSection[] = [
    { items: [byId("overview")] },
    { label: "Teaching", items: [byId("posts"), byId("classes"), byId("schedule"), byId("students")] },
    { label: "Community", items: [byId("explore"), { ...byId("inquiries"), badge: unreadCount }] },
    { label: "Account", items: [byId("wallet"), byId("settings")] },
  ];

  const completedCount = bookings.filter(b => b.status === 'COMPLETED').length;
  const currency = user?.currency;

  const stats = [
    { icon: Wallet, label: "Available balance", value: formatMoneyCompact(wallet?.releasedBalance, currency), tab: "wallet" },
    { icon: GraduationCap, label: "Classes completed", value: completedCount, tab: "classes" },
    { icon: DollarSign, label: "Total earnings", value: formatMoneyCompact(wallet?.totalEarnings, currency), tab: "wallet" },
    { icon: Clock, label: "On hold", value: formatMoneyCompact(wallet?.pendingBalance, currency), tab: "wallet" },
  ];

  return (
    <div className="min-h-screen bg-background lg:flex">
      {/* Desktop sidebar (phones use the bottom dock below) */}
      <AppSidebar
        sections={sidebarSections}
        activeId={activeTab}
        onSelect={goTab}
        user={user}
        roleLabel="Teacher"
        onLogout={handleLogout}
      />

      {/* Main column */}
      <main className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-0">
        <header className="px-5 pb-2 pt-7 sm:px-8 lg:px-10 lg:pt-9">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="animate-fade-up border-l-2 border-primary/70 pl-4 sm:pl-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary/80">{todayLabel()}</p>
              <h1 className="type-page-title">
                {greeting()},{" "}
                <span className="font-serif font-semibold text-gradient">{user?.firstName || "Teacher"}.</span>
              </h1>
              {verificationStatus && (
                <span
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                    verificationStatus === 'APPROVED'
                      ? 'border-success/30 bg-success/10 text-success'
                      : verificationStatus === 'REJECTED' || verificationStatus === 'SUSPENDED'
                        ? 'border-destructive/30 bg-destructive/10 text-destructive'
                        : 'border-warning/30 bg-warning/10 text-warning'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {verificationStatus === 'APPROVED'
                    ? 'Verified teacher'
                    : verificationStatus === 'REJECTED'
                      ? 'Changes needed'
                      : verificationStatus === 'SUSPENDED'
                        ? 'Suspended'
                        : 'Pending approval'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <NotificationBell />
              <Button
                variant="hero"
                className="gap-2"
                onClick={() => openCreatePost()}
                disabled={verificationStatus !== 'APPROVED'}
                title={
                  verificationStatus === 'SUSPENDED'
                    ? 'Your account is suspended'
                    : verificationStatus !== 'APPROVED'
                      ? 'Available once your profile is approved'
                      : undefined
                }
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Create Post</span>
                <span className="sm:hidden">Create</span>
              </Button>
            </div>
          </div>
        </header>

        <div className="px-5 py-8 sm:px-8 lg:px-10">
          {activeTab === "settings" ? (
            <TeacherSettings />
          ) : activeTab === "schedule" ? (
            <ScheduleCalendar />
          ) : activeTab === "students" ? (
            <TeacherStudents />
          ) : activeTab === "explore" ? (
            <ExploreContent embedded />
          ) : activeTab === "posts" ? (
            <TeacherPosts />
          ) : activeTab === "inquiries" ? (
            <TeacherInquiries />
          ) : activeTab === "classes" ? (
            <MyClasses />
          ) : activeTab === "wallet" ? (
            <TeacherWallet onOpenSettings={() => goTab("settings")} />
          ) : (
          <>
          <EmailVerificationBanner />

          {/* Nudge an approved teacher with classes to connect Google so classes get a Meet link. */}
          {verificationStatus === 'APPROVED' && bookings.length > 0 && googleStatus?.configured && googleStatus?.connected === false && !googleNudgeDismissed && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/[0.06] px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Video className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">Connect Google Calendar to add Meet links</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Your booked classes will get a Google Meet link automatically and appear on your calendar.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="hero" size="sm" onClick={() => goTab("settings")}>Connect</Button>
                <button
                  type="button"
                  aria-label="Dismiss"
                  className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  onClick={() => { setGoogleNudgeDismissed(true); try { localStorage.setItem(googleNudgeKey, "1"); } catch { /* ignore */ } }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Complete-your-profile banner - fills as the teacher completes the wizard steps */}
          {/* Hidden once approved: an approved teacher is already live, so it would contradict the "verified" banner. */}
          {completion && completion.percent < 100 && completion.verificationStatus === 'PENDING' && (
            <button
              onClick={() => router.push('/teacher/profile-completion')}
              className="group mb-8 block w-full overflow-hidden rounded-3xl border border-primary/40 bg-primary/[0.07] p-5 text-left transition-all duration-300 hover:border-primary/70 hover:bg-primary/10 sm:p-6"
              aria-label="Complete your profile"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    Complete your <span className="font-serif italic">profile</span> - {completion.percent}% done
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">Finish your personal, identity and academic details to start teaching.</p>
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                  Continue <ChevronRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </span>
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-border/70">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-700"
                  style={{ width: `${completion.percent}%` }}
                />
              </div>
            </button>
          )}

          {/* Submitted - pending admin approval (profile fully complete, not yet approved) */}
          {completion && completion.percent === 100 && completion.verificationStatus === 'PENDING' && (
            <div className="mb-8 overflow-hidden rounded-3xl border border-warning/40 bg-warning/[0.08] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
                  <Clock className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="font-medium">
                    Profile submitted - <span className="font-serif italic">pending approval</span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Our team is reviewing your details. You&apos;ll be able to create classes once your profile is approved.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Rejected - needs changes */}
          {completion && completion.verificationStatus === 'REJECTED' && (
            <button
              onClick={() => router.push('/teacher/profile-completion')}
              className="group mb-8 block w-full overflow-hidden rounded-3xl border border-destructive/40 bg-destructive/[0.07] p-5 text-left transition-all duration-300 hover:border-destructive/70 hover:bg-destructive/10 sm:p-6"
              aria-label="Review your profile"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    Verification <span className="font-serif italic">needs changes</span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Your profile couldn&apos;t be approved yet. Update your details, then press &ldquo;Resubmit for review&rdquo;.
                  </p>
                  {completion.rejectionReason && (
                    <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                      <span className="font-medium">Reason:</span> {completion.rejectionReason}
                    </p>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-destructive">
                  Fix &amp; resubmit <ChevronRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          )}

          {/* Suspended by an admin - no resubmit; they contact support */}
          {completion && completion.verificationStatus === 'SUSPENDED' && (
            <div className="mb-8 overflow-hidden rounded-3xl border border-destructive/40 bg-destructive/[0.07] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                  <ShieldAlert className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Your teaching account is <span className="font-serif italic">suspended</span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Your classes are hidden and you can&apos;t take new bookings. You can still withdraw money you&apos;ve already earned.
                    Contact support if you have questions.
                  </p>
                  {completion.suspensionReason && (
                    <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                      <span className="font-medium">Reason:</span> {completion.suspensionReason}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Approved - one-time confirmation the teacher can dismiss */}
          {completion && completion.verificationStatus === 'APPROVED' && !approvedDismissed && (
            <div className="mb-8 overflow-hidden rounded-3xl border border-primary/40 bg-primary/[0.07] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <CheckCircle2 className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    You&apos;re <span className="font-serif italic">verified</span> - you can now create classes.
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Your profile has been approved. Post a class to start getting booked.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setApprovedDismissed(true);
                    try { localStorage.setItem(dismissKey, "1"); } catch { /* ignore */ }
                  }}
                  className="shrink-0 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Nudge an approved teacher with a bare public profile - students see an empty page otherwise. */}
          {completion && completion.verificationStatus === 'APPROVED' && completion.hasBio === false && !profileNudgeDismissed && (
            <div className="mb-8 overflow-hidden rounded-3xl border border-border/70 bg-card p-5 shadow-soft sm:p-6">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Sparkles className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Add a bio so students know who you are</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Your public profile has no description{completion.hasSubjects ? "" : " or subjects"} yet. Teachers with a bio get booked more often.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button size="sm" onClick={() => setActiveTab("settings")}>Complete your profile</Button>
                    <button
                      onClick={() => {
                        setProfileNudgeDismissed(true);
                        try { localStorage.setItem(profileNudgeKey, "1"); } catch { /* ignore */ }
                      }}
                      className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Not now
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mb-4 flex justify-end">
            <CustomizeWidgets widgets={TEACHER_WIDGETS} {...widgetPrefs} />
          </div>

          {/* Separated stat tiles */}
          {show("stats") && (
          <div className="animate-fade-up mb-10 grid grid-cols-2 auto-rows-fr gap-4 lg:grid-cols-4 lg:gap-5" style={{ animationDelay: "0.1s" }}>
            {stats.map((stat, i) => {
              const featured = i === 0;
              return (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => goTab(stat.tab)}
                  aria-label={`${stat.label}: ${stat.value}. View details`}
                  className={`group flex h-full flex-col rounded-3xl border p-5 text-left shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:p-6 ${featured
                    ? "border-transparent gradient-hero text-primary-foreground"
                    : "border-border/70 bg-card"
                    }`}
                >
                  <div className="mb-5 flex items-center justify-between">
                    <stat.icon
                      className={`h-5 w-5 transition-transform duration-300 group-hover:-translate-y-0.5 ${featured ? "text-primary-foreground/90" : "text-primary"}`}
                      strokeWidth={1.75}
                    />
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full ${featured ? "bg-primary-foreground/15 text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className={`mt-auto truncate font-serif leading-none tabular-nums ${String(stat.value).length > 7 ? "text-xl sm:text-2xl xl:text-[1.75rem]" : "text-2xl sm:text-[1.75rem] xl:text-3xl"}`} title={String(stat.value)}>{stat.value}</p>
                  <p className={`mt-2 min-h-[2rem] text-xs uppercase leading-tight tracking-[0.14em] ${featured ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{stat.label}</p>
                </button>
              );
            })}
          </div>
          )}

          {(showLeft || showRight) && (
          <div className={`grid gap-6 [&>*]:min-w-0 ${showLeft && showRight ? "lg:grid-cols-3" : ""}`}>
            {/* Left column: upcoming classes preview + wallet, stacked. */}
            {showLeft && (
            <div className={`space-y-6 ${showLeft && showRight ? "lg:col-span-2" : ""}`}>
              {/* Upcoming classes preview - "View all" opens the My Classes tab */}
              {show("classes") && <MyClasses preview onViewAll={() => goTab("classes")} />}

              {/* Wallet - ink card */}
              {show("wallet") && (
              <div className="relative overflow-hidden rounded-3xl bg-foreground p-7 text-background shadow-elevated grain sm:p-9">
                <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
                <div className="relative flex flex-col gap-8">
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-background/50">Your wallet</p>
                    <h3 className="mb-6 font-serif text-2xl italic text-background/90">Secure, escrow-based payments.</h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6">
                      <div>
                        <p className="font-serif text-2xl italic tabular-nums">{formatMoneyCompact(wallet?.releasedBalance, currency)}</p>
                        <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">Available</p>
                      </div>
                      <div>
                        <p className="font-serif text-2xl italic tabular-nums">{formatMoneyCompact(wallet?.pendingBalance, currency)}</p>
                        <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">Pending</p>
                      </div>
                      <div>
                        <p className="font-serif text-2xl italic tabular-nums">{formatMoneyCompact(wallet?.totalEarnings, currency)}</p>
                        <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">All time</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex w-full flex-col gap-3">
                    <Button
                      className="w-full bg-background text-foreground hover:bg-background/90"
                      onClick={() => goTab("wallet")}
                    >
                      Withdraw Funds
                    </Button>
                    <div className="rounded-2xl border border-background/15 bg-background/5 p-4 text-sm">
                      <p className="font-medium text-background/90">Recent transactions</p>
                      <div className="mt-3 space-y-2.5">
                        {(wallet?.transactions || []).slice(0, 3).map((t: any) => (
                          <div key={t.id} className="flex items-center justify-between gap-3 text-sm text-background/75">
                            <span className="min-w-0 truncate">{TX_LABELS[t.type] ?? "Transaction"}</span>
                            <span className="shrink-0 font-medium tabular-nums text-background/90">{formatMoney(t.amount, currency)}</span>
                          </div>
                        ))}
                        {(wallet?.transactions || []).length === 0 && (
                          <p className="text-xs text-background/50">No recent transactions</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              )}
            </div>
            )}

            {/* Right column: inquiries + mini calendar */}
            {showRight && (
            <div className={`space-y-6 ${show("classes") ? "" : "grid gap-6 space-y-0 lg:grid-cols-2"}`}>
            {/* Recent Inquiries */}
            {show("inquiries") && (
            <section className="flex flex-col overflow-hidden rounded-[1.5rem] border border-border/70 bg-card/80 shadow-card backdrop-blur-sm">
              <div className="flex items-center justify-between border-b border-border/60 px-6 py-5">
                <h2 className="type-section">
                  <span className="font-serif italic font-semibold">Inquiries</span>
                </h2>
                {unreadCount > 0 && (
                  <Badge className="rounded-full bg-primary text-primary-foreground">{unreadCount} new</Badge>
                )}
              </div>
              <div className="flex-1 space-y-5 p-6">
                {inquiries.length === 0 && <p className="text-sm text-muted-foreground">No inquiries yet</p>}
                {inquiries.map((inq) => {
                  // Only a PENDING inquiry still needs a reply; the rest show their outcome.
                  const pending = inq.status === "PENDING";
                  const statusChip =
                    inq.status === "ACCEPTED"
                      ? { label: "Accepted", className: "bg-success/10 text-success" }
                      : inq.status === "REJECTED"
                        ? { label: "Declined", className: "bg-destructive/10 text-destructive" }
                        : inq.status === "CANCELLED"
                          ? { label: "Cancelled", className: "bg-muted text-muted-foreground" }
                          : { label: "Replied", className: "bg-primary/10 text-primary" };
                  return (
                    <div key={inq.id} className="flex items-start gap-3">
                      <div className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${pending ? 'bg-primary' : 'bg-border'}`} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{inq.sender ? `${inq.sender.firstName} ${inq.sender.lastName}` : 'Student'}</p>
                        <p className="truncate text-sm text-muted-foreground">{inq.post?.title || inq.post?.subject || ''}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{formatDistanceToNow(new Date(inq.createdAt), { addSuffix: true })}</p>
                      </div>
                      {pending ? (
                        <Button variant="ghost" size="sm" className="shrink-0" onClick={() => goTab("inquiries")}>Reply</Button>
                      ) : (
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${statusChip.className}`}>
                          {statusChip.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-border/60 p-4">
                <Button variant="outline" className="w-full" onClick={() => goTab("inquiries")}>View all inquiries</Button>
              </div>
            </section>
            )}

            {/* Mini calendar - click a date to open the full schedule */}
            {show("calendar") && (
            <section className="rounded-[1.5rem] border border-border/70 bg-card/80 p-6 shadow-card backdrop-blur-sm">
              <h3 className="type-eyebrow mb-4">This month</h3>
              <MiniCalendar
                events={bookings.map((b) => ({ start: b.timeSlot?.startTime })) as any}
                onSelectDate={() => setActiveTab('schedule')}
              />
            </section>
            )}
            </div>
            )}
          </div>
          )}
          </>
          )}
        </div>
      </main>

      {/* Mobile - bottom dock: Overview, Schedule, More */}
      <nav className="fixed inset-x-4 bottom-4 z-50 lg:hidden">
        <div className="flex items-center justify-around gap-1 rounded-full border border-border/70 bg-card/90 px-3 py-2 shadow-elevated backdrop-blur-xl">
          {navItems.filter((i) => i.id === "overview" || i.id === "schedule").map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => goTab(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-full px-4 py-1.5 transition-all duration-300 ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                aria-label={item.label}
              >
                <item.icon className="h-5 w-5" strokeWidth={1.75} />
                <span className="text-[9px] font-medium">{item.label}</span>
              </button>
            );
          })}

          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger asChild>
              <button
                className={`flex flex-col items-center gap-0.5 rounded-full px-4 py-1.5 transition-all duration-300 ${!["overview", "schedule"].includes(activeTab) ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                aria-label="More"
              >
                <span className="relative">
                  <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[9px] font-semibold text-secondary-foreground">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </span>
                <span className="text-[9px] font-medium">More</span>
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-3xl">
              <SheetHeader className="text-left">
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <div className="mt-4 grid grid-cols-3 gap-3 pb-4">
                {navItems.filter((i) => i.id !== "overview" && i.id !== "schedule").map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => { goTab(item.id); setMoreOpen(false); }}
                      className={`flex flex-col items-center gap-2 rounded-2xl border p-4 transition-colors ${active ? "border-primary bg-primary/[0.06] text-primary" : "border-border/70 text-foreground hover:bg-muted/50"}`}
                    >
                      <span className="relative">
                        <item.icon className="h-5 w-5" strokeWidth={1.75} />
                        {item.id === "inquiries" && unreadCount > 0 && (
                          <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="text-xs font-medium">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {/* The sidebar (and its logout) is hidden on phones, so offer it here. */}
              <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{`${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() || "Signed in"}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => { setMoreOpen(false); handleLogout(); }}
                >
                  <LogOut className="h-4 w-4" /> Log out
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </div>
  );
};

export default TeacherDashboard;
