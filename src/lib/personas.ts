// Persona shapes and checks shared by the editor (browser) and the server.
// The database enforces the same limits; these give friendly messages first.

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

/** The voices a persona can speak with on a voice call (English Nova Sonic voices). */
export const VOICES = ["tiffany", "matthew", "amy", "olivia", "kiara", "arjun"] as const;
export type Voice = (typeof VOICES)[number];

export const VOICE_LABEL: Record<Voice, string> = {
  tiffany: "Tiffany: American, feminine",
  matthew: "Matthew: American, masculine",
  amy: "Amy: British, feminine",
  olivia: "Olivia: Australian, feminine",
  kiara: "Kiara: Indian, feminine",
  arjun: "Arjun: Indian, masculine",
};

export const isVoice = (v: unknown): v is Voice => VOICES.includes(v as Voice);

export const LIMITS = {
  title: 80,
  personaName: 60,
  personaRole: 80,
  briefing: 1500,
  instructions: 4000,
  criterionName: 60,
  criterionDescription: 300,
  criteria: 6,
  brief: 600,
  ruleText: 200,
  ruleTip: 200,
  rules: 6,
} as const;

export type Criterion = { name: string; description: string };

/** Compliance: something the employee must say, or must never say, in this scenario. */
export const RULE_KINDS = ["must_say", "must_not_say"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const RULE_KIND_LABEL: Record<RuleKind, string> = {
  must_say: "Must say",
  must_not_say: "Must not say",
};

/** `tip` is what to say instead, shown on the scorecard when the rule isn't followed. */
export type ComplianceRule = { text: string; kind: RuleKind; tip: string };

/** Rules from untrusted input (a form, the AI's answer, a database row), trimmed to the limits. */
export function toRules(value: unknown): ComplianceRule[] {
  return (Array.isArray(value) ? value : [])
    .map((r) => {
      const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      return {
        text: clean(o.text, LIMITS.ruleText),
        kind: RULE_KINDS.includes(o.kind as RuleKind) ? (o.kind as RuleKind) : "must_say",
        tip: clean(o.tip, LIMITS.ruleTip),
      };
    })
    .filter((r) => r.text)
    .slice(0, LIMITS.rules);
}

/** Everything an admin edits. `instructions` is the hidden part employees never see. */
export type PersonaDraft = {
  title: string;
  personaName: string;
  personaRole: string;
  briefing: string;
  difficulty: Difficulty;
  rubric: Criterion[];
  /** Compliance rules: public, like the rubric. Employees see them on the briefing. */
  compliance: ComplianceRule[];
  instructions: string;
  voice: Voice;
  /** The longest a voice call with this persona may run, in whole minutes. */
  callMinutes: number;
  /** The overall score (%) that passes: it completes an assignment, and the team report uses it. */
  passMark: number;
  /** How many attempts each employee gets: null is unlimited. An assignment can override it. */
  maxAttempts: number | null;
};

/** Call lengths an admin may choose: any whole number of minutes in this range. */
export const CALL_MINUTES = { min: 1, max: 600, default: 10 } as const;

/** A call length from untrusted input, rounded and kept in range. */
export function toCallMinutes(value: unknown): number {
  // A blank field means "the default", not 0 (which Number("") would give, then clamped to 1).
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value.trim()) : NaN;
  if (!Number.isFinite(n)) return CALL_MINUTES.default;
  return Math.min(CALL_MINUTES.max, Math.max(CALL_MINUTES.min, Math.round(n)));
}

/** Pass marks an admin may choose: whole percentages in this range. */
export const PASS_MARK = { min: 50, max: 100, default: 70 } as const;

/** A pass mark from untrusted input, rounded and kept in range. Blank means the default. */
export function toPassMark(value: unknown): number {
  const raw = typeof value === "string" ? value.trim() : value;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return PASS_MARK.default;
  return Math.min(PASS_MARK.max, Math.max(PASS_MARK.min, Math.round(n)));
}

/** Attempt limits an admin may set: 1 to 50, or none (unlimited). */
export const ATTEMPTS = { min: 1, max: 50 } as const;

/** An attempt limit from untrusted input: a whole number in range, or null (unlimited). */
export function toMaxAttempts(value: unknown): number | null {
  const raw = typeof value === "string" ? value.trim() : value;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n < ATTEMPTS.min) return null;
  return Math.min(ATTEMPTS.max, Math.round(n));
}

/** The limit that applies to one person: their assignment's own number, else the persona's. */
export function attemptLimit(
  assignment: { maxAttempts: number | null } | null | undefined,
  persona: { maxAttempts: number | null },
): number | null {
  return assignment?.maxAttempts ?? persona.maxAttempts;
}

/** "2 of 3 attempts used", or null when there's no limit. */
export function attemptsText(used: number, limit: number | null): string | null {
  if (limit === null) return null;
  return `${Math.min(used, limit)} of ${limit} ${limit === 1 ? "attempt" : "attempts"} used`;
}

/**
 * How an assignment stands, in words: "Passed", "Practised, best 40% · Overdue",
 * "Due Jan 15, 2027"... `best` is the person's best score on the persona so far.
 * An assignment is passed by an attempt at or above the persona's pass mark. On an archived
 * persona, one not passed is closed, not overdue (as in the team report: nobody can practise
 * it any more).
 */
