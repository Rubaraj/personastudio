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
    title: "Refund for a cracked laptop",
    personaName: "Emily Carter",
    personaRole: "Customer whose laptop arrived damaged twice",
    briefing:
      "You're a support agent at Northwind. Emily Carter is calling because her replacement laptop arrived with a cracked screen, the second damaged delivery this month. She is angry and wants a full refund today. Your goal: calm the conversation, find out what happened, and agree a fair next step you can actually deliver.",
    rubric: [
      {
        name: "Empathy",
        description: "Acknowledges Emily's frustration and the repeat failure without sounding scripted.",
        score: 5,
      },
      {
        name: "Ownership",
        description: "Takes responsibility for fixing it instead of blaming couriers or policy.",
        score: 4,
      },
      {
        name: "Clear next steps",
        description: "Explains exactly what happens next, who does it and by when.",
        score: 4,
      },
      {
        name: "Staying calm",
        description: "Stays professional when Emily threatens a public review.",
        score: 5,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Angry and short. Freelance designer with a Friday client deadline who has already lost two days.",
      whatCalmsThem:
        "Sincere apology using her name and taking ownership — never blaming the courier or reading a script.",
      curveball:
        "Threatens a 1-star review with photos early on; pushes back hard if asked to resend photos from claim #1.",
    },
    scorecardSample: {
      overall: "90 / 100",
      evidenceCriterion: "Ownership & Empathy",
      quote:
        "\"Emily, two damaged deliveries in one month is completely on us — especially with your Friday deadline. I won't ask you for photos again; let's get your refund or overnight swap locked in right now.\"",
      tip: "Strong de-escalation. Next time, state the exact refund posting window (e.g. 2–3 business days) before closing.",
    },
  },
  {
    id: "sales",
    department: "Sales & Discovery",
    difficulty: "Medium",
    title: "Skeptical prospect on a discovery call",
    personaName: "Marcus Reid",
    personaRole: "IT manager comparing support plans",
    briefing:
      "You're an account executive at Northwind, on a first call with Marcus Reid, IT manager at a 200-person logistics company. He agreed to 15 minutes to hear about Northwind's business support plan. Your goal: understand his situation and what he needs before pitching, and agree a sensible next step.",
    rubric: [
      {
        name: "Discovery questions",
        description: "Asks open questions about Marcus's current setup and pain before pitching.",
        score: 5,
      },
      {
        name: "Listening",
        description: "Plays back what Marcus said and ties any pitch to his own words.",
        score: 4,
      },
      {
        name: "Handling objections",
        description: "Answers the 'we got burned before' concern honestly, without overselling.",
        score: 5,
      },
      {
        name: "Next step",
        description: "Ends with a specific, low-pressure next step Marcus agrees to.",
        score: 4,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Polite but guarded. Burned by a prior 3-year vendor that missed 4-hour SLAs across three night-shift warehouses.",
      whatCalmsThem:
        "Open discovery questions before pitching, plus honest SLA accountability (service credits or a short pilot).",
      curveball:
        "Interrupts immediately if pitched in minute one, and asks: 'What happens when you miss your response time?'",
    },
    scorecardSample: {
      overall: "92 / 100",
      evidenceCriterion: "Handling objections",
      quote:
        "\"If we miss our 4-hour warehouse SLA, we credit that month's fee automatically — no chasing us. Rather than a multi-year lock-in, how about a 30-day pilot with one named engineer?\"",
      tip: "Great playback of his night-shift warehouse constraint. Confirm who else on his team should join the pilot review.",
    },
  },
  {
    id: "onboarding",
    department: "IT & Onboarding",
    difficulty: "Easy",
    title: "New hire locked out on day one",
    personaName: "Priya Nair",
    personaRole: "New employee who can't sign in",
    briefing:
      "You're on Northwind's IT help desk. Priya Nair started this morning in the finance team and can't sign in to her laptop or email. She's nervous about looking bad on her first day. Your goal: get her working, explain things in plain language, and make her feel welcome.",
    rubric: [
      {
        name: "Plain language",
        description: "Explains each step without jargon, checking Priya understands.",
        score: 5,
      },
      {
        name: "Patience",
        description: "Stays friendly and unhurried, even when Priya gets details wrong.",
        score: 5,
      },
      {
        name: "Troubleshooting",
        description: "Asks the right questions in a sensible order to find the actual problem.",
        score: 4,
      },
      {
        name: "Reassurance",
        description: "Leaves Priya confident about what to do if it happens again.",
        score: 5,
      },
    ],
    hiddenPreview: {
      startingMood:
        "Apologetic and anxious about breaking her laptop on day one. Relaxes once told lockouts happen all the time.",
      whatCalmsThem:
        "Warm tone, step-by-step plain-English checks without acronyms, uncovering the 0 vs O mix-up and lockout banner.",
      curveball:
        "Stops when she hears jargon like 'AD' or 'MFA', and her phone is almost out of battery for authenticator setup.",
    },
    scorecardSample: {
      overall: "95 / 100",
      evidenceCriterion: "Plain language & Reassurance",
      quote:
        "\"Don't worry at all — those printed zeros and capital O's trip up almost everyone on day one. Let's unlock your account first, and we can plug your phone in before setting up the sign-in app.\"",
      tip: "Warm, jargon-free guidance. Add a quick check that she can open her inbox before wrapping up the call.",
    },
  },
];

