"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clientAs, readCurrentUser, type CurrentUser } from "@/lib/backend";
import { draftPersonaWithAI } from "@/lib/ai";
import { getMembership, isUuid, type Membership } from "@/lib/data";
import { LIMITS, draftProblem, toDraft, type PersonaDraft } from "@/lib/personas";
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
    rubric,
    compliance,
  });
  const problem = draftProblem(draft);
  if (problem) return { error: problem };

  const { data: savedId, error } = await clientAs(user).rpc("save_persona", {
    p_id: isUuid(id) ? id : (null as unknown as string),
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
  });
  if (error?.message?.includes("shared demo")) {
    return { error: "This demo persona is shared by every visitor, so it can't be changed. Create your own to try editing." };
  }
  if (error || !savedId) return { error: "We couldn't save this persona. Please try again." };
  redirect(`/app/personas/${savedId}?notice=persona_saved`);
}

/** Archive hides a persona from employees without losing it; restore brings it back. */
export async function setPersonaArchived(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;
  const archived = formData.get("archived") === "true";
  await clientAs(user)
    .from("personas")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  refresh();
}

/** Deletes a persona, its hidden instructions and its assignments for good. */
export async function deletePersona(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) redirect("/app");
  const { error } = await clientAs(user).from("personas").delete().eq("id", id);
  if (error) redirect(`/app/personas/${id}?notice=demo_locked`);
  redirect("/app?notice=persona_deleted");
}

/** Assigns a persona to the chosen people, with an optional due date (also updates it). */
export async function assignPersona(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, membership } = await requireAdmin();
  const personaId = String(formData.get("personaId") ?? "");
  const people = formData
    .getAll("employeeId")
    .map(String)
    .filter((v) => v.length > 0 && v.length <= 128)
    .slice(0, 200);
  const dueOn = String(formData.get("dueOn") ?? "");
  const due = /^\d{4}-\d{2}-\d{2}$/.test(dueOn) ? dueOn : null;
  if (!isUuid(personaId)) return { error: "That persona couldn't be found." };
  if (people.length === 0) return { error: "Choose at least one person." };

  const db = clientAs(user);
  const { error } = await db.from("assignments").upsert(
    people.map((employeeId) => ({
      company_id: membership.companyId,
      persona_id: personaId,
      employee_id: employeeId,
      due_on: due,
    })),
    { onConflict: "persona_id,employee_id", ignoreDuplicates: true },
  );
  if (error) return { error: "We couldn't assign this persona. Please try again." };
  // People who already had it keep their assignment; give everyone chosen the new due date.
  // Demo assignments are locked, so their due date stays as it is.
  await db.from("assignments").update({ due_on: due }).eq("persona_id", personaId).in("employee_id", people)
    .eq("protected", false);
  refresh();
  return { ok: people.length === 1 ? "Assigned to 1 person." : `Assigned to ${people.length} people.` };
}

/** Removes one assignment. */
export async function unassign(formData: FormData) {
  const { user } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) await clientAs(user).from("assignments").delete().eq("id", id);
  refresh();
}
