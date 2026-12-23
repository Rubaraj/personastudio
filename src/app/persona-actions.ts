"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clientAs, readCurrentUser, type CurrentUser } from "@/lib/backend";
import { draftPersonaWithAI } from "@/lib/ai";
import { getMembership, getPlanStatus, isUuid, type Membership } from "@/lib/data";
import { NOTICES, failedChange } from "@/lib/notices";
import { isFull } from "@/lib/plans";
import { LIMITS, draftProblem, toDraft, toMaxAttempts, type PersonaDraft } from "@/lib/personas";
import { isCalendarDate } from "@/lib/report-core";
import type { FormState } from "@/app/actions";

/** The signed-in admin and their company. Anyone else is sent back to the dashboard. */
async function requireAdmin(): Promise<{ user: CurrentUser; membership: Membership }> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const membership = await getMembership(user);
  if (membership?.role !== "admin") redirect("/app");
  return { user, membership };
}

export type DraftResult = { draft?: PersonaDraft; error?: string };

/**
 * Drafts a persona with AI from the admin's short description. Counts against a daily
 * limit first (in the database), so a busy demo can't run up the AI bill.
 */
export async function draftPersona(brief: string): Promise<DraftResult> {
  const { user, membership } = await requireAdmin();
  const text = String(brief ?? "").trim().slice(0, LIMITS.brief);
  if (text.length < 10) {
    return { error: "Describe what you want to train in a sentence or two (at least 10 characters)." };
  }

  // No AI draft when the plan has no room for another persona (it couldn't be saved).
  if (!membership.isDemo) {
    const plan = await getPlanStatus(user);
    if (plan && isFull(plan.personas, plan.maxPersonas)) return { error: NOTICES.plan_personas_full };
  }

  const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "draft" });
  if (error) return { error: "We couldn't check today's AI limit. Please try again." };
  if (!allowed) {
    return {
      error: membership.isDemo
        ? "The demo company has used today's AI drafts. You can still write a persona by hand, or try again tomorrow."
        : "You've reached today's limit for AI drafts. You can still write a persona by hand, or try again tomorrow.",
    };
  }

  try {
    return { draft: await draftPersonaWithAI(text, membership.companyName) };
  } catch (e) {
    console.error("persona draft failed", e instanceof Error ? e.name : "unknown");
    return { error: "The AI couldn't draft this one. Please try again, or rephrase your description." };
  }
}

/** Creates or updates a persona and its hidden instructions, then opens its page. */
export async function savePersona(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  // No id is a new persona; an id that isn't one is a mistake, never a new persona.
  if (id && !isUuid(id)) return { error: "That persona couldn't be found. Please reload the page." };
  let rubric: unknown = [];
  let compliance: unknown = [];
  try {
    rubric = JSON.parse(String(formData.get("rubric") ?? "[]"));
    compliance = JSON.parse(String(formData.get("compliance") ?? "[]"));
  } catch {
    return { error: "The scoring criteria or rules couldn't be read. Please try again." };
  }
  const draft = toDraft({
    title: formData.get("title"),
    personaName: formData.get("personaName"),
    personaRole: formData.get("personaRole"),
    briefing: formData.get("briefing"),
    difficulty: formData.get("difficulty"),
    instructions: formData.get("instructions"),
    voice: formData.get("voice"),
    callMinutes: formData.get("callMinutes"),
    passMark: formData.get("passMark"),
    maxAttempts: formData.get("maxAttempts"),
    rubric,
    compliance,
  });
  const problem = draftProblem(draft);
  if (problem) return { error: problem };

  const { data: savedId, error } = await clientAs(user).rpc("save_persona", {
    p_id: id || (null as unknown as string),
    p_title: draft.title,
    p_persona_name: draft.personaName,
    p_persona_role: draft.personaRole,
    p_briefing: draft.briefing,
    p_difficulty: draft.difficulty,
    p_rubric: draft.rubric,
    p_instructions: draft.instructions,
    p_voice: draft.voice,
    p_call_minutes: draft.callMinutes,
    p_compliance: draft.compliance,
    p_pass_mark: draft.passMark,
    p_max_attempts: draft.maxAttempts ?? 0, // 0 = unlimited
  });
  if (error?.message?.includes("shared demo")) {
    return { error: "This demo persona is shared by every visitor, so it can't be changed. Create your own to try editing." };
  }
  if (error?.message?.includes("plan limit: personas")) return { error: NOTICES.plan_personas_full };
  if (error || !savedId) return { error: "We couldn't save this persona. Please try again." };
  redirect(`/app/personas/${savedId}?notice=persona_saved`);
}

