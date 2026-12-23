'use client';

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/currency";

type Receipt = {
  receiptNumber: string;
  label: string;
  amount: number;
  currency: string;
  description?: string | null;
  reference?: string | null;
  date: string;
  customer: { name: string; email: string };
  booking: { title: string; classType: string; startTime?: string; teacher: string; student: string } | null;
  payout: { status: string; bankName?: string | null; accountEnding?: string | null; paidAt?: string | null } | null;
};

const Row = ({ label, value }: { label: string; value?: string | null }) =>
  value ? (
    <div className="flex justify-between gap-6 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  ) : null;

/** A printable receipt for one wallet transaction ("Print / Save as PDF"). */
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/wallets/transactions/${id}/receipt`)
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 401 ? "Sign in to see this receipt." : data?.error || "Couldn't load this receipt.");
        setReceipt(data);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-center">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Link href="/auth" className="mt-4 inline-block text-sm text-primary underline-offset-2 hover:underline">Sign in</Link>
      </main>
    );
  }
  if (!receipt) return <main className="mx-auto max-w-xl px-6 py-16 text-sm text-muted-foreground">Loading receipt…</main>;

  return (
    <main className="mx-auto max-w-xl px-6 py-10 print:py-0">
      <div className="mb-6 flex justify-end print:hidden">
        <Button variant="outline" size="sm" className="gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print or save as PDF
        </Button>
      </div>
      <article className="rounded-2xl border border-border/70 bg-card p-8 print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <p className="text-lg font-semibold tracking-tight">MiniUni</p>
            <p className="text-xs text-muted-foreground">Online tutoring, Sri Lanka</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold">Receipt</p>
            <p className="text-xs text-muted-foreground">{receipt.receiptNumber}</p>
            <p className="text-xs text-muted-foreground">{format(new Date(receipt.date), "d MMMM yyyy, h:mm a")}</p>
          </div>
        </header>

        <div className="py-6 text-center">
          <p className="text-sm text-muted-foreground">{receipt.label}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{formatMoney(receipt.amount, receipt.currency)}</p>
        </div>

        <dl className="divide-y divide-border/60 border-t border-border/60">
          <Row label="Account holder" value={receipt.customer.name} />
          <Row label="Email" value={receipt.customer.email} />
          {receipt.booking && (
            <>
              <Row label="Class" value={receipt.booking.title} />
              <Row label="Type" value={receipt.booking.classType === "GROUP" ? "Group class" : "One-to-one class"} />
              <Row label="Class time" value={receipt.booking.startTime ? format(new Date(receipt.booking.startTime), "d MMM yyyy, h:mm a") : null} />
              <Row label="Teacher" value={receipt.booking.teacher} />
              <Row label="Student" value={receipt.booking.student} />
            </>
          )}
          {receipt.payout && (
            <>
              <Row label="Bank" value={receipt.payout.bankName} />
              <Row label="Account" value={receipt.payout.accountEnding ? `•••• ${receipt.payout.accountEnding}` : null} />
              <Row label="Payout status" value={receipt.payout.status.charAt(0) + receipt.payout.status.slice(1).toLowerCase()} />
            </>
          )}
          <Row label="Details" value={receipt.description} />
          <Row label="Reference" value={receipt.reference} />
        </dl>

        <p className="mt-6 text-xs text-muted-foreground">
          This receipt records a movement in your MiniUni wallet. Keep it for your records.
        </p>
      </article>
    </main>
  );
}
