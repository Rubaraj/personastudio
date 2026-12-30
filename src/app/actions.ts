"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { after } from "next/server";
import {
  clearSessionCookie,
  clientAs,
  deleteSignInAccount,
  readCurrentUser,
  requestPasswordResetOnServer,
  resetPasswordOnServer,
  setSessionCookie,
  signInOnServer,
  signOutOnServer,
  signUpOnServer,
  userFromSessionCookie,
  type CurrentUser,
} from "@/lib/backend";
import { afterCompanyCreated, afterMemberJoined, billingEnabled, cancelForDeletion } from "@/lib/billing";
import { getMembership } from "@/lib/data";
import { DEMO_USERS } from "@/lib/demo";
import { NOTICES, failedChange, type NoticeCode } from "@/lib/notices";

/**
 * A form's answer. `values` brings back what was typed (never a password) with an error, so the
 * form can show it again: React clears a form once its action finishes.
 */
export type FormState = { error?: string; ok?: string; values?: Record<string, string> };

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
  INVALID_TOKEN: "This reset link has expired or was already used. Request a new one below.",
  over_request_rate_limit: "Too many tries. Please wait a minute and try again.",
  "429": "Too many tries. Please wait a minute and try again.",
};

function authMessage(code: string) {
  return AUTH_ERRORS[code] ?? "Something went wrong. Please try again.";
}

/** A short code for the database functions' errors; pages map it to a message (see notices.ts). */
function joinProblem(error: { message?: string } | null): NoticeCode {
  const message = error?.message ?? "";
  if (message.includes("already a member")) return "already_member";
  if (message.includes("invite not valid")) return "invite_invalid";
  if (message.includes("plan limit: people")) return "plan_people_full";
  return "join_failed";
}

// After the response, billing (when it's on) puts a new company on the free plan and counts who
// joined. It never holds up sign-up or joining; the nightly billing sync catches anything missed.
async function createCompanyAs(user: CurrentUser, companyName: string) {
  const { data, error } = await clientAs(user).rpc("create_company", { company_name: companyName });
  if (error) return joinProblem(error);
  if (data) after(() => afterCompanyCreated(data));
  return null;
}

async function acceptInviteAs(user: CurrentUser, token: string) {
  const { error } = await clientAs(user).rpc("accept_invite", { invite_token: token });
  if (error) return joinProblem(error);
  after(() => afterMemberJoined(user.id));
  return null;
}

/** Sign up. With an invite token the new user joins that company; otherwise they create one. */
export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = text(formData, "name", 80);
  const email = text(formData, "email", 254).toLowerCase();
  const password = String(formData.get("password") ?? "");
  const company = text(formData, "company", 80);
  const invite = text(formData, "invite", 100);

  const values = { name, email, company };
  if (!name) return { error: "Please enter your name.", values };
  if (!email.includes("@")) return { error: "Please enter a valid email address.", values };
  if (password.length < 8) return { error: "Use a password with at least 8 characters.", values };
  if (!invite && company.length < 2) return { error: "Please enter your company's name.", values };

  const result = await signUpOnServer(name, email, password);
  if ("error" in result) return { error: authMessage(result.error), values };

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
  const values = { email };
  if (!email || !password) return { error: "Please enter your email and password.", values };

  const result = await signInOnServer(email, password);
  if ("error" in result) return { error: authMessage(result.error), values };
  await setSessionCookie(result.cookie);

  if (invite) {
    const user = await userFromSessionCookie(result.cookie);
    const problem = user ? await acceptInviteAs(user, invite) : null;
    if (problem) redirect(`/app?notice=${problem}`);
  }
  redirect("/app");
}

/** Our site's origin, from the request. Server Functions already reject a mismatched Origin. */
async function siteOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Forgot password: Amplify emails a reset link that opens /reset-password. The answer is
 * the same whether or not the address has an account, so the form can't be used to find out.
 */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email", 254).toLowerCase();
  const values = { email };
  if (!email.includes("@")) return { error: "Please enter a valid email address.", values };

  const result = await requestPasswordResetOnServer(email, `${await siteOrigin()}/reset-password`);
  if ("error" in result) return { error: authMessage(result.error), values };
  return {
    ok: "If an account uses that email, we've sent it a link to choose a new password. The link works for 1 hour. Check your spam folder if it doesn't arrive in a few minutes.",
  };
}

/** Sets the new password from the emailed link, then sends the user to sign in with it. */
export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = text(formData, "token", 512);
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!token) return { error: authMessage("INVALID_TOKEN") };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const result = await resetPasswordOnServer(token, password);
  if ("error" in result) return { error: authMessage(result.error) };
  // The reset ends every session, so drop any cookie this browser still holds.
  await clearSessionCookie();
  redirect("/signin?notice=password_reset");
}

/**
 * Signs out, then goes home, or back to an invite link (`next`): someone signed in to the wrong
 * account can sign out right there and use the invite with another one.
 */
export async function signOut(formData?: FormData) {
  await signOutOnServer();
  await clearSessionCookie();
  const next = formData ? text(formData, "next", 120) : "";
  redirect(/^\/join\/[A-Za-z0-9_-]{1,100}$/.test(next) ? next : "/");
}

