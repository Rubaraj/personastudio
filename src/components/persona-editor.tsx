"use client";

import { useActionState, useId, useState, useTransition } from "react";
import { Sparkles, Plus, ShieldCheck, X } from "lucide-react";
import { draftPersona, savePersona } from "@/app/persona-actions";
import type { FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceWave } from "@/components/ui/loader";
import { Textarea } from "@/components/ui/textarea";
import {
  CALL_MINUTES,
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  EMPTY_DRAFT,
  earlierTwin,
  LIMITS,
  PASS_MARK,
  ATTEMPTS,
  RULE_KIND_LABEL,
  RULE_KINDS,
  VOICE_LABEL,
  VOICES,
  type ComplianceRule,
  type Criterion,
  type Difficulty,
  type RuleKind,
  type PersonaDraft,
  type Voice,
} from "@/lib/personas";

const initial: FormState = {};

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8 md:text-sm dark:bg-input/30";

/**
 * Create or edit a persona. Admins can start from an AI draft and change anything before
 * saving. Nothing is saved until they press Save.
 */
export function PersonaEditor({ id, initialDraft }: { id?: string; initialDraft?: PersonaDraft }) {
  const [draft, setDraft] = useState<PersonaDraft>(initialDraft ?? EMPTY_DRAFT);
  const [state, saveAction, saving] = useActionState(savePersona, initial);
  const set = <K extends keyof PersonaDraft>(key: K, value: PersonaDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  // Kept as typed, so the field can be cleared and retyped; the server rounds it into range.
  const [minutesText, setMinutesText] = useState(String(draft.callMinutes));
  const [passText, setPassText] = useState(String(draft.passMark));
  // Blank means unlimited.
  const [attemptsText, setAttemptsText] = useState(draft.maxAttempts === null ? "" : String(draft.maxAttempts));
  // True when the rules came from an AI draft, so the editor asks the admin to check them.
  const [aiRules, setAiRules] = useState(false);

  return (
    <div className="grid gap-8">
      {id ? null : (
        <AiDraftPanel
          onDraft={(d) => {
            setDraft(d);
            setAiRules(d.compliance.length > 0);
          }}
        />
      )}

      <form action={saveAction} className="grid gap-6">
        {id ? <input type="hidden" name="id" value={id} /> : null}
        <input type="hidden" name="rubric" value={JSON.stringify(draft.rubric)} />
        <input type="hidden" name="compliance" value={JSON.stringify(draft.compliance)} />

        <section className="grid gap-4">
          <h2 className="text-lg font-semibold">The scenario</h2>
          <TextField
            id="title"
            label="Title"
            hint="For example: Refund for a broken laptop"
            value={draft.title}
            max={LIMITS.title}
            onChange={(v) => set("title", v)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="personaName"
              label="Persona's name"
              value={draft.personaName}
              max={LIMITS.personaName}
              onChange={(v) => set("personaName", v)}
            />
            <TextField
              id="personaRole"
              label="Who they are"
              hint="For example: Customer who ordered a laptop"
              value={draft.personaRole}
              max={LIMITS.personaRole}
              onChange={(v) => set("personaRole", v)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,18rem)_12rem_10rem]">
            <div className="grid gap-2">
              <Label htmlFor="difficulty">Difficulty</Label>
              <select
                id="difficulty"
                name="difficulty"
                className={selectClass}
                value={draft.difficulty}
                onChange={(e) => set("difficulty", e.target.value as Difficulty)}
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {DIFFICULTY_LABEL[d]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="voice">Voice on voice calls</Label>
              <select
                id="voice"
                name="voice"
                className={selectClass}
                value={draft.voice}
                onChange={(e) => set("voice", e.target.value as Voice)}
              >
                {VOICES.map((v) => (
                  <option key={v} value={v}>
                    {VOICE_LABEL[v]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="callMinutes">Longest voice call (minutes)</Label>
              <Input
                id="callMinutes"
                name="callMinutes"
                type="number"
                inputMode="numeric"
                min={CALL_MINUTES.min}
                max={CALL_MINUTES.max}
                step={1}
                required
                value={minutesText}
                onChange={(e) => setMinutesText(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="passMark">Pass mark %</Label>
              <Input
                id="passMark"
                name="passMark"
                type="number"
                inputMode="numeric"
                min={PASS_MARK.min}
                max={PASS_MARK.max}
                step={1}
                required
                aria-describedby="passMark-hint"
                value={passText}
                onChange={(e) => setPassText(e.target.value)}
              />
            </div>
            <p id="passMark-hint" className="-mt-2 text-xs text-muted-foreground sm:col-span-4">
              Pass mark: an attempt scoring at or above it completes an assignment, and the team report uses it.
            </p>
            <div className="grid gap-2">
              <Label htmlFor="maxAttempts">Attempts per employee</Label>
              <Input
                id="maxAttempts"
                name="maxAttempts"
                type="number"
                inputMode="numeric"
                min={ATTEMPTS.min}
                max={ATTEMPTS.max}
                step={1}
                placeholder="Unlimited"
                aria-describedby="maxAttempts-hint"
                value={attemptsText}
                onChange={(e) => setAttemptsText(e.target.value)}
              />
            </div>
            <p id="maxAttempts-hint" className="self-end text-xs text-muted-foreground sm:col-span-3 sm:pb-2.5">
              Leave blank for unlimited. You can give one person a different number when you assign it.
              Conversations where nothing was said don&apos;t count.
            </p>
          </div>
          <AreaField
            id="briefing"
            label="Briefing for your team"
            hint="What employees read before they start: their role, the situation and their goal."
            value={draft.briefing}
            max={LIMITS.briefing}
            rows={4}
            onChange={(v) => set("briefing", v)}
          />
        </section>

        <section className="grid gap-4 rounded-xl border border-dashed p-4">
          <div>
            <h2 className="text-lg font-semibold">Hidden instructions</h2>
            <p className="text-sm text-muted-foreground">
              Only admins can see this. It tells the AI how to play the persona: backstory, mood,
              what they want and what would resolve the conversation.
            </p>
          </div>
          <AreaField
            id="instructions"
            label="Instructions for the AI"
            value={draft.instructions}
            max={LIMITS.instructions}
            rows={9}
            onChange={(v) => set("instructions", v)}
          />
        </section>

        <RubricEditor rubric={draft.rubric} onChange={(r) => set("rubric", r)} />

        <ComplianceEditor
          rules={draft.compliance}
          fromAi={aiRules}
          onChange={(r) => set("compliance", r)}
        />

        {state.error ? (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        ) : null}
        <div>
          <Button type="submit" size="lg" disabled={saving} aria-busy={saving}>
            {saving ? (
              <>
                <VoiceWave size="xs" />
                Saving…
              </>
            ) : id ? (
              "Save changes"
            ) : (
              "Save persona"
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

function AiDraftPanel({ onDraft }: { onDraft: (d: PersonaDraft) => void }) {
  const [brief, setBrief] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function run() {
    setError(null);
    setDone(false);
    startTransition(async () => {
      const result = await draftPersona(brief);
      if (result.draft) {
        onDraft(result.draft);
        setDone(true);
      } else {
        setError(result.error ?? "Something went wrong. Please try again.");
      }
    });
  }

  return (
    <section className="grid gap-3 rounded-xl border bg-muted/40 p-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="size-4" aria-hidden /> Draft with AI
        </h2>
        <p className="text-sm text-muted-foreground">
          Describe the conversation you want your team to practise. AI drafts the persona, the
          hidden instructions, a scoring rubric and, when the scenario calls for them, compliance
          rules. You can change everything before saving.
        </p>
      </div>
      <Textarea
        aria-label="What do you want to train?"
        placeholder="For example: a customer whose order arrived broken for the second time this month, and who wants a refund today"
        value={brief}
        maxLength={LIMITS.brief}
        rows={3}
        onChange={(e) => setBrief(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={run} disabled={pending || brief.trim().length < 10} aria-busy={pending}>
          {pending ? (
            <>
              <VoiceWave size="xs" />
              Drafting… (about 15 seconds)
            </>
          ) : (
            "Draft with AI"
          )}
        </Button>
        {done ? (
          <p role="status" className="text-sm text-muted-foreground">
            Draft ready below. Review it, change anything, then save.
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function RubricEditor({
  rubric,
  onChange,
}: {
  rubric: Criterion[];
  onChange: (r: Criterion[]) => void;
}) {
  const update = (i: number, patch: Partial<Criterion>) =>
    onChange(rubric.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const twins = earlierTwin(rubric.map((c) => c.name));
  const id = useId();
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">Scorecard</h2>
        <p className="text-sm text-muted-foreground">
          What a good conversation looks like. Employees see these, and each one gets a score
          after practice. Up to {LIMITS.criteria}.
        </p>
      </div>
      <ol className="grid gap-3">
        {rubric.map((c, i) => (
          <li key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[14rem_1fr_auto] sm:items-start">
            <div className="flex items-center gap-2 sm:contents">
              <Input
                aria-label={`Criterion ${i + 1} name`}
                aria-invalid={twins[i] !== -1 || undefined}
                aria-describedby={twins[i] !== -1 ? `${id}-twin-${i}` : undefined}
                placeholder="Name, e.g. Empathy"
                value={c.name}
                maxLength={LIMITS.criterionName}
                onChange={(e) => update(i, { name: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove criterion ${i + 1}`}
                disabled={rubric.length === 1}
                className="shrink-0 sm:order-3"
                onClick={() => onChange(rubric.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </div>
            <Textarea
              aria-label={`Criterion ${i + 1} description`}
              placeholder="What good looks like"
              className="min-h-0 sm:order-2"
              rows={2}
              value={c.description}
              maxLength={LIMITS.criterionDescription}
              onChange={(e) => update(i, { description: e.target.value })}
            />
            {twins[i] !== -1 ? (
              <p id={`${id}-twin-${i}`} className="text-xs text-destructive sm:order-4 sm:col-span-3">
                Same name as criterion {twins[i] + 1}. Each criterion gets its own score, so give it its own name.
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rubric.length >= LIMITS.criteria}
          onClick={() => onChange([...rubric, { name: "", description: "" }])}
        >
          <Plus /> Add criterion
        </Button>
      </div>
    </section>
  );
}

function ComplianceEditor({
  rules,
  fromAi,
  onChange,
}: {
  rules: ComplianceRule[];
  fromAi: boolean;
  onChange: (r: ComplianceRule[]) => void;
}) {
  const update = (i: number, patch: Partial<ComplianceRule>) =>
    onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const twins = earlierTwin(rules.map((r) => r.text));
  const id = useId();
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck className="size-4" aria-hidden /> Compliance rules{" "}
          <span className="text-sm font-normal text-muted-foreground">(optional)</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          Things your team must say, or must never say, in this conversation. Employees see them
          before practising. Each scorecard shows whether every rule was followed, quoting their
          words, as a Pass or Fail next to the score. Up to {LIMITS.rules}.
        </p>
      </div>
      {fromAi && rules.length > 0 ? (
        <p role="note" className="rounded-lg border border-dashed p-3 text-sm">
          Suggested by AI. Check them with your compliance team before saving.
        </p>
      ) : null}
      {rules.length > 0 ? (
        <ol className="grid gap-3">
          {rules.map((r, i) => (
            <li key={i} className="grid gap-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <select
                  aria-label={`Rule ${i + 1} type`}
                  className={`${selectClass.replace("w-full", "w-36")} shrink-0`}
                  value={r.kind}
                  onChange={(e) => update(i, { kind: e.target.value as RuleKind })}
                >
                  {RULE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {RULE_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label={`Rule ${i + 1}`}
                  aria-invalid={twins[i] !== -1 || undefined}
                  aria-describedby={twins[i] !== -1 ? `${id}-twin-${i}` : undefined}
                  placeholder={
                    r.kind === "must_say"
                      ? "e.g. Tell the customer the call is recorded"
                      : "e.g. Promise a refund date before it's approved"
                  }
                  value={r.text}
                  maxLength={LIMITS.ruleText}
                  onChange={(e) => update(i, { text: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove rule ${i + 1}`}
                  className="shrink-0"
                  onClick={() => onChange(rules.filter((_, j) => j !== i))}
                >
                  <X />
                </Button>
              </div>
              <Input
                aria-label={`Rule ${i + 1}: what to say instead`}
                placeholder="Optional: what to say instead, shown when the rule isn't followed"
                value={r.tip}
                maxLength={LIMITS.ruleTip}
                onChange={(e) => update(i, { tip: e.target.value })}
              />
              {twins[i] !== -1 ? (
                <p id={`${id}-twin-${i}`} className="text-xs text-destructive">
                  Same as rule {twins[i] + 1}. Remove one of them.
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rules.length >= LIMITS.rules}
          onClick={() => onChange([...rules, { text: "", kind: "must_say", tip: "" }])}
        >
          <Plus /> Add rule
        </Button>
      </div>
    </section>
  );
}

function TextField({
  id,
  label,
  hint,
  value,
  max,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        value={value}
        maxLength={max}
        placeholder={hint}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function AreaField({
  id,
  label,
  hint,
  value,
  max,
  rows,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  max: number;
  rows: number;
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {hint ? <p className="-mt-1 text-sm text-muted-foreground">{hint}</p> : null}
      <Textarea
        id={id}
        name={id}
        value={value}
        maxLength={max}
        rows={rows}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-right text-xs text-muted-foreground">
        {value.length} / {max}
      </p>
    </div>
  );
}
