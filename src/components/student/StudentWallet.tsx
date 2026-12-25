'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { formatMoney } from "@/lib/currency";
import { compressImage } from "@/lib/imageCompress";
import { BANK_DEPOSIT_ACCOUNT } from "@/lib/bankDeposit";
import { fetchJson } from "@/lib/fetchJson";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Clock,
  Upload,
  Wallet as WalletIcon,
} from "lucide-react";

type TxType = "TOP_UP" | "PAYMENT" | "REFUND" | "DEPOSIT" | "RELEASE" | "WITHDRAWAL" | "REVERSAL";

interface Transaction {
  id: string;
  type: TxType;
  amount: string | number;
  status: string;
  description?: string | null;
  createdAt: string;
  title?: string | null;
  teacherName?: string | null;
}

interface UnpaidBooking {
  bookingId: string;
  amount: string | number;
  startTime: string | null;
  title: string;
  teacherName: string;
}

interface WalletData {
  releasedBalance: string | number;
  totalSpent: string | number;
  currency: string;
  minTopUp: number;
  transactions: Transaction[];
  unpaidBookings: UnpaidBooking[];
  /** Paid for classes that haven't happened yet (or are under review). */
  heldAmount?: string | number;
  heldBookings?: { bookingId: string; amount: string | number; startTime: string | null; underReview: boolean; title: string; teacherName: string }[];
}

const TX_LABELS: Record<TxType, string> = {
  TOP_UP: "Money added",
  PAYMENT: "Class payment",
  REFUND: "Refund",
  DEPOSIT: "Payment received",
  RELEASE: "Released",
  WITHDRAWAL: "Withdrawal",
  REVERSAL: "Reversed",
};

const TX_ICONS: Record<TxType, typeof ArrowDownLeft> = {
  TOP_UP: Plus,
  PAYMENT: ArrowUpRight,
  REFUND: RotateCcw,
  DEPOSIT: ArrowDownLeft,
  RELEASE: ArrowDownLeft,
  WITHDRAWAL: ArrowUpRight,
  REVERSAL: ArrowUpRight,
};

const OUTGOING: TxType[] = ["PAYMENT", "WITHDRAWAL", "REVERSAL"];

