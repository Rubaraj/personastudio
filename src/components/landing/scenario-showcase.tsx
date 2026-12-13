"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Eye,
  Headphones,
  Lock,
  MessageSquareQuote,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

type ScenarioId = "support" | "sales" | "onboarding";
type ViewTab = "employee" | "hidden" | "scorecard";

type ScenarioData = {
  id: ScenarioId;
  department: string;
  difficulty: "Hard" | "Medium" | "Easy";
  title: string;
  personaName: string;
  personaRole: string;
  briefing: string;
  rubric: { name: string; description: string; score: number }[];
  hiddenPreview: {
    startingMood: string;
    whatCalmsThem: string;
    curveball: string;
  };
  scorecardSample: {
    overall: string;
    quote: string;
    evidenceCriterion: string;
    tip: string;
  };
};

const SCENARIOS: ScenarioData[] = [
  {
    id: "support",
    department: "Customer Support",
    difficulty: "Hard",
    title: "Billing spike after a plan upgrade",
    personaName: "Daniela Morales",
    personaRole: "Clinic ops lead seeing an unexpected $640 charge",
    briefing:
      "You're on the billing support team at Cedar Desk. Daniela Morales is calling because her clinic's monthly invoice jumped from $190 to $640 after they added seasonal staff last week. She thinks you double-billed them and wants the extra charges reversed. Your goal: explain what happened clearly, stay calm, and agree on a fair resolution.",
    rubric: [
      {
        name: "Empathy",
        description: "Validates the surprise of an unexpected bill before diving into line items.",
        score: 5,
      },
      {
        name: "Clear explanation",
        description: "Explains per-seat proration in plain English without hiding behind fine print.",
        score: 4,
      },
      {
        name: "Ownership & options",
        description: "Offers a concrete path forward — removing unused seats or applying a fair credit.",
        score: 5,
      },
      {
        name: "Confirmed next step",
        description: "Summarizes the revised total and sends a written breakdown before hanging up.",
        score: 4,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Stressed and defensive. Her finance director flagged the charge this morning and she worries she approved the wrong plan.",
      whatCalmsThem:
        "A calm invoice walkthrough without blaming her, plus proactively offering to downgrade inactive seasonal seats.",
      curveball:
        "Halfway through, mentions she is comparing a competitor and challenges why checkout didn't warn her before adding seats.",
    },
    scorecardSample: {
      overall: "91 / 100",
      evidenceCriterion: "Clear explanation & Ownership",
      quote:
        "\"Daniela, seeing a $640 invoice when you expected $190 would rattle anyone. Those seasonal seats prorated automatically — let's remove the four inactive logins right now and credit the difference back onto this bill.\"",
      tip: "Strong calm breakdown and proactive fix. Confirm the exact revised invoice amount and when the updated PDF hits her inbox.",
    },
  },
  {
    id: "sales",
    department: "Sales & Renewals",
    difficulty: "Medium",
    title: "Annual renewal facing a budget freeze",
    personaName: "Owen Takahashi",
    personaRole: "VP of Operations cutting vendor spend by 20%",
    briefing:
      "You're a customer success manager at Beacon Cloud, meeting with Owen Takahashi 45 days before his team's $24k annual renewal. Finance just froze discretionary spend and asked him to trim software tools. Your goal: uncover which workflows his team relies on most and build a realistic renewal path without discounting blindly.",
    rubric: [
      {
        name: "Value discovery",
        description: "Surfaces the specific workflows and team hours saved before discussing price.",
        score: 5,
      },
      {
        name: "Holding margin",
        description: "Protects core pricing by adjusting scope or billing terms instead of discounting immediately.",
        score: 4,
      },
      {
        name: "Executive framing",
        description: "Helps Owen build a concise ROI case he can defend to his CFO.",
        score: 5,
      },
      {
        name: "Mutual close plan",
        description: "Locks in a clear decision date and next step with finance.",
        score: 4,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Busy and transactional. Actually likes the product, but needs a defensible number for his CFO by Thursday.",
      whatCalmsThem:
        "Quantifying the 12 hours/week his ops leads save on shift handoffs, and offering quarterly billing to ease cash flow.",
      curveball:
        "Bluffs that a cheaper competitor quoted half the price — if pressed calmly, admits migrating would stall his Q1 launch.",
    },
    scorecardSample: {
      overall: "93 / 100",
      evidenceCriterion: "Holding margin & Executive framing",
      quote:
        "\"Before we touch pricing, if your leads lose those 12 hours a week during Q1 launch, what does that cost? Let's keep the core tier intact, switch to quarterly billing, and build a one-page ROI brief for your CFO.\"",
      tip: "Great job holding margin without getting defensive. Confirm who signs off with finance and offer to join Thursday's review.",
    },
  },
  {
    id: "onboarding",
    department: "HR & Management",
    difficulty: "Easy",
    title: "First missed deadline for a new manager",
    personaName: "Samira Haddad",
    personaRole: "Product analyst who slipped a client deliverable",
    briefing:
      "You're an engineering manager at Meridian. Samira Haddad — usually reliable — missed yesterday's client reporting deadline without flagging it early, leaving the account team scrambling. Your goal: run a constructive 1-on-1 that addresses the missed handoff directly, uncovers the root cause, and sets clear expectations.",
    rubric: [
      {
        name: "Direct feedback",
        description: "Names the missed deadline and its team impact clearly without dancing around it.",
        score: 5,
      },
      {
        name: "Curiosity first",
        description: "Asks what got in the way before jumping to assumptions or lecturing.",
        score: 5,
      },
      {
        name: "Shared solution",
        description: "Agrees together on a simple early-warning habit for future blockers.",
        score: 4,
      },
      {
        name: "Supportive close",
        description: "Ends with clear accountability while reinforcing trust in Samira's work.",
        score: 5,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Embarrassed and bracing for criticism. Stayed up late trying to repair broken source data herself instead of asking for help.",
      whatCalmsThem:
        "Calm, direct feedback paired with genuine curiosity — opens up once she sees you're fixing the handoff, not blaming her.",
      curveball:
        "First says 'I just need to work faster' to end the meeting quickly; only reveals the upstream data blocker if you ask a follow-up.",
    },
    scorecardSample: {
      overall: "94 / 100",
      evidenceCriterion: "Direct feedback & Curiosity first",
      quote:
        "\"Samira, missing yesterday's handoff put the account team on the back foot, and I want us to get ahead of that next time. You're usually rock-solid — walk me through what happened so we can spot the real bottleneck.\"",
      tip: "Balanced directness with psychological safety. Follow up with a short recap confirming the 24-hour blocker check-in.",
    },
  },
];

const DIFFICULTY_STYLES: Record<ScenarioData["difficulty"], string> = {
  Hard: "border-brand/30 bg-brand/10 text-brand-text",
  Medium: "border-amber-600/25 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:text-amber-300",
  Easy: "border-teal/25 bg-teal/10 text-teal",
};

export function ScenarioShowcase() {
  const [selectedId, setSelectedId] = useState<ScenarioId>("support");
  const [viewTab, setViewTab] = useState<ViewTab>("employee");

  const scenario = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0];

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-canvas-elevated shadow-sm">
      {/* Scenario selector tabs */}
      <div className="grid border-b border-border bg-canvas sm:grid-cols-3">
        {SCENARIOS.map((item) => {
          const active = item.id === scenario.id;
          const Icon =
            item.id === "support"
              ? Headphones
              : item.id === "sales"
                ? TrendingUp
                : UserCheck;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className={cn(
                "flex flex-col items-start gap-1.5 border-b border-border border-l-3 px-4 py-3.5 text-left transition-colors last:border-b-0 sm:border-b-2 sm:border-l-0 sm:border-r sm:border-r-border sm:px-5 sm:py-4 sm:last:border-b-2 sm:last:border-r-0",
                active
                  ? "border-l-brand bg-canvas-elevated sm:border-b-brand"
                  : "border-l-transparent text-muted-foreground hover:bg-canvas-subtle hover:text-foreground sm:border-b-transparent",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <Icon className="size-3.5 text-brand" />
                  {item.department}
                </span>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    DIFFICULTY_STYLES[item.difficulty],
                  )}
                >
                  {item.difficulty}
                </span>
              </div>
              <span className="text-sm font-semibold text-foreground">{item.title}</span>
              <span className="text-xs leading-snug text-muted-foreground sm:line-clamp-1">
                {item.personaName} · {item.personaRole}
              </span>
            </button>
          );
        })}
      </div>

      {/* Perspective switcher */}
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-7">
        <div
          className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2"
          role="tablist"
          aria-label="Persona perspective"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "employee"}
            onClick={() => setViewTab("employee")}
            className={cn(
              "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:px-3",
              viewTab === "employee"
                ? "bg-primary text-primary-foreground"
                : "bg-canvas-subtle text-muted-foreground hover:text-foreground",
            )}
          >
            <Eye className="size-3.5 shrink-0" />
            <span className="sm:hidden">Briefing</span>
            <span className="hidden sm:inline">Employee Briefing</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "hidden"}
            onClick={() => setViewTab("hidden")}
            className={cn(
              "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:px-3",
              viewTab === "hidden"
                ? "bg-brand text-white"
                : "bg-canvas-subtle text-muted-foreground hover:text-foreground",
            )}
          >
            <Lock className="size-3.5 shrink-0" />
            <span className="sm:hidden">Hidden AI</span>
            <span className="hidden sm:inline">Hidden AI Instructions (Admin Only)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "scorecard"}
            onClick={() => setViewTab("scorecard")}
            className={cn(
              "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:px-3",
              viewTab === "scorecard"
                ? "bg-teal text-white dark:text-[#0B1716]"
                : "bg-canvas-subtle text-muted-foreground hover:text-foreground",
            )}
          >
            <MessageSquareQuote className="size-3.5 shrink-0" />
            <span className="sm:hidden">Scorecard</span>
            <span className="hidden sm:inline">Sample Scorecard</span>
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="size-3.5 shrink-0 text-brand" />
          Illustrative examples · Live demo keeps its own twists a surprise
        </span>
      </div>

      {/* Tab panel content */}
      <div role="tabpanel" className="p-4 sm:p-7">
        {viewTab === "employee" ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                What the employee reads before starting
              </p>
              <div className="mt-3 rounded-xl border border-border bg-canvas p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{scenario.personaName}</span>
                  <Badge variant="outline" className="bg-canvas-elevated text-[11px]">
                    Public brief
                  </Badge>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  {scenario.briefing}
                </p>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="size-3.5 text-teal" />
                Backstory, triggers, and curveballs stay hidden from employees.
              </p>
            </div>
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Scoring rubric (4 skills evaluated)
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {scenario.rubric.map((item) => (
                  <div
                    key={item.name}
                    className="rounded-xl border border-border bg-canvas p-3.5"
                  >
                    <p className="text-sm font-semibold text-foreground">{item.name}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {viewTab === "hidden" ? (
          <div className="rounded-xl border border-brand/25 bg-brand-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-7 items-center justify-center rounded-lg bg-brand/15 text-brand-text">
                  <Lock className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Locked backstage for admins only
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Only company admins can view or edit these character directions — employees experience the persona naturally during practice.
                  </p>
                </div>
              </div>
              <Badge className="bg-brand text-white hover:bg-brand">Admin-only</Badge>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-brand/20 bg-canvas-elevated p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-text">
                  Starting mood
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {scenario.hiddenPreview.startingMood}
                </p>
              </div>
              <div className="rounded-xl border border-brand/20 bg-canvas-elevated p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-teal">
                  What shifts the mood
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {scenario.hiddenPreview.whatCalmsThem}
                </p>
              </div>
              <div className="rounded-xl border border-brand/20 bg-canvas-elevated p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Built-in curveball
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {scenario.hiddenPreview.curveball}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {viewTab === "scorecard" ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-teal/25 bg-teal-surface p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal">
                  <CheckCircle2 className="size-4" />
                  Spoken call quote · {scenario.scorecardSample.evidenceCriterion}
                </span>
                <span className="rounded-full bg-teal px-2.5 py-0.5 font-mono text-xs font-semibold text-white dark:text-[#0B1716]">
                  {scenario.scorecardSample.overall}
                </span>
              </div>
              <blockquote className="mt-3 border-l-2 border-teal pl-3.5 text-sm italic leading-relaxed text-foreground">
                {scenario.scorecardSample.quote}
              </blockquote>
              <div className="mt-4 rounded-lg border border-border/60 bg-canvas-elevated/90 p-3 text-xs leading-relaxed text-muted-foreground">
                <span className="font-semibold text-foreground">Coaching tip: </span>
                {scenario.scorecardSample.tip}
              </div>
            </div>
            <div className="flex flex-col justify-center gap-3 lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Criterion breakdown
              </p>
              {scenario.rubric.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{item.name}</span>
                    <span className="font-mono text-muted-foreground">{item.score} / 5</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-canvas-subtle">
                    <div
                      className="h-full rounded-full bg-teal"
                      style={{ width: `${(item.score / 5) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
