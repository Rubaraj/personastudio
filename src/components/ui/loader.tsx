import { BrandMark } from "@/components/brand-mark";
import { cn } from "cn";

const INLINE_BARS = [
  { delay: "0ms", height: "h-3" },
  { delay: "140ms", height: "h-4" },
  { delay: "280ms", height: "h-3" },
];

const BRAND_BARS = [
  { delay: "0ms", height: "h-3.5", tone: "bg-foreground/70" },
  { delay: "110ms", height: "h-5", tone: "bg-brand" },
  { delay: "220ms", height: "h-6", tone: "bg-foreground" },
  { delay: "330ms", height: "h-5", tone: "bg-teal" },
  { delay: "440ms", height: "h-3.5", tone: "bg-brand/80" },
];

/**
 * Compact 3-bar acoustic wave spinner for buttons, chat indicators, and status rows.
 * Pure CSS animation — works in both Server and Client Components.
 */
export function VoiceWave({
  size = "sm",
  tone = "current",
  className,
}: {
  size?: "xs" | "sm" | "md";
  tone?: "current" | "brand";
  className?: string;
}) {
  const heightClass = size === "xs" ? "h-3" : size === "md" ? "h-5" : "h-3.5";
  const barWidth = size === "xs" ? "w-[2px]" : size === "md" ? "w-[3px]" : "w-[2.5px]";
  const colorClass = tone === "brand" ? "bg-brand" : "bg-current";

  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center gap-[2.5px]", heightClass, className)}
    >
      {INLINE_BARS.map((bar, i) => (
        <span
          key={i}
          style={{ animationDelay: bar.delay }}
          className={cn("ps-wave-bar rounded-full", barWidth, colorClass, size === "md" ? bar.height : "h-full")}
        />
      ))}
    </span>
  );
}

/**
 * Signature PersonaStudio loading stage: breathing BrandMark + 5-bar dual-tone voice wave.
 * Use `variant="fullscreen"` for route-level overlays and `variant="section"` inside pages.
 */
export function BrandLoader({
  label = "Loading…",
  hint,
  variant = "section",
  className,
}: {
  label?: string;
  hint?: string;
  variant?: "section" | "fullscreen";
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        variant === "fullscreen"
          ? "min-h-[60dvh] px-4 py-16"
          : "rounded-2xl border border-border/80 bg-card/60 px-6 py-14",
        className,
      )}
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-3 rounded-2xl bg-[radial-gradient(circle,rgba(217,93,57,0.16),transparent_68%)] dark:bg-[radial-gradient(circle,rgba(226,106,70,0.22),transparent_68%)]"
        />
        <BrandMark className="ps-brand-breathe relative size-10" />
      </div>

      <div aria-hidden="true" className="mt-5 flex h-6 items-center gap-1.5">
        {BRAND_BARS.map((bar, i) => (
          <span
            key={i}
            style={{ animationDelay: bar.delay }}
            className={cn("ps-wave-bar w-1 rounded-full", bar.height, bar.tone)}
          />
        ))}
      </div>

      <p className="mt-4 text-sm font-medium text-foreground">{label}</p>
      {hint ? <p className="mt-1 max-w-xs text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Structural skeleton for the /app dashboard while server data streams in. */
export function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-2">
          <div className="h-7 w-52 animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-40 animate-pulse rounded-md bg-muted/80" />
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <VoiceWave size="xs" tone="brand" />
          Loading your workspace…
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {[0, 1].map((card) => (
          <div key={card} className="grid gap-4 rounded-xl border border-border bg-card p-5">
            <div className="grid gap-2">
              <div className="h-5 w-32 animate-pulse rounded-md bg-muted" />
              <div className="h-4 w-56 max-w-full animate-pulse rounded-md bg-muted/70" />
            </div>
            <div className="grid gap-3 pt-1">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-3">
                  <div className="h-4 w-2/3 animate-pulse rounded-md bg-muted/80" />
                  <div className="h-5 w-14 animate-pulse rounded-full bg-muted/70" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="grid gap-2">
            <div className="h-5 w-36 animate-pulse rounded-md bg-muted" />
            <div className="h-4 w-64 max-w-full animate-pulse rounded-md bg-muted/70" />
          </div>
          <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="grid gap-3 pt-1">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
              <div className="grid flex-1 gap-1.5">
                <div className="h-4 w-48 max-w-full animate-pulse rounded-md bg-muted/85" />
                <div className="h-3.5 w-64 max-w-full animate-pulse rounded-md bg-muted/60" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-full bg-muted/75" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