const FILTERS = [
  { id: "all", label: "All activity" },
  { id: "in", label: "Money in" },
  { id: "payments", label: "Payments" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

const QUICK_TOP_UPS: Record<string, number[]> = {
  LKR: [1000, 2500, 5000],
  USD: [10, 25, 50],
};

const StudentWallet: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<FilterId>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);

  const currency = wallet?.currency || user?.currency;
  const balance = Number(wallet?.releasedBalance ?? 0);
  const min = wallet?.minTopUp ?? 0;
  const quickAmounts = QUICK_TOP_UPS[currency || "LKR"] || QUICK_TOP_UPS.LKR;

  const fetchWallet = useCallback(async () => {
    setLoading(true);
    try {
      setWallet(await fetchJson<WalletData>("/api/wallets/me", { timeoutMs: 12_000 }));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const transactions = useMemo(() => {
    const all = wallet?.transactions || [];
    if (filter === "in") return all.filter((t) => t.type === "TOP_UP" || t.type === "REFUND");
    if (filter === "payments") return all.filter((t) => t.type === "PAYMENT");
    return all;
  }, [wallet?.transactions, filter]);

  /**
   * Sends the deposit slip and amount for an admin to verify. Nothing is
   * credited here - the balance updates once the top-up is approved.
   */
  const topUp = async () => {
    if (!slip) return;
    setSubmitting(true);
    try {
      // Shrink the photo so it stays under the request-body cap, same as elsewhere.
      const slipDataUrl = await compressImage(slip, { maxDimension: 2200, quality: 0.85 });

      const res = await fetch("/api/wallets/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount), slip: slipDataUrl }),
      });
      const data: { error?: string } = await res.json();
      if (!res.ok) throw new Error(data.error || "Top-up failed");

      setDialogOpen(false);
      setAmount("");
      setSlip(null);
      toast({
        title: "Slip submitted",
        description: "We'll verify your deposit and add the money to your wallet shortly.",
      });
      fetchWallet();
    } catch (err: unknown) {
      toast({
        title: "Couldn't submit",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const payFromWallet = async (booking: UnpaidBooking) => {
    setPaying(booking.bookingId);
    try {
      const res = await fetch("/api/payments/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.bookingId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Payment failed");

      toast({
        title: "Class paid for",
        description: `${formatMoney(booking.amount, currency)} paid from your wallet. Your class is confirmed.`,
      });
      fetchWallet();
    } catch (err: unknown) {
      toast({
        title: "Couldn't pay",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setPaying(null);
    }
  };

  const amountNum = Number(amount);
  const amountError =
    amount === "" ? null
      : !Number.isFinite(amountNum) || amountNum <= 0 ? "Enter a valid amount"
      : amountNum < min ? `The minimum top-up is ${formatMoney(min, currency)}`
      : null;

  const canSubmit = !submitting && amount !== "" && !amountError && !!slip;

  // Top-ups the student has submitted that an admin hasn't verified yet.
  const pendingTopUps = useMemo(
    () => (wallet?.transactions || []).filter((t) => t.type === "TOP_UP" && t.status === "PENDING"),
    [wallet?.transactions]
  );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="type-title">
            Your <span className="font-serif text-gradient font-semibold">wallet</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Refunds from cancelled classes land here, and you can add money any time to pay for a class without a card.
          </p>
        </div>
        <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" onClick={fetchWallet} disabled={loading} aria-label="Refresh wallet">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/[0.06] px-5 py-4 text-sm">
          <span className="text-foreground">
            {wallet ? "Couldn't refresh your wallet — showing the last loaded figures." : "Couldn't load your wallet. Check your connection and try again."}
          </span>
          <Button variant="outline" size="sm" onClick={fetchWallet} disabled={loading}>Retry</Button>
        </div>
      )}

      {pendingTopUps.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/[0.08] px-5 py-4 text-sm">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>
            <p className="font-medium">
              {pendingTopUps.length === 1 ? "A top-up is" : `${pendingTopUps.length} top-ups are`} awaiting verification
            </p>
            <p className="mt-0.5 text-muted-foreground">
              We&apos;re checking your deposit{pendingTopUps.length === 1 ? "" : "s"}. The money lands in your wallet as soon as it&apos;s approved.
            </p>
          </div>
        </div>
      )}

      {/* Balance - ink card */}
      <div className="relative overflow-hidden rounded-3xl bg-foreground p-7 text-background shadow-elevated grain sm:p-9">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex-1">
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-background/50">Available to spend</p>
            <p className="mb-7 font-serif text-4xl italic sm:text-5xl">{formatMoney(wallet?.releasedBalance, currency)}</p>
            <div className="grid grid-cols-2 gap-6 sm:max-w-lg sm:grid-cols-3 sm:gap-10">
              <div>
                <p className="font-serif text-2xl italic sm:text-3xl">{formatMoney(wallet?.heldAmount ?? 0, currency)}</p>
                <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">On hold for classes</p>
              </div>
              <div>
                <p className="font-serif text-2xl italic sm:text-3xl">{formatMoney(wallet?.totalSpent, currency)}</p>
                <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">Spent from wallet</p>
              </div>
              <div>
                <p className="font-serif text-2xl italic sm:text-3xl">{wallet?.unpaidBookings?.length ?? 0}</p>
                <p className="mt-1 text-xs uppercase tracking-[0.14em] text-background/60">Awaiting payment</p>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-col gap-3 lg:w-72">
            <Button
              className="w-full bg-background text-foreground hover:bg-background/90"
              onClick={() => { setAmount(""); setDialogOpen(true); }}
              disabled={loading}
            >
              <Plus className="h-4 w-4" />
              Add money
            </Button>
            <div className="rounded-2xl border border-background/15 bg-background/5 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium text-background/90">
                <ShieldCheck className="h-3.5 w-3.5" /> Cancellations
              </p>
              <p className="mt-2 text-xs text-background/70">
                If a class is cancelled before it happens, the full amount comes straight back here - no waiting on a card refund.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Paid, not yet settled: what "On hold" is made of */}
      {(wallet?.heldBookings?.length ?? 0) > 0 && (
        <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-soft">
          <div className="border-b border-border/60 px-4 py-5 sm:px-6">
            <h3 className="type-section">
              On <span className="font-serif font-semibold">hold</span>
              <span className="ml-2 text-sm font-normal text-muted-foreground">({wallet?.heldBookings?.length})</span>
            </h3>
            <p className="text-xs text-muted-foreground">
              Paid for classes that haven&apos;t happened yet. It comes back to your wallet if a class is cancelled or a report you make is upheld.
            </p>
          </div>
          <div className="divide-y divide-border/60">
            {wallet?.heldBookings?.map((h) => (
              <div key={h.bookingId} className="flex items-center justify-between gap-3 px-4 py-4 sm:gap-4 sm:px-6">
                <div className="min-w-0">
                  <p className="truncate font-medium">{h.title}</p>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">
                    {h.teacherName || "Teacher"}
                    {h.startTime && ` · ${new Date(h.startTime).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}`}
                    {h.underReview && <span className="font-medium text-warning"> · under review</span>}
                  </p>
                </div>
                <p className="flex shrink-0 items-center gap-1 font-semibold">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" /> {formatMoney(h.amount, currency)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Classes waiting to be paid for */}
      {(wallet?.unpaidBookings?.length ?? 0) > 0 && (
        <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-soft">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-5 sm:px-6">
            <h3 className="type-section">
              Awaiting <span className="font-serif font-semibold">payment</span>
              <span className="ml-2 text-sm font-normal text-muted-foreground">({wallet?.unpaidBookings.length})</span>
            </h3>
            <p className="hidden text-xs text-muted-foreground sm:block">Pay from your balance</p>
          </div>
          <div className="divide-y divide-border/60">
            {wallet?.unpaidBookings.map((b) => {
              const start = b.startTime ? new Date(b.startTime) : null;
              const affordable = Number(b.amount) <= balance;
              return (
                <div key={b.bookingId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{b.title}</p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {b.teacherName || "Teacher"}
                      {start && (
                        <>
                          {" · "}
                          {start.toLocaleString(undefined, {
                            month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
                          })}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
                    <p className="font-semibold">{formatMoney(b.amount, currency)}</p>
                    {affordable ? (
                      <Button size="sm" onClick={() => payFromWallet(b)} disabled={paying === b.bookingId}>
                        {paying === b.bookingId
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <WalletIcon className="h-4 w-4" />}
                        Pay from wallet
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => {
                          setAmount(String(Math.max(Number(b.amount) - balance, min)));
                          setDialogOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4" /> Add money
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Activity */}
      <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-4 sm:px-6 sm:py-5">
          <h3 className="type-section">
            Transaction <span className="font-serif font-semibold">history</span>
          </h3>
          <div className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1 [scrollbar-width:none] sm:gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition-colors sm:px-4 ${filter === f.id
                  ? "bg-primary text-primary-foreground shadow-soft"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {loading && !wallet ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : transactions.length === 0 ? (
            <div className="py-10 text-center">
              <Receipt className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" strokeWidth={1.5} />
              <p className="text-sm text-muted-foreground">
                {filter === "all"
                  ? "No transactions yet. Money you add, spend or get refunded shows up here."
                  : "Nothing to show for this filter."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {transactions.map((t) => {
                const Icon = TX_ICONS[t.type] ?? Receipt;
                const outgoing = OUTGOING.includes(t.type);
                return (
                  <div key={t.id} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-background/40 p-3 sm:gap-4 sm:p-4">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10 ${outgoing ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{TX_LABELS[t.type] ?? "Transaction"}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {t.title || t.description}
                        {t.teacherName ? ` · ${t.teacherName}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(t.createdAt), { addSuffix: true })}
                        {t.status !== "COMPLETED" && ` · ${t.status.toLowerCase()}`}
                        {t.status === "COMPLETED" && (
                          <>
                            {" · "}
                            <a href={`/receipts/${t.id}`} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
                              Receipt
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                    <p className={`shrink-0 text-sm font-semibold sm:text-base ${outgoing ? "text-muted-foreground" : "text-foreground"}`}>
                      {outgoing ? "−" : "+"}{formatMoney(t.amount, currency)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Top-up dialog */}
      <Dialog open={dialogOpen} onOpenChange={(o) => { if (!submitting) setDialogOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add money to your wallet</DialogTitle>
            <DialogDescription>
              Transfer the amount to the account below, then upload your deposit slip. We&apos;ll verify it and add the money to your wallet.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="topup-amount">Amount</Label>
              <Input
                id="topup-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                autoFocus
              />
              <p className={`text-xs ${amountError ? "text-destructive" : "text-muted-foreground"}`}>
                {amountError || `Minimum ${formatMoney(min, currency)} · current balance ${formatMoney(balance, currency)}`}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {quickAmounts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${Number(amount) === q
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/70 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    }`}
                >
                  {formatMoney(q, currency)}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-border/70 bg-muted/40 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Building2 className="h-3.5 w-3.5" /> Deposit to this account
              </p>
              <dl className="mt-2 space-y-1 text-muted-foreground">
                <div className="flex justify-between gap-4"><dt>Account name</dt><dd className="text-right font-medium text-foreground">{BANK_DEPOSIT_ACCOUNT.accountName}</dd></div>
                <div className="flex justify-between gap-4"><dt>Bank</dt><dd className="text-right font-medium text-foreground">{BANK_DEPOSIT_ACCOUNT.bankName}</dd></div>
                <div className="flex justify-between gap-4"><dt>Account no.</dt><dd className="text-right font-medium text-foreground">{BANK_DEPOSIT_ACCOUNT.accountNumber}</dd></div>
                <div className="flex justify-between gap-4"><dt>Branch</dt><dd className="text-right font-medium text-foreground">{BANK_DEPOSIT_ACCOUNT.branch}</dd></div>
              </dl>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="topup-slip">Deposit slip</Label>
              <label
                htmlFor="topup-slip"
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border/70 bg-background/40 px-4 py-3 text-sm transition-colors hover:bg-muted/50"
              >
                <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">
                  {slip ? slip.name : "Upload a photo of your bank slip (JPG or PNG)"}
                </span>
              </label>
              <input
                id="topup-slip"
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setSlip(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => { setDialogOpen(false); setSlip(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="hero" onClick={topUp} disabled={!canSubmit}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit slip
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentWallet;
