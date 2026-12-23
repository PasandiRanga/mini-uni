import React, { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type Message = { id: string; body: string; createdAt: string; mine: boolean; readAt?: string | null };

/**
 * The note thread between the student and teacher of one class. Loads when
 * opened (and marks the other side's messages read); not live chat.
 */
const ClassMessages: React.FC<{ bookingId: string; otherName: string; onRead?: () => void }> = ({ bookingId, otherName, onRead }) => {
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [canSend, setCanSend] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/messages`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error);
      setMessages(data.messages || []);
      setCanSend(!!data.canSend);
      onRead?.();
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [bookingId, onRead]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't send");
      setMessages((prev) => [...prev, data]);
      setDraft("");
    } catch (err: any) {
      toast({ title: "Message not sent", description: err?.message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Messages</p>
      <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-border/70 bg-muted/20 p-3">
        {loading && messages.length === 0 ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : failed ? (
          <p className="text-xs text-muted-foreground">
            Couldn&apos;t load messages.{" "}
            <button type="button" onClick={load} className="text-primary underline-offset-2 hover:underline">Try again</button>
          </p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted-foreground">No messages yet. Send {otherName || "them"} a note about this class.</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-primary text-primary-foreground" : "bg-background border border-border/70"}`}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <p className={`mt-1 text-[10px] ${m.mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                  {format(new Date(m.createdAt), "MMM d, h:mm a")}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
      {canSend ? (
        <form onSubmit={send} className="flex items-end gap-2">
          <label htmlFor={`msg-${bookingId}`} className="sr-only">Message</label>
          <textarea
            id={`msg-${bookingId}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement)?.requestSubmit(); }
            }}
            placeholder="Write a message…"
            rows={2}
            maxLength={2000}
            className="min-h-[2.5rem] flex-1 resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <Button type="submit" size="sm" variant="hero" className="h-9" disabled={sending || !draft.trim()} aria-label="Send message">
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          </Button>
        </form>
      ) : (
        !loading && !failed && <p className="text-xs text-muted-foreground">Messaging for this class has closed.</p>
      )}
    </div>
  );
};

export default ClassMessages;
