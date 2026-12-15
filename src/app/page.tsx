import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  Building2,
  CheckCircle2,
  Clock3,
  Headphones,
  Lock,
  MessageSquareQuote,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { DemoSubmitButton } from "@/components/landing/demo-button";
import { MobileNav } from "@/components/landing/mobile-nav";
import { ScenarioShowcase } from "@/components/landing/scenario-showcase";
import { OAuthLanding } from "@/components/oauth-landing";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

const STEPS = [
  {
    number: "01",
    title: "Describe once. Draft in 15 seconds.",
    description:
      "Type a single sentence about the situation your team struggles with. Our AI drafts the character, public briefing, hidden instructions, and a 3–5 skill rubric — ready to tweak or build from scratch.",
    tag: "AI Persona Studio",
    icon: Sparkles,
  },
  {
    number: "02",
    title: "Speak live — the AI persona talks right back.",
    description:
      "Assign personas with due dates or publish them to your company library. Employees talk aloud into their mic while the AI listens, answers out loud in character, and yields mid-sentence if interrupted — just like a real call. Text mode is built in too.",
    tag: "Live Voice-to-Voice + Text",
    icon: Mic,
  },
  {
    number: "03",
    title: "Coach with quotes, not gut feel.",
    description:
      "Every session ends with an evidence-based scorecard tied directly to your rubric. Employees see exact lines they spoke as evidence plus concrete next-step tips, while managers track readiness across the team.",
    tag: "Evidence Scorecards",
    icon: MessageSquareQuote,
  },
];

