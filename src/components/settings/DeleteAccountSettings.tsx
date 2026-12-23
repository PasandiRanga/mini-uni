'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Trash2 } from "lucide-react";

/**
 * Settings row for deleting the account. Shows what still needs settling
 * (open classes, wallet money…) before it's allowed, then confirms with the
 * password, or with DELETE for accounts that sign in with Google.
 */
export const DeleteAccountSettings = () => {
  const { logout } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blockers, setBlockers] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    setOpen(true);
    setConfirm("");
    setError("");
    setBlockers(null);
    setChecking(true);
    try {
      const res = await fetch("/api/auth/account");
      const data = await res.json();
      setBlockers(res.ok ? data.blockers || [] : ["Couldn't check your account. Try again in a moment."]);
    } catch {
      setBlockers(["Couldn't check your account. Try again in a moment."]);
    } finally {
      setChecking(false);
    }
  };

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        // The server checks the password, or DELETE when the account has none.
        body: JSON.stringify({ password: confirm, confirmText: confirm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.blockers) setBlockers(data.blockers);
        throw new Error(data?.error || "Couldn't delete your account");
      }
      setOpen(false);
      toast({ title: "Your account has been deleted" });
      await logout().catch(() => {});
      router.push("/");
    } catch (err: any) {
      setError(err?.message || "Couldn't delete your account");
    } finally {
      setDeleting(false);
    }
  };

  const blocked = !!blockers && blockers.length > 0;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 max-w-md">
        <p className="text-sm font-medium">Delete account</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Permanently removes your personal details and signs you out. Records of past classes and payments are kept without your name.
        </p>
      </div>
      <Button variant="outline" className="gap-2 text-destructive hover:text-destructive" onClick={start}>
        <Trash2 className="h-4 w-4" /> Delete account
      </Button>

      <Dialog open={open} onOpenChange={(o) => { if (!deleting) setOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This can&apos;t be undone. Your name, email, phone, profile and documents are erased and you can&apos;t sign in again.
            </DialogDescription>
          </DialogHeader>

          {checking ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking your account…</p>
          ) : blocked ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">Before you can delete it:</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {blockers!.map((b) => <li key={b}>{b}</li>)}
              </ul>
            </div>
          ) : (
            <form id="delete-account-form" onSubmit={remove} className="space-y-1.5">
              <label htmlFor="delete-confirm" className="text-sm font-medium">Your password</label>
              <Input
                id="delete-confirm"
                type="password"
                autoComplete="current-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">If you sign in with Google, type DELETE instead.</p>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            </form>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={deleting}>Keep my account</Button>
            {!checking && !blocked && (
              <Button type="submit" form="delete-account-form" variant="destructive" disabled={deleting || !confirm} className="gap-2">
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete permanently
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
