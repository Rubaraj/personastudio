// Messages shown after a redirect. The URL carries only a code, never free text,
// so a crafted link can't put words on our page.
export const NOTICES = {
  already_member:
    "This account already belongs to a company. Each account can be in one company.",
  invite_invalid: "This invite link has expired or was turned off. Ask your admin for a new one.",
  join_failed: "We couldn't add you to the company. Please try again.",
  github_failed: "GitHub sign-in didn't finish. Please try again, or sign in with your email.",
  password_reset: "Your password has been changed. Sign in with your new password.",
  persona_saved: "Persona saved.",
  persona_deleted: "Persona deleted.",
  demo_locked: "Demo personas are shared by every visitor, so they can’t be changed. Create your own persona to try editing.",
  practice_limit:
    "Today's practice limit is used up. Please come back tomorrow.",
  practice_empty: "That conversation ended before you said anything, so there was nothing to score.",
  score_limit: "Today's scoring limit is used up. Try “Score it” again tomorrow.",
  score_failed: "We couldn't score this conversation just now. Please try again.",
  voice_limit: "Today's voice call limit is used up. Text practice is still open.",
  voice_busy: "Voice practice is busy right now. Try again in a few minutes, or practise by text.",
  voice_unavailable: "Voice practice isn't available right now. Text practice is still open.",
} as const;

export type NoticeCode = keyof typeof NOTICES;

export function noticeFor(code: string | string[] | undefined): string | null {
  if (typeof code !== "string") return null;
  return code in NOTICES ? NOTICES[code as NoticeCode] : null;
}