export function assignmentStatusText(
  a: { completedAt: string | null; dueOn: string | null; archived?: boolean },
  best: number | null | undefined,
  now = new Date(),
): string {
  if (a.completedAt) return best != null ? `Passed · best ${best}%` : "Passed";
  if (a.archived) return best != null ? `Practised, best ${best}% · Closed (archived)` : "Closed (archived)";
  const overdue = a.dueOn !== null && now.getTime() >= Date.parse(`${a.dueOn}T00:00:00Z`) + 86_400_000;
  const due = a.dueOn ? (overdue ? "Overdue" : `Due ${formatDue(a.dueOn)}`) : null;
  const practised = best != null ? `Practised, best ${best}%` : null;
  return [practised, due].filter(Boolean).join(" · ") || "No due date";
}

export const EMPTY_DRAFT: PersonaDraft = {
  title: "",
  personaName: "",
  personaRole: "",
  briefing: "",
  difficulty: "medium",
  rubric: [{ name: "", description: "" }],
  compliance: [],
  instructions: "",
  voice: "tiffany",
  callMinutes: CALL_MINUTES.default,
  passMark: PASS_MARK.default,
  maxAttempts: null,
};

function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Turns untrusted input (a form, or the AI's answer) into a draft, trimmed to the limits. */
export function toDraft(input: unknown): PersonaDraft {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rubric = (Array.isArray(o.rubric) ? o.rubric : [])
    .map((c) => {
      const r = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
      return {
        name: clean(r.name, LIMITS.criterionName),
        description: clean(r.description, LIMITS.criterionDescription),
      };
    })
    .filter((c) => c.name)
    .slice(0, LIMITS.criteria);
  const difficulty = DIFFICULTIES.includes(o.difficulty as Difficulty)
    ? (o.difficulty as Difficulty)
    : "medium";
  return {
    title: clean(o.title, LIMITS.title),
    personaName: clean(o.personaName, LIMITS.personaName),
    personaRole: clean(o.personaRole, LIMITS.personaRole),
    briefing: clean(o.briefing, LIMITS.briefing),
    difficulty,
    rubric,
    compliance: toRules(o.compliance),
    instructions: clean(o.instructions, LIMITS.instructions),
    voice: isVoice(o.voice) ? o.voice : "tiffany",
    callMinutes: toCallMinutes(o.callMinutes),
    passMark: toPassMark(o.passMark),
    maxAttempts: toMaxAttempts(o.maxAttempts),
  };
}

/**
 * Two names that count as the same: case, and spacing, don't matter ("Empathy" and
 * " empathy "). The database refuses the same pairs (migration ..._unique_criteria_and_rules).
 */
export function sameNameKey(text: string) {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** For each item, the index of an earlier one with the same name, or -1. */
export function earlierTwin(names: string[]): number[] {
  const seen = new Map<string, number>();
  return names.map((name, i) => {
    const key = sameNameKey(name);
    if (!key) return -1;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, i);
    return first ?? -1;
  });
}

/** A draft with later repeats of a criterion name or a rule's text dropped (for AI drafts). */
export function withoutRepeats(d: PersonaDraft): PersonaDraft {
  const rubricTwins = earlierTwin(d.rubric.map((c) => c.name));
  const ruleTwins = earlierTwin(d.compliance.map((r) => r.text));
  return {
    ...d,
    rubric: d.rubric.filter((_, i) => rubricTwins[i] === -1),
    compliance: d.compliance.filter((_, i) => ruleTwins[i] === -1),
  };
}

/** The first problem that stops a draft from being saved, or null. */
export function draftProblem(d: PersonaDraft): string | null {
  if (d.title.length < 2) return "Give the scenario a title (at least 2 characters).";
  if (!d.personaName) return "Give the persona a name.";
  if (!d.personaRole) return "Say who the persona is (for example, “Customer who ordered a laptop”).";
  if (!d.briefing) return "Write the briefing your team reads before practising.";
  if (!d.instructions) return "Write the hidden instructions for how the AI plays this persona.";
  if (d.rubric.length === 0) return "Add at least one scoring criterion with a name.";
  // Each criterion gets its own score, and each rule its own Pass or Fail, matched by name.
  const twin = earlierTwin(d.rubric.map((c) => c.name)).findIndex((t) => t !== -1);
  if (twin !== -1) return `Two scoring criteria are called “${d.rubric[twin].name}”. Give each one its own name.`;
  const ruleTwin = earlierTwin(d.compliance.map((r) => r.text)).findIndex((t) => t !== -1);
  if (ruleTwin !== -1) return `The rule “${d.compliance[ruleTwin].text}” is listed twice. Remove one.`;
  return null;
}

/** A due date ("2027-01-15") as "Jan 15, 2027", without time-zone drift. */
export function formatDue(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" });
}

/**
 * A role for use mid-sentence: "Customer who…" becomes "customer who…", but an acronym
 * such as "IT manager" or "HR lead" keeps its capitals.
 */
export function roleInSentence(role: string) {
  return /^[A-Z][a-z]/.test(role) ? role.charAt(0).toLowerCase() + role.slice(1) : role;
}