/** Archive hides a persona from employees without losing it; restore brings it back. */
export async function setPersonaArchived(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;
  const archived = formData.get("archived") === "true";
  const { error } = await clientAs(user)
    .from("personas")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) redirect(`/app/personas/${id}?notice=${failedChange(error, "demo_locked")}`);
  refresh();
}

/** Deletes a persona, its hidden instructions and its assignments for good. */
export async function deletePersona(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) redirect("/app");
  const { error } = await clientAs(user).from("personas").delete().eq("id", id);
  if (error) redirect(`/app/personas/${id}?notice=${failedChange(error, "demo_locked")}`);
  redirect("/app?notice=persona_deleted");
}

/**
 * Assigns a persona to the chosen people, with an optional due date. For people who already
 * have it, a new due date replaces theirs, "No due date" removes it, and a blank date keeps it.
 */
export async function assignPersona(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, membership } = await requireAdmin();
  const personaId = String(formData.get("personaId") ?? "");
  const people = [
    ...new Set(
      formData
        .getAll("employeeId")
        .map(String)
        .filter((v) => v.length > 0 && v.length <= 128),
    ),
  ].slice(0, 200);
  const clearDue = formData.get("clearDue") === "on";
  // "No due date" wins over a date left in the field.
  const dueOn = clearDue ? "" : String(formData.get("dueOn") ?? "");
  if (dueOn && !isCalendarDate(dueOn)) return { error: "That due date isn't a real date." };
  const due = dueOn || null;
  // Their own attempt limit: a number sets it, "use the default" removes it, blank leaves it.
  const resetAttempts = formData.get("resetAttempts") === "on";
  const attemptsRaw = resetAttempts ? "" : String(formData.get("maxAttempts") ?? "").trim();
  const attempts = attemptsRaw ? toMaxAttempts(attemptsRaw) : null;
  if (attemptsRaw && attempts === null) return { error: "Attempts must be a whole number from 1 to 50." };
  if (!isUuid(personaId)) return { error: "That persona couldn't be found." };
  if (people.length === 0) return { error: "Choose at least one person." };

  const db = clientAs(user);
  // Row level security shows admins their own company's personas only.
  const { data: persona } = await db.from("personas").select("archived_at").eq("id", personaId).maybeSingle();
  if (!persona) return { error: "That persona couldn't be found." };
  if (persona.archived_at) return { error: "This persona is archived. Restore it before assigning it." };

  const { error } = await db.from("assignments").upsert(
    people.map((employeeId) => ({
      company_id: membership.companyId,
      persona_id: personaId,
      employee_id: employeeId,
      due_on: due,
      max_attempts: attempts,
    })),
    { onConflict: "persona_id,employee_id", ignoreDuplicates: true },
  );
  if (error) return { error: "We couldn't assign this persona. Please try again." };
  const done = people.length === 1 ? "Assigned to 1 person." : `Assigned to ${people.length} people.`;
  // People who already had it get the new attempt limit too (demo assignments stay as they are).
  if (attempts !== null || resetAttempts) {
    const { error: attemptsError } = await db.from("assignments").update({ max_attempts: attempts })
      .eq("persona_id", personaId).in("employee_id", people).eq("protected", false);
    if (attemptsError) return { error: "The assignment is saved, but the attempts couldn't be changed. Please try again." };
  }
  if (!due && !clearDue) {
    refresh();
    return { ok: done };
  }
  // People who already had it keep their assignment, with the new due date (or none).
  // Demo assignments are locked, so their due date stays as it is: say so.
  const { error: dueError } = await db.from("assignments").update({ due_on: due })
    .eq("persona_id", personaId).in("employee_id", people).eq("protected", false);
  if (dueError) return { error: "The assignment is saved, but its due date couldn't be changed. Please try again." };
  const { count: locked } = await db.from("assignments").select("id", { count: "exact", head: true })
    .eq("persona_id", personaId).in("employee_id", people).eq("protected", true);
  refresh();
  return { ok: locked ? `${done} Demo assignments keep their own due date.` : done };
}

/** Removes one assignment. */
export async function unassign(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const personaId = String(formData.get("personaId") ?? "");
  if (!isUuid(id)) return;
  const { error } = await clientAs(user).from("assignments").delete().eq("id", id);
  if (error) redirect(isUuid(personaId) ? `/app/personas/${personaId}?notice=${failedChange(error)}` : "/app");
  refresh();
}
