'use client';

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

export interface PostActionsPost {
  id: string;
  title?: string;
  subject?: string;
  user?: { id?: string };
}

/**
 * Share control for a post card: opens a small dialog with the post's public
 * link and a one-tap copy. The link points at /post/<id>, which opens the post
 * for anyone who follows it.
 */
const PostActions = ({ post }: { post: PostActionsPost }) => {
  const { toast } = useToast();
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Built on the client so it carries the current origin; empty on the server.
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined") setUrl(`${window.location.origin}/post/${post.id}`);
  }, [post.id]);

  // Reset the "Copied" state each time the dialog opens.
  useEffect(() => {
    if (shareOpen) setCopied(false);
  }, [shareOpen]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked (e.g. insecure context): select the text so the user can copy it.
      inputRef.current?.select();
      toast({ title: "Copy the link", description: "Press Ctrl/Cmd + C to copy." });
    }
  };

  return (
    <>
      <div className="flex items-center">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2 text-muted-foreground"
          onClick={() => setShareOpen(true)}
          aria-label="Share"
        >
          <Share2 className="h-4 w-4" />
          <span className="text-xs">Share</span>
        </Button>
      </div>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Share this post</DialogTitle>
            <DialogDescription className="truncate">{post.title || post.subject || "A class on MiniUni"}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input ref={inputRef} readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="flex-1" aria-label="Post link" />
            <Button type="button" variant={copied ? "outline" : "hero"} onClick={copy} className="shrink-0 gap-1.5">
              {copied ? <><Check className="h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy link</>}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Anyone with this link can open the post.</p>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PostActions;
