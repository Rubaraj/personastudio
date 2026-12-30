// Messages shown after a redirect. The URL carries only a code, never free text,
// so a crafted link can't put words on our page.
export const NOTICES = {
  already_member:
    "This account already belongs to a company. Each account can be in one company.",
  invite_invalid: "This invite link has expired or was turned off. Ask your admin for a new one.",
  join_failed: "We couldn't add you to the company. Please try again.",
  github_failed: "GitHub sign-in didn't finish. Please try again, or sign in with your email.",
  account_deleted: "Your account has been deleted. Thanks for trying PersonaStudio.",
  password_reset: "Your password has been changed. Sign in with your new password.",
  persona_saved: "Persona saved.",
  persona_deleted: "Persona deleted.",
  demo_locked: "Demo personas are shared by every visitor, so they can’t be changed. Create your own persona to try editing.",
  demo_item_locked: "This is part of the shared demo, so it can’t be changed.",
  change_failed: "That change didn’t go through. Please try again.",
  last_admin: "A company needs at least one admin. Make someone else an admin first.",
  role_changed: "Role updated.",
  practice_limit:
    "Today's practice limit is used up. Please come back tomorrow.",
  attempts_used: "You've used all your attempts for this persona. Ask your admin if you need another.",
  practice_empty: "That conversation ended before you said anything, so there was nothing to score.",
  score_limit: "Today's scoring limit is used up. Try “Score it” again tomorrow.",
  score_failed: "We couldn't score this conversation just now. Please try again.",
  voice_limit: "Today's voice minutes are used up. Text practice is still open.",
  voice_month_limit:
    "Your plan's voice minutes for this month are used up. Your admin can ask for more. Text practice is still open.",
  plan_people_full: "This company is full on its current plan. Ask your admin.",
  plan_personas_full: "Your company has all the personas its plan allows. An admin can ask for a bigger plan.",
  voice_busy: "Voice practice is busy right now. Try again in a few minutes, or practise by text.",
  voice_unavailable: "Voice practice isn't available right now. Text practice is still open.",
  billing_upgraded: "Payment received. Your company's new plan is active.",
  billing_processing: "Your payment is still being confirmed. Your new plan shows here within a few minutes.",
  billing_incomplete: "Checkout didn't finish, so nothing was charged. Your plan hasn't changed.",
  billing_synced: "Billing details updated.",
  billing_unavailable: "Billing isn't available right now. Please try again in a minute.",
  billing_admins_only: "Only an admin can change the company's plan.",
  billing_manual: "Your plan was set up by the PersonaStudio team. Get in touch with us to change it.",
} as const;

export type NoticeCode = keyof typeof NOTICES;

/** The notice for a failed change: the shared demo's own rows refuse changes with their own message. */
export function failedChange(error: { message?: string }, demo: NoticeCode = "demo_item_locked"): NoticeCode {
  if (error.message?.includes("at least one admin")) return "last_admin";
  return error.message?.includes("shared demo") ? demo : "change_failed";
}

export function noticeFor(code: string | string[] | undefined): string | null {
  if (typeof code !== "string") return null;
  return code in NOTICES ? NOTICES[code as NoticeCode] : null;
}
