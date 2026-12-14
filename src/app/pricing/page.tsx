import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { formatPrice, getPricingPlans, type PricingPlan } from "@/lib/pricing";
import { cn } from "cn";

export const metadata = {
  title: "Pricing · PersonaStudio",
  description: "Simple per-employee plans for AI roleplay practice by text and live voice.",
};

// What a practice costs us to run, measured Dec 14, 2026 (docs/COSTS.md).
const UNIT_COSTS = [
  { label: "Text practice with scorecard", value: "$0.003" },
  { label: "5-minute voice practice with scorecard", value: "$0.06" },
  { label: "AI-drafted persona", value: "$0.002" },
];

const QUESTIONS = [
  {
    q: "Can I try it before choosing a plan?",
    a: "Yes. The live demo opens a shared sample company with one click, no account needed. Starter is free for up to 5 employees.",
  },
  {
    q: "What counts as a voice minute?",
    a: "The length of a live voice call with a persona. Text practice is unlimited on paid plans and doesn't use voice minutes.",
  },
  {
    q: "Is my team's practice private?",
    a: "Each company only ever sees its own personas, practice and scores. The database enforces it, not just the app.",
  },
  {
    q: "Can we pay today?",
    a: "Not yet: PersonaStudio is in early access, so no payment is taken. These are the plans we intend to launch with.",
  },
];

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="inline-flex shrink-0 items-center gap-2 font-semibold tracking-tight sm:gap-2.5">
            <BrandMark className="size-7 sm:size-8" />
            <span className="text-[15px]">PersonaStudio</span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
            <Link href="/#how-it-works" className="transition-colors hover:text-foreground">
              How it works
            </Link>
            <Link href="/#scenarios" className="transition-colors hover:text-foreground">
              Scenarios
            </Link>
            <Link href="/pricing" aria-current="page" className="font-medium text-foreground">
              Pricing
            </Link>
            <Link href="/#demo" className="font-medium text-brand-text transition-colors hover:text-brand">
              Try live demo
            </Link>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <Link
              href="/signin"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground hover:text-foreground")}
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 pt-14 pb-10 text-center sm:px-6 sm:pt-20">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-text">Pricing</p>
            <h1 className="mx-auto mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Practice that pays for itself after one better conversation.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted-foreground text-pretty">
              Per employee, per month. Start free with text practice; add live voice when your team is ready to
              rehearse out loud.
            </p>
          </div>

          <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
            <Suspense fallback={<PlansSkeleton />}>
              <Plans />
            </Suspense>
          </div>
        </section>

        <section className="border-b border-border bg-canvas-elevated py-14 sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal">
                <ShieldCheck className="size-3.5" />
                Open unit economics
              </p>
              <h2 className="mt-2.5 text-2xl font-semibold tracking-tight">What a practice costs us to run</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Measured from real sessions on AWS (Amazon Bedrock and Nova Sonic), not estimated. Even a heavy Team
                user stays far below the plan price, and nothing is billed while your team isn&apos;t practising.
              </p>
            </div>
            <dl className="grid gap-3 lg:col-span-7">
              {UNIT_COSTS.map((c) => (
                <div
                  key={c.label}
                  className="flex items-baseline justify-between gap-4 rounded-xl border border-border bg-canvas px-4 py-3.5"
                >
                  <dt className="text-sm font-medium">{c.label}</dt>
                  <dd className="font-mono text-lg font-semibold">{c.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="py-14 sm:py-16">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight">Questions</h2>
            <dl className="mt-6 divide-y divide-border border-y border-border">
              {QUESTIONS.map((item) => (
                <div key={item.q} className="py-5">
                  <dt className="font-medium">{item.q}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.a}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link href="/#demo" className={cn(buttonVariants(), "h-10 rounded-xl px-5")}>
                Try the live demo
                <ArrowRight className="size-4" />
              </Link>
              <Link href="/signup" className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-xl px-5")}>
                Create your company
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:px-6">
          <span>Prices in US dollars, before tax.</span>
          <Link href="/" className="py-2 hover:text-foreground">
            ← Back to PersonaStudio
          </Link>
        </div>
      </footer>
    </div>
  );
}

async function Plans() {
  await connection(); // load the plans when someone visits, never while building
  const plans = await getPricingPlans();
  if (!plans || plans.length === 0) {
    return (
      <p role="status" className="mx-auto max-w-md rounded-xl border border-border bg-canvas-elevated p-6 text-center text-sm">
        Our plans are being updated. Please check back in a few minutes, or{" "}
        <Link href="/#demo" className="underline underline-offset-4">
          try the live demo
        </Link>{" "}
        meanwhile.
      </p>
    );
  }
  return (
    <div
      className={cn(
        "grid gap-5",
        plans.length >= 3 ? "md:grid-cols-3" : plans.length === 2 ? "md:mx-auto md:max-w-3xl md:grid-cols-2" : "mx-auto max-w-sm",
      )}
    >
      {plans.map((plan) => (
        <PlanCard key={plan.id} plan={plan} />
      ))}
    </div>
  );
}

function PlanCard({ plan }: { plan: PricingPlan }) {
  const external = !plan.ctaHref.startsWith("/");
  const ctaClass = cn(
    buttonVariants({ variant: plan.highlighted ? "default" : "outline" }),
    "mt-6 h-10 w-full rounded-xl text-sm font-medium",
  );
  return (
    <article
      aria-labelledby={`plan-${plan.id}`}
      className={cn(
        "relative flex flex-col rounded-2xl border bg-canvas-elevated p-6 text-left sm:p-7",
        plan.highlighted ? "border-brand shadow-lg ring-1 ring-brand" : "border-border",
      )}
    >
      {plan.highlighted ? (
        <span className="absolute -top-3 left-6 rounded-full bg-brand px-2.5 py-0.5 text-xs font-semibold text-white">
          Most popular
        </span>
      ) : null}
      <h2 id={`plan-${plan.id}`} className="text-lg font-semibold">
        {plan.name}
      </h2>
      {plan.tagline ? <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p> : null}
      <p className="mt-5 flex items-baseline gap-2">
        <span className="text-4xl font-semibold tracking-tight">{formatPrice(plan)}</span>
        <span className="text-sm text-muted-foreground">{plan.priceUnit}</span>
      </p>
      <ul className="mt-6 grid gap-2.5 text-sm">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden="true" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        {external ? (
          <a href={plan.ctaHref} className={ctaClass} rel="noreferrer">
            {plan.ctaLabel}
          </a>
        ) : (
          <Link href={plan.ctaHref} className={ctaClass}>
            {plan.ctaLabel}
          </Link>
        )}
      </div>
    </article>
  );
}

function PlansSkeleton() {
  return (
    <div className="grid gap-5 md:grid-cols-3" role="status" aria-label="Loading plans">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-96 animate-pulse rounded-2xl border border-border bg-canvas-elevated" />
      ))}
    </div>
  );
}
