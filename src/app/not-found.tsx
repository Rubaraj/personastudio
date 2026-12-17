import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

export const metadata = {
  title: "Page not found · PersonaStudio",
};

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-foreground">
      <SiteHeader>
        <Link
          href="/signin"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "text-muted-foreground hover:text-foreground",
          )}
        >
          Sign in
        </Link>
      </SiteHeader>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-16 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(217,93,57,0.08),transparent_48%),radial-gradient(circle_at_80%_75%,rgba(15,118,110,0.06),transparent_42%)] dark:bg-[radial-gradient(circle_at_50%_30%,rgba(226,106,70,0.14),transparent_48%),radial-gradient(circle_at_80%_75%,rgba(45,212,191,0.10),transparent_42%)]"
        />

        <div className="relative mx-auto flex w-full max-w-lg flex-col items-center text-center">
          {/* Interrupted voice waveform */}
          <svg
            viewBox="0 0 240 52"
            fill="none"
            aria-hidden="true"
            className="mb-5 h-12 w-56 sm:w-60"
          >
            <path
              d="M4 26H48L58 12L68 40L78 18L88 26H100"
              className="stroke-foreground/80"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M107 26H133"
              className="stroke-brand"
              strokeWidth="2.2"
              strokeDasharray="4 6"
              strokeLinecap="round"
            />
            <path
              d="M140 26H156L164 17L174 35L182 26H236"
              className="stroke-teal/65"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="120" cy="26" r="4.5" className="fill-brand" />
          </svg>

          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-canvas-elevated px-3 py-1 font-mono text-xs font-medium text-brand-text shadow-xs">
            <span className="size-1.5 rounded-full bg-brand" />
            404 · Signal lost
          </span>

          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            This line went quiet.
          </h1>

          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            We couldn&apos;t find that page — the link may be mistyped, moved, or not part of your
            workspace.
          </p>

          <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
            <Link
              href="/"
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 w-full rounded-xl px-5 text-sm font-medium shadow-sm sm:w-auto",
              )}
            >
              <ArrowLeft className="mr-1 size-4" />
              Go home
            </Link>
            <Link
              href="/#demo"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-11 w-full rounded-xl bg-canvas-elevated px-5 text-sm font-medium text-foreground hover:bg-canvas-subtle sm:w-auto",
              )}
            >
              Try live demo
              <ArrowRight className="ml-1 size-4" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
