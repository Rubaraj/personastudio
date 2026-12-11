import "server-only";

import { redirect } from "next/navigation";
import { clientAs, readCurrentUser, type CurrentUser } from "./backend";

export type Role = "admin" | "employee";

export type Membership = {
  companyId: string;
  companyName: string;
  isDemo: boolean;
  role: Role;
};

export type Member = {
  userId: string;
  displayName: string;
  email: string;
  role: Role;
  joinedAt: string;
};

export type Invite = {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string;
};

/** The signed-in user, or a redirect to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  return user;
}

/** The user's company and role, or null if they haven't created or joined one yet. */
export async function getMembership(user: CurrentUser): Promise<Membership | null> {
  const { data, error } = await clientAs(user)
    .from("members")
    .select("role, company_id, companies(name, is_demo)")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load membership: ${error.code ?? ""} ${error.message}`);
  if (!data) return null;
  const company = (Array.isArray(data.companies) ? data.companies[0] : data.companies) as
    | { name: string; is_demo: boolean }
    | null;
  return {
    companyId: data.company_id as string,
    companyName: company?.name ?? "",
    isDemo: company?.is_demo ?? false,
    role: data.role as Role,
  };
}

/** Everyone in the user's company. Row level security limits this to their own company. */
export async function listMembers(user: CurrentUser): Promise<Member[]> {
  const { data, error } = await clientAs(user)
    .from("members")
    .select("user_id, display_name, email, role, joined_at")
    .order("joined_at", { ascending: true });
  if (error) throw new Error(`Could not load members: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((m) => ({
    userId: m.user_id as string,
    displayName: m.display_name as string,
    email: m.email as string,
    role: m.role as Role,
    joinedAt: m.joined_at as string,
  }));
}

/** Active invite links. Row level security returns them only to the company's admins. */
export async function listActiveInvites(user: CurrentUser): Promise<Invite[]> {
  const { data, error } = await clientAs(user)
    .from("invites")
    .select("id, token, created_at, expires_at")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load invites: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((i) => ({
    id: i.id as string,
    token: i.token as string,
    createdAt: i.created_at as string,
    expiresAt: i.expires_at as string,
  }));
}