const DIFFICULTY_STYLES: Record<ScenarioData["difficulty"], string> = {
  Hard: "border-[#D95D39]/30 bg-[#D95D39]/10 text-[#B44625]",
  Medium: "border-amber-600/25 bg-amber-500/10 text-amber-800",
  Easy: "border-[#0F766E]/25 bg-[#0F766E]/10 text-[#0F766E]",
};

export function ScenarioShowcase() {
  const [selectedId, setSelectedId] = useState<ScenarioId>("support");
  const [viewTab, setViewTab] = useState<ViewTab>("employee");

  const scenario = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0];

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-sm">
      {/* Scenario selector tabs */}
      <div className="grid border-b border-stone-200/80 bg-[#FAF9F6] sm:grid-cols-3">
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
                "flex flex-col items-start gap-1.5 border-b-2 px-5 py-4 text-left transition-colors sm:border-r sm:last:border-r-0",
                active
                  ? "border-b-[#D95D39] bg-white"
                  : "border-b-transparent text-muted-foreground hover:bg-stone-100/70 hover:text-foreground",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <Icon className="size-3.5 text-[#D95D39]" />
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
              <span className="line-clamp-1 text-xs text-muted-foreground">
                {item.personaName} · {item.personaRole}
              </span>
            </button>
          );
        })}
      </div>

      {/* Perspective switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/70 px-5 py-3.5 sm:px-7">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Persona perspective">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "employee"}
            onClick={() => setViewTab("employee")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              viewTab === "employee"
                ? "bg-[#18181B] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200/80",
            )}
          >
            <Eye className="size-3.5" />
            Employee Briefing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "hidden"}
            onClick={() => setViewTab("hidden")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              viewTab === "hidden"
                ? "bg-[#D95D39] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200/80",
            )}
          >
            <Lock className="size-3.5" />
            Hidden AI Instructions (Admin Only)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "scorecard"}
            onClick={() => setViewTab("scorecard")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              viewTab === "scorecard"
                ? "bg-[#0F766E] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200/80",
            )}
          >
            <MessageSquareQuote className="size-3.5" />
            Sample Scorecard
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="size-3.5 text-[#D95D39]" />
          Included in the live Northwind Support demo
        </span>
      </div>

      {/* Tab panel content */}
      <div role="tabpanel" className="p-5 sm:p-7">
        {viewTab === "employee" ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                What the employee reads before starting
              </p>
              <div className="mt-3 rounded-xl border border-stone-200/90 bg-[#FAF9F6] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{scenario.personaName}</span>
                  <Badge variant="outline" className="bg-white text-[11px]">
                    Public brief
                  </Badge>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-stone-700">
                  {scenario.briefing}
                </p>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="size-3.5 text-[#0F766E]" />
                Backstory, triggers, and curveballs stay locked on the server.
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
                    className="rounded-xl border border-stone-200/80 bg-white p-3.5"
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
          <div className="rounded-xl border border-[#D95D39]/25 bg-[#FFF8F5] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-7 items-center justify-center rounded-lg bg-[#D95D39]/15 text-[#B44625]">
                  <Lock className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Stored in <code className="font-mono text-xs">public.persona_secrets</code>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Postgres row-level security blocks employees from reading these rows — even via direct API calls or joins.
                  </p>
                </div>
              </div>
              <Badge className="bg-[#D95D39] text-white hover:bg-[#D95D39]">Admin-only</Badge>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-[#D95D39]/15 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#B44625]">
                  Starting mood
                </p>
                <p className="mt-2 text-sm leading-relaxed text-stone-700">
                  {scenario.hiddenPreview.startingMood}
                </p>
              </div>
              <div className="rounded-xl border border-[#D95D39]/15 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  What shifts the mood
                </p>
                <p className="mt-2 text-sm leading-relaxed text-stone-700">
                  {scenario.hiddenPreview.whatCalmsThem}
                </p>
              </div>
              <div className="rounded-xl border border-[#D95D39]/15 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Built-in curveball
                </p>
                <p className="mt-2 text-sm leading-relaxed text-stone-700">
                  {scenario.hiddenPreview.curveball}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {viewTab === "scorecard" ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[#0F766E]/25 bg-[#F2FAF8] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  <CheckCircle2 className="size-4" />
                  Spoken call quote · {scenario.scorecardSample.evidenceCriterion}
                </span>
                <span className="rounded-full bg-[#0F766E] px-2.5 py-0.5 font-mono text-xs font-semibold text-white">
                  {scenario.scorecardSample.overall}
                </span>
              </div>
              <blockquote className="mt-3 border-l-2 border-[#0F766E] pl-3.5 text-sm italic leading-relaxed text-stone-800">
                {scenario.scorecardSample.quote}
              </blockquote>
              <div className="mt-4 rounded-lg bg-white/90 p-3 text-xs leading-relaxed text-stone-700">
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
                  <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-[#0F766E]"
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