const TEAMS = [
  {
    icon: Headphones,
    title: "Customer Support",
    description:
      "De-escalate angry refund requests, repeat shipping failures, and outage calls before new agents ever pick up a live queue.",
  },
  {
    icon: TrendingUp,
    title: "Sales & Account Teams",
    description:
      "Drill discovery questions, budget pushback, and burned-by-a-past-vendor objections without burning real pipeline.",
  },
  {
    icon: UserCheck,
    title: "HR & IT Onboarding",
    description:
      "Practice tough 1-on-1 feedback, policy conversations, and jargon-free help desk calls so new hires ramp with confidence.",
  },
];

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-foreground">
      <OAuthLanding />

      {/* Sticky commercial navigation */}
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="inline-flex shrink-0 items-center gap-2 font-semibold tracking-tight sm:gap-2.5">
            <BrandMark className="size-7 sm:size-8" />
            <span className="text-[15px]">PersonaStudio</span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm text-muted-foreground md:flex"
          >
            <a href="#how-it-works" className="transition-colors hover:text-foreground">
              How it works
            </a>
            <a href="#scenarios" className="transition-colors hover:text-foreground">
              Scenarios
            </a>
            <Link href="/pricing" className="transition-colors hover:text-foreground">
              Pricing
            </Link>
            <a href="#demo" className="font-medium text-brand-text transition-colors hover:text-brand">
              Try live demo
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <Link
              href="/signin"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "hidden text-muted-foreground hover:text-foreground sm:inline-flex",
              )}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className={cn(
                buttonVariants({ size: "sm" }),
                "hidden px-3.5 sm:inline-flex",
              )}
            >
              Create company
            </Link>
            <MobileNav />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero section */}
        <section className="relative overflow-hidden border-b border-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(217,93,57,0.08),transparent_42%),radial-gradient(circle_at_88%_20%,rgba(15,118,110,0.07),transparent_38%)] dark:bg-[radial-gradient(circle_at_15%_15%,rgba(226,106,70,0.14),transparent_44%),radial-gradient(circle_at_88%_20%,rgba(45,212,191,0.10),transparent_40%)]"
          />

          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-10 lg:py-24">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-canvas-elevated/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
                <span className="size-2 shrink-0 rounded-full bg-brand" />
                Live Voice-to-Voice &amp; Text Roleplay for Teams
              </div>

              <h1 className="mt-5 text-[2.15rem] leading-[1.08] font-semibold tracking-tight text-foreground sm:mt-6 sm:text-5xl lg:text-[3.1rem]">
                Rehearse the hard talks.
                <br />
                <span className="text-brand">Own the real ones.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:mt-6 sm:text-lg">
                Make every employee&apos;s first high-stakes call feel like their fiftieth. Describe
                a workplace scenario and PersonaStudio drafts a lifelike AI persona in 15 seconds —
                employees speak aloud and the AI talks back in real time (or practice by text),
                ending every call with a quote-backed scorecard.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href="/signup"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "h-11 w-full rounded-xl px-5 text-sm font-medium shadow-sm sm:w-auto",
                  )}
                >
                  Create your company
                  <ArrowRight className="ml-1 size-4" />
                </Link>
                <a
                  href="#demo"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-11 w-full rounded-xl bg-canvas-elevated px-5 text-sm font-medium text-foreground hover:bg-canvas-subtle sm:w-auto",
                  )}
                >
                  Try the live demo
                </a>
              </div>

              <dl className="mt-8 grid max-w-lg grid-cols-2 gap-x-5 gap-y-4 border-t border-border pt-6 sm:mt-9 sm:grid-cols-3 sm:gap-4">
                <div>
                  <dt className="text-xs text-muted-foreground">Persona setup</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap text-foreground">
                    ~15 sec
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Text / Voice cost</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap text-foreground">
                    $0.003 / $0.06
                  </dd>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <dt className="text-xs text-muted-foreground">Workspace privacy</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap text-teal">
                    Private per team
                  </dd>
                </div>
              </dl>
            </div>

            {/* Hero bespoke illustration */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-border bg-canvas-elevated shadow-[0_18px_50px_-24px_rgba(24,24,27,0.22)] dark:shadow-[0_22px_55px_-24px_rgba(0,0,0,0.75)]">
                <div className="relative bg-[#FAF9F6] p-2 sm:p-3 dark:bg-[#EFECE4]">
                  <Image
                    src="/illustrations/hero-roleplay.jpg"
                    alt="Editorial illustration of an employee wearing a headset on a rehearsal stage speaking across flowing voice waves to three illuminated geometric-mesh AI workplace personas"
                    width={1344}
                    height={756}
                    priority
                    sizes="(max-width: 1024px) 100vw, 560px"
                    className="h-auto w-full rounded-xl dark:brightness-[0.94] dark:contrast-[1.03]"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-canvas-elevated px-4 py-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <AudioLines className="size-3.5 text-brand" />
                    You speak, the AI talks back — natural two-way voice calls
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Voice &amp; Text · Instant Scorecard
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Zero-friction live demo band */}
        <section id="demo" className="scroll-mt-20 border-b border-border bg-canvas-elevated py-12 sm:py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-2xl border border-border bg-canvas p-5 sm:p-8">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-xl">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-text">
                    <Building2 className="size-3.5" />
                    Instant Sandbox · No Sign-Up Needed
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                    Step inside Northwind Support (Demo)
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Explore both sides of PersonaStudio in one click — preloaded with three real
                    workplace scenarios. The demo company is shared with other visitors.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:w-[470px] lg:shrink-0">
                  <div className="flex flex-col justify-between rounded-xl border border-border bg-canvas-elevated p-4">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Admin view</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Draft personas with AI, edit hidden briefs &amp; rubrics, invite and assign
                        team members.
                      </p>
                    </div>
                    <DemoSubmitButton
                      action="/api/demo/admin"
                      label="Try as Admin"
                      busyLabel="Opening Admin demo…"
                    />
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-border bg-canvas-elevated p-4">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Employee view</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        See assigned scenarios, review public briefings &amp; rubrics, and browse
                        the practice library.
                      </p>
                    </div>
                    <DemoSubmitButton
                      action="/api/demo/employee"
                      label="Try as Employee"
                      busyLabel="Opening Employee demo…"
                      variant="outline"
                      className="bg-canvas hover:bg-canvas-subtle"
                    />
                  </div>
                </div>
              </div>

              <Suspense fallback={null}>
                <DemoNotice searchParams={searchParams} />
              </Suspense>
            </div>
          </div>
        </section>

        {/* How it works: 3-step core loop */}
        <section id="how-it-works" className="scroll-mt-20 border-b border-border py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-text">
                How PersonaStudio works
              </p>
              <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                From a one-line prompt to team-wide confidence.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                Traditional roleplay costs manager hours, feels awkward in front of peers, and
                produces inconsistent feedback. PersonaStudio makes high-stakes practice repeatable,
                private, and measurable.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.number}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-canvas-elevated p-6 shadow-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-canvas text-brand ring-1 ring-border">
                          <Icon className="size-5" />
                        </span>
                        <span className="font-mono text-xs font-semibold text-muted-foreground/70">
                          {step.number}
                        </span>
                      </div>
                      <h3 className="mt-5 text-lg font-semibold tracking-tight text-foreground">
                        {step.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                    <div className="mt-6 border-t border-border/70 pt-4">
                      <span className="text-xs font-medium text-muted-foreground">{step.tag}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Feature deep-dives with bespoke editorial illustrations */}
        <section className="border-b border-border bg-canvas-elevated py-14 sm:py-20">
          <div className="mx-auto max-w-6xl space-y-16 px-4 sm:space-y-24 sm:px-6">
            {/* Deep-Dive 1: Two-sided personas */}
            <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-6">
                <div className="overflow-hidden rounded-2xl border border-border bg-[#FAF9F6] p-3 shadow-xs dark:bg-[#EFECE4]">
                  <Image
                    src="/illustrations/two-sided-persona.jpg"
                    alt="Editorial split-stage illustration showing a public employee briefing on the left separated by a locked glass partition from hidden AI character mood and curveball controls on the right"
                    width={1152}
                    height={864}
                    sizes="(max-width: 1024px) 100vw, 540px"
                    className="h-auto w-full rounded-xl dark:brightness-[0.94] dark:contrast-[1.03]"
                  />
                </div>
              </div>

              <div className="lg:col-span-6">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-text">
                  <Lock className="size-3.5" />
                  Realistic by design
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
                  Two-sided personas. Employees never peek behind the curtain.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                  Real customers don&apos;t hand you a script of their hidden objections before a
                  call. Every PersonaStudio scenario separates what the learner reads from how the
                  AI behaves — keeping curveballs and triggers locked behind the scenes.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Admin-only character notes:</strong>{" "}
                      backstory, mood triggers, and realistic curveballs stay strictly visible to
                      admins — never exposed to employees before or during practice.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Private to your company:</strong>{" "}
                      every organization gets an isolated workspace so your scenarios, transcripts,
                      and coaching scores remain confidential.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Full editorial control:</strong>{" "}
                      draft with AI in 15 seconds, then refine any line manually before assigning to
                      your team.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Deep-Dive 2: Quote-backed scorecards */}
            <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="order-2 lg:order-1 lg:col-span-6">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal">
                  <MessageSquareQuote className="size-3.5" />
                  Objective coaching at scale
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
                  Scorecards backed by exact quotes — never vague praise.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                  As the employee and AI persona talk back and forth, every spoken turn is
                  transcribed automatically during the call. When the session ends, PersonaStudio
                  scores that transcript against your rubric — citing exact lines the employee said
                  and rewarding real skill instead of simply caving in.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Evidence-first grading:</strong>{" "}
                      every criterion score cites verbatim quotes from the live call transcript
                      alongside one clear, actionable coaching tip.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Skill over capitulation:</strong>{" "}
                      rubrics are designed to score empathy, ownership, discovery, and clear next
                      steps — not giving away unwarranted refunds.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" />
                    <span>
                      <strong className="font-semibold text-foreground">Consistent, auditable coaching:</strong>{" "}
                      both live voice calls and text practice sessions are transcribed and graded
                      against the same standard, giving managers a clear view of team readiness.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="order-1 lg:order-2 lg:col-span-6">
                <div className="overflow-hidden rounded-2xl border border-border bg-[#FAF9F6] p-3 shadow-xs dark:bg-[#EFECE4]">
                  <Image
                    src="/illustrations/scorecard-coaching.jpg"
                    alt="Editorial illustration of conversation ribbons passing through a magnifying lens and crystallizing into scorecard cards with checkmarks and rising skill bars"
                    width={1152}
                    height={864}
                    sizes="(max-width: 1024px) 100vw, 540px"
                    className="h-auto w-full rounded-xl dark:brightness-[0.94] dark:contrast-[1.03]"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive scenario showcase */}
        <section id="scenarios" className="scroll-mt-20 border-b border-border py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-text">
                Interactive preview
              </p>
              <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                See how a two-sided scenario works.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                Explore three illustrative examples across support, sales, and HR. Switch
                perspectives to compare what the employee sees, what stays locked backstage for the
                AI, and how a spoken call turns into quote-backed feedback — while keeping our live
                demo scenarios spoiler-free.
              </p>
            </div>

            <div className="mt-10">
              <ScenarioShowcase />
            </div>
          </div>
        </section>

        {/* Commercial scale: Who it's for + Unit economics */}
        <section id="economics" className="scroll-mt-20 border-b border-border bg-canvas-elevated py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-12 lg:grid-cols-12">
              {/* Teams */}
              <div className="lg:col-span-7">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-text">
                  <Users className="size-3.5" />
                  Built for customer-facing teams
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-foreground">
                  One studio for every conversation that moves revenue or retention.
                </h2>
                <div className="mt-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
                  {TEAMS.map((team) => {
                    const Icon = team.icon;
                    return (
                      <div
                        key={team.title}
                        className="flex items-start gap-4 rounded-xl border border-border bg-canvas p-4"
                      >
                        <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-canvas-elevated text-brand ring-1 ring-border">
                          <Icon className="size-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">{team.title}</h3>
                          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                            {team.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Transparent unit economics */}
              <div className="lg:col-span-5">
                <div className="flex h-full flex-col justify-between rounded-2xl border border-border bg-canvas p-6 sm:p-7">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal">
                      <ShieldCheck className="size-3.5" />
                      Commercial unit economics
                    </p>
                    <h3 className="mt-2.5 text-2xl font-semibold tracking-tight text-foreground">
                      Priced in pennies, with zero idle cost.
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      Pay only for the practice sessions your team runs — no costly coaching hours,
                      no idle overhead, and built-in daily usage controls.
                    </p>

                    <div className="mt-6 space-y-3">
                      <div className="flex items-baseline justify-between rounded-xl border border-border bg-canvas-elevated px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            Text practice + scorecard
                          </p>
                          <p className="text-xs text-muted-foreground">
                            A full text roleplay with quote-backed feedback
                          </p>
                        </div>
                        <span className="font-mono text-lg font-semibold text-foreground">
                          ~$0.003
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between rounded-xl border border-border bg-canvas-elevated px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            5-min live voice call + scorecard
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Two-way spoken conversation with live transcript &amp; scoring
                          </p>
                        </div>
                        <span className="font-mono text-lg font-semibold text-foreground">
                          ~$0.06
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between rounded-xl border border-border bg-canvas-elevated px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            Idle cost per company
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Nothing billed when your team isn&apos;t practicing
                          </p>
                        </div>
                        <span className="font-mono text-lg font-semibold text-teal">$0</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
                    <Clock3 className="size-3.5 shrink-0 text-brand" />
                    <span>
                      Measured on real sessions. Built-in daily limits keep budgets predictable.{" "}
                      <Link href="/pricing" className="font-medium text-brand-text underline-offset-4 hover:underline">
                        See plans
                      </Link>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
              <BrandMark className="size-7" />
              <span>PersonaStudio</span>
            </Link>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Rehearse the hard talks. Own the real ones.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-muted-foreground">
            <Link href="/signin" className="py-2 hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="py-2 hover:text-foreground">
              Get started
            </Link>
            <Link href="/pricing" className="py-2 hover:text-foreground">
              Pricing
            </Link>
            <a
              href="https://github.com/Rubaraj/personastudio"
              target="_blank"
              rel="noreferrer"
              className="py-2 hover:text-foreground"
            >
              GitHub (MIT)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

async function DemoNotice({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { demo } = await searchParams;
  if (demo !== "unavailable") return null;
  return (
    <p role="status" className="mt-4 text-sm font-medium text-destructive">
      The demo isn&apos;t available right now. Please try again in a few minutes.
    </p>
  );
}
