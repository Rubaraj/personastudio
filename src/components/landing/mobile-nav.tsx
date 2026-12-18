"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

// Full paths, so the menu also works from /pricing (on the home page they just scroll).
const NAV_LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#scenarios", label: "Scenarios" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#demo", label: "Try live demo", accent: true },
];

/** Compact mobile menu drawer for the public pages' sticky header (< md). */
export function MobileNav({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="md:hidden">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="landing-mobile-menu"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        className="size-9 text-muted-foreground hover:text-foreground"
      >
        {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
      </Button>

      {open ? (
        <div
          id="landing-mobile-menu"
          className="fixed inset-x-0 top-16 z-50 border-b border-border bg-canvas px-4 pb-5 pt-3 shadow-lg"
        >
          <nav aria-label="Mobile navigation" className="mx-auto grid max-w-6xl gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={item.href === current ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-canvas-subtle",
                  item.accent ? "text-brand-text" : "text-foreground",
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mx-auto mt-3 grid max-w-6xl gap-2 border-t border-border pt-3 sm:hidden">
            <Link
              href="/signin"
              onClick={() => setOpen(false)}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-10 w-full rounded-xl bg-canvas-elevated text-sm font-medium",
              )}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              onClick={() => setOpen(false)}
              className={cn(buttonVariants(), "h-10 w-full rounded-xl text-sm font-medium")}
            >
              Create company
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
