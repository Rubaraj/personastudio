"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import {
  clearSessionCookie,
  clientAs,
  readCurrentUser,
  setSessionCookie,
  signInOnServer,
  signOutOnServer,
  signUpOnServer,
  userFromSessionCookie,
  type CurrentUser,
} from "@/lib/backend";
import { getMembership } from "@/lib/data";
import { NOTICES, type NoticeCode } from "@/lib/notices";

export type FormState = { error?: string; ok?: string };

function text(formData: FormData, key: string, max = 200) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match. Please try again.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "An account with this email already exists. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password with at least 8 characters.",
  PASSWORD_TOO_LONG: "That password is too long.",
  INVALID_EMAIL: "Please enter a valid email address.",
  BACKEND_UNREACHABLE: "We can't reach the server right now. Please try again in a moment.",
};

function authMessage(code: string) {
  return AUTH_ERRORS[code] ?? "Something went wrong. Please try again.";
}

/** A short code for the database functions' errors; pages map it to a message (see notices.ts). */
function joinProblem(error: { message?: string } | null): NoticeCode {
  const message = error?.message ?? "";
  if (message.includes("already a member")) return "already_member";
  if (message.includes("invite not valid")) return "invite_invalid";
  return "join_failed";
}

async function createCompanyAs(user: CurrentUser, companyName: string) {
  const { error } = await clientAs(user).rpc("create_company", { company_name: companyName });
  return error ? joinProblem(error) : null;
}

async function acceptInviteAs(user: CurrentUser, token: string) {
  const { error } = await clientAs(user).rpc("accept_invite", { invite_token: token });
  return error ? joinProblem(error) : null;
}

/** Sign up. With an invite token the new user joins that company; otherwise they create one. */
export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = text(formData, "name", 80);
  const email = text(formData, "email", 254).toLowerCase();
  const password = String(formData.get("password") ?? "");
  const company = text(formData, "company", 80);
  const invite = text(formData, "invite", 100);

  if (!name) return { error: "Please enter your name." };
  if (!email.includes("@")) return { error: "Please enter a valid email address." };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };
  if (!invite && company.length < 2) return { error: "Please enter your company's name." };

  const result = await signUpOnServer(name, email, password);
  if ("error" in result) return { error: authMessage(result.error) };

  const user = await userFromSessionCookie(result.cookie);
  await setSessionCookie(result.cookie);
  if (!user) redirect("/app");

  const problem = invite ? await acceptInviteAs(user, invite) : await createCompanyAs(user, company);
  // The account exists either way; /app explains what's missing and lets them fix it.
  redirect(problem ? `/app?notice=${problem}` : "/app");
}

/** Sign in. With an invite token the user also joins that company. */
export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email", 254).toLowerCase();
  const password = String(formData.get("password") ?? "");
  const invite = text(formData, "invite", 100);
  if (!email || !password) return { error: "Please enter your email and password." };

  const result = await signInOnServer(email, password);
  if ("error" in result) return { error: authMessage(result.error) };
  await setSessionCookie(result.cookie);

  if (invite) {
    const user = await userFromSessionCookie(result.cookie);
    const problem = user ? await acceptInviteAs(user, invite) : null;
    if (problem) redirect(`/app?notice=${problem}`);
  }
  redirect("/app");
}

export async function signOut() {
  await signOutOnServer();
  await clearSessionCookie();
  redirect("/");
}

/** For a signed-in user who has no company yet. */
export async function createCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const company = text(formData, "company", 80);
  if (company.length < 2) return { error: "Please enter your company's name." };
  const problem = await createCompanyAs(user, company);
  if (problem) return { error: NOTICES[problem] };
  redirect("/app");
}

/** For a signed-in user who opens an invite link. */
export async function joinWithInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const problem = await acceptInviteAs(user, text(formData, "invite", 100));
  if (problem) return { error: NOTICES[problem] };
  redirect("/app");
}

/** Admins only (the database refuses anyone else): create a new invite link. */
export async function createInvite(): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const membership = await getMembership(user);
  if (membership?.role !== "admin") return { error: "Only admins can create invite links." };

  const { error } = await clientAs(user)
    .from("invites")
    .insert({ company_id: membership.companyId });
  if (error) return { error: "We couldn't create an invite link. Please try again." };
  refresh();
  return { ok: "New invite link created." };
}

/** Admins only: turn an invite link off. */
export async function revokeInvite(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  await clientAs(user)
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", text(formData, "id", 64));
  refresh();
}

/** Admins only: remove an employee from the company (never yourself). */
export async function removeMember(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  await clientAs(user).from("members").delete().eq("user_id", text(formData, "userId", 128));
  refresh();
}
