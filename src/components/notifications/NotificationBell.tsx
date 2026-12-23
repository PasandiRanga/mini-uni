'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { fetchJson } from "@/lib/fetchJson";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const POLL_MS = 60_000;

const timeAgo = (iso: string) => {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return "";
  }
};

const NotificationBell = () => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const router = useRouter();
  const { user } = useAuth();

  // The reader's dashboard, and which tab each notification type opens within it.
  const dashboardBase =
    user?.role === "TEACHER" ? "/teacher/dashboard" : user?.role === "STUDENT" ? "/student/dashboard" : null;
  const NOTIF_TAB: Record<string, string> = {
    INQUIRY_RECEIVED: "inquiries",
    SLOT_CONFIRMED: "classes",
    BOOKING_CONFIRMED: "classes",
    BOOKING_CANCELLED: "classes",
    MEETING_LINK_CREATED: "classes",
    CLASS_COMPLETION: "classes",
    PAYMENT_SUCCESS: "wallet",
    TOPUP_SUBMITTED: "wallet",
    TOPUP_REVIEWED: "wallet",
    VERIFICATION_STATUS: "overview",
    CLASS_REMINDER: "classes",
    MESSAGE_RECEIVED: "classes",
    RESCHEDULE_REQUEST: "classes",
  };
  // A cancellation drops the reader straight on the Cancelled list.
  const NOTIF_VIEW: Record<string, string> = {
    BOOKING_CANCELLED: "cancelled",
  };
  // Where a notification takes the reader, or null if there's nowhere to go.
  const hrefFor = (type: string): string | null => {
    if (!dashboardBase) return null;
    const tab = NOTIF_TAB[type];
    if (!tab) return null;
    if (tab === "overview") return dashboardBase;
    const view = NOTIF_VIEW[type];
    return `${dashboardBase}?tab=${tab}${view ? `&view=${view}` : ""}`;
  };

  const load = useCallback(async () => {
    try {
      const data = await fetchJson<{ items?: NotificationItem[]; unreadCount?: number }>(
        "/api/notifications",
        { timeoutMs: 10_000 },
      );
      setItems(data.items || []);
      setUnread(data.unreadCount || 0);
      setError(false);
    } catch {
      // Keep the last known list; the popover shows a retry only if we have nothing.
      setError(true);
    }
  }, []);

  // Initial load + gentle polling so the badge stays current without websockets.
  useEffect(() => {
    load();
    timer.current = setInterval(load, POLL_MS);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [load]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const markRead = async (id: string) => {
    // Optimistic: dim it and drop the count immediately.
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await fetch(`/api/notifications/${id}/read`, { method: "POST" });
    } catch {
      load(); // reconcile on failure
    }
  };

  const markAllRead = async () => {
    if (unread === 0) return;
    setLoading(true);
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    try {
      await fetch("/api/notifications/read-all", { method: "POST" });
    } catch {
      load();
    } finally {
      setLoading(false);
    }
  };

  const badge = unread > 9 ? "9+" : String(unread);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative rounded-full border border-border/70 bg-card" aria-label="Notifications">
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-semibold text-secondary-foreground">
              {badge}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <button
              onClick={markAllRead}
              disabled={loading}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>

        <div className="max-h-96 overflow-y-auto">
          {error && items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
              <Bell className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Couldn&apos;t load notifications.</p>
              <button onClick={load} className="text-xs font-medium text-primary hover:underline">
                Try again
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
              <Bell className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">You're all caught up.</p>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {items.map((n) => (
                <li
                  key={n.id}
                  onClick={(e) => {
                    const href = hrefFor(n.type);
                    if (!href || (e.target as HTMLElement).closest("button")) return;
                    if (!n.isRead) markRead(n.id);
                    setOpen(false);
                    router.push(href);
                  }}
                  className={`flex gap-3 px-4 py-3 transition-colors ${n.isRead ? "" : "bg-primary/[0.04]"} ${
                    hrefFor(n.type) ? "cursor-pointer hover:bg-muted/50" : ""
                  }`}
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.isRead ? "bg-transparent" : "bg-primary"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug">{n.title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>
                    <p className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground/70">{timeAgo(n.createdAt)}</p>
                  </div>
                  {!n.isRead && (
                    <button
                      onClick={() => markRead(n.id)}
                      className="shrink-0 self-start text-muted-foreground transition-colors hover:text-primary"
                      title="Mark as read"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default NotificationBell;
