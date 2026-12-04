'use client';

import { useCallback, useRef, useState } from "react";
import { Check, ChevronsUpDown, Lock, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

interface SuggestInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options?: readonly string[];
  /** Options under headings (e.g. state vs private). Used instead of `options`. */
  groups?: readonly { label: string; options: readonly string[] }[];
  placeholder?: string;
  searchPlaceholder?: string;
  /** Shows the value read-only with a lock, e.g. when another field decides it. */
  locked?: boolean;
}

/**
 * Pick from a list, or type your own: a select-style trigger that opens a
 * searchable list. When the search text doesn't match an option exactly, a
 * "Use '…'" entry lets the user keep what they typed.
 */
export function SuggestInput({
  id,
  value,
  onChange,
  options = [],
  groups,
  placeholder = "Select…",
  searchPlaceholder = "Search or type…",
  locked = false,
}: SuggestInputProps) {
  const sections = groups ?? [{ label: "", options }];
  const allOptions = sections.flatMap((g) => g.options);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wheelCleanup = useRef<(() => void) | undefined>(undefined);

  // The dropdown is portaled, so when it opens inside a scroll-locked dialog
  // (react-remove-scroll), the browser blocks wheel/trackpad scrolling on it —
  // only the scrollbar works. Drive the scroll ourselves so two-finger scroll
  // works everywhere; preventing default avoids double-scrolling when unlocked.
  // A callback ref (not an effect) because Radix mounts this list in a later
  // commit than the open state change, so an effect would see a null ref.
  const listRef = useCallback((el: HTMLDivElement | null) => {
    wheelCleanup.current?.();
    wheelCleanup.current = undefined;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight;
      if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) return;
      el.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    wheelCleanup.current = () => el.removeEventListener("wheel", onWheel);
  }, []);

  const typed = query.trim();
  const matchesOption = allOptions.some((o) => o.toLowerCase() === typed.toLowerCase());

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };

  const clear = () => {
    onChange("");
    setQuery("");
  };

  if (locked) {
    return (
      <div
        id={id}
        className="flex h-11 w-full items-center justify-between rounded-xl border border-input bg-muted/50 px-4 py-2 text-base text-muted-foreground md:text-sm"
      >
        <span className="truncate">{value}</span>
        <Lock className="ml-2 h-4 w-4 shrink-0 opacity-60" />
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative">
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            onKeyDown={(event) => {
              if (value && (event.key === "Backspace" || event.key === "Delete")) {
                event.preventDefault();
                clear();
              }
            }}
            className={cn(
              "flex h-11 w-full items-center justify-between rounded-xl border border-input bg-card px-4 py-2 text-left text-base shadow-soft transition-all duration-200 hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-ring md:text-sm",
              value && "pr-16",
            )}
          >
            <span className={cn("truncate", !value && "text-muted-foreground/70")}>{value || placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        {value && (
          <button
            type="button"
            aria-label={`Clear ${value}`}
            onClick={clear}
            className="absolute right-9 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        {/* Plain "contains" matching (it still finds "SLIIT" in "… (SLIIT)") and list
            order is kept, so loose fuzzy hits don't crowd out the obvious match. */}
        <Command
          shouldFilter
          filter={(itemValue, search) => (itemValue.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}
        >
          <CommandInput
            placeholder={searchPlaceholder}
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event) => {
              if (!query && value && (event.key === "Backspace" || event.key === "Delete")) {
                event.preventDefault();
                clear();
              }
            }}
          />
          <CommandList ref={listRef}>
            <CommandEmpty>Type to add your own.</CommandEmpty>
            {sections.map((group) => (
              <CommandGroup key={group.label} heading={group.label || undefined}>
                {group.options.map((option) => (
                  <CommandItem key={option} value={option} onSelect={() => choose(option)}>
                    <Check className={cn("mr-2 h-4 w-4", value === option ? "opacity-100" : "opacity-0")} />
                    {option}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {/* Last, so Enter picks the best listed match rather than the raw text. */}
            {typed && !matchesOption && (
              <CommandGroup>
                <CommandItem forceMount value={`__custom__${typed}`} onSelect={() => choose(typed)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Use &ldquo;{typed}&rdquo;
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