/** For a signed-in user who has no company yet. */
export async function createCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const company = text(formData, "company", 80);
  const values = { company };
  if (company.length < 2) return { error: "Please enter your company's name.", values };
  const problem = await createCompanyAs(user, company);
  if (problem) return { error: NOTICES[problem], values };
  redirect("/app");
}

/** Admins only (the database refuses anyone else, and the shared demo's name): rename the company. */
export async function renameCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const company = text(formData, "company", 80);
  const values = { company };
  if (company.length < 2) return { error: "Please enter your company's name.", values };
  const membership = await getMembership(user);
  if (membership?.role !== "admin") return { error: "Only admins can rename the company.", values };

  const { data, error } = await clientAs(user)
    .from("companies")
    .update({ name: company })
    .eq("id", membership.companyId)
    .select("id");
  if (error || !data?.length) {
    return { error: NOTICES[error ? failedChange(error) : "change_failed"], values };
  }
  refresh();
  return { ok: "Company name saved." };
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
  const { error } = await clientAs(user)
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", text(formData, "id", 64));
  if (error) redirect(`/app?notice=${failedChange(error)}`);
  refresh();
}

/**
 * Admins only: make someone an admin, or an admin an employee (yourself included). The database
 * checks who may do it, and never lets a company end up without an admin.
 */
export async function setMemberRole(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const role = text(formData, "role", 16);
  const { error } = await clientAs(user).rpc("set_member_role", {
    p_user: text(formData, "userId", 128),
    p_role: role === "admin" ? "admin" : "employee",
  });
  if (error) redirect(`/app?notice=${failedChange(error)}`);
  redirect("/app?notice=role_changed");
}

/** Admins only: remove someone else from the company (never yourself; never the last admin). */
export async function removeMember(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const { error } = await clientAs(user).from("members").delete().eq("user_id", text(formData, "userId", 128));
  if (error) redirect(`/app?notice=${failedChange(error)}`);
  refresh();
}

/** Admins only: ask for a bigger plan. The owner switches it (scripts/plans.mjs). */
export async function requestUpgrade(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const plan = text(formData, "plan", 40);
  if (!/^[a-z0-9-]{2,40}$/.test(plan)) return { error: "Choose a plan." };
  const { error } = await clientAs(user).rpc("request_upgrade", { p_plan: plan });
  if (error) {
    const message = error.message ?? "";
    if (message.includes("shared demo")) return { error: "The shared demo can't change plans. Create your own company to try this." };
    if (message.includes("already on this plan")) return { error: "Your company is already on that plan." };
    if (message.includes("admins only")) return { error: "Only an admin can ask for a bigger plan." };
    return { error: "That request didn't go through. Please try again." };
  }
  refresh();
  return { ok: "Request sent. Your new plan shows here as soon as it's switched." };
}

/**
 * Deletes the signed-in account for good: first their rows in our database (the whole company
 * when they are its only admin, which they confirm by typing its name), then the sign-in itself.
 */
export async function deleteAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  if (Object.values(DEMO_USERS).some((d) => d.email === user.email)) {
    return { error: "The shared demo accounts can't be deleted." };
  }
  const membership = await getMembership(user);
  // What the page showed, and what they agreed to. The database decides what really happens,
  // and refuses to delete a company unless they agreed to that.
  const companyToo = formData.get("companyToo") === "true" && membership !== null;
  const typed = text(formData, "confirm", 120);
  if (companyToo ? typed !== membership.companyName.trim() : typed !== "DELETE") {
    return { error: companyToo ? "Type the company's name exactly as shown to confirm." : "Type DELETE to confirm." };
  }

  // A company being deleted stops paying first: its subscription is cancelled (it ends with the
  // current billing period). If that fails, nothing is deleted.
  if (companyToo && membership.role === "admin" && billingEnabled()) {
    try {
      await cancelForDeletion(membership.companyId);
    } catch (e) {
      console.error(`deleteAccount: subscription not cancelled (${(e as { name?: string })?.name ?? "Error"})`);
      return { error: "We couldn't cancel your company's subscription, so nothing was deleted. Please try again in a minute." };
    }
  }

  const { error } = await clientAs(user).rpc("delete_my_account_data", { p_company_too: companyToo });
  if (error) {
    if (error.message?.includes("shared demo")) return { error: "This account is part of the shared demo, so it can't be deleted." };
    if (error.message?.includes("only admin")) {
      refresh();
      return {
        error: "You're now your company's only admin, so deleting your account would delete the company too. The page now shows what that removes.",
      };
    }
    return { error: "We couldn't delete your account. Please try again." };
  }

  const gone = await deleteSignInAccount(user.id);
  if ("error" in gone) {
    console.error(`deleteAccount: sign-in not deleted: ${gone.error}`);
    refresh();
    return { error: "Your data is deleted, but your sign-in couldn't be removed. Please try again." };
  }
  await clearSessionCookie();
  redirect("/signin?notice=account_deleted");
}
