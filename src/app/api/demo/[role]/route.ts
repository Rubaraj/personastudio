import { NextResponse } from "next/server";
import { setSessionCookie, signInOnServer } from "@/lib/backend";
import { DEMO_USERS, isDemoRole } from "@/lib/demo";

// POST /api/demo/admin or /api/demo/employee: signs the visitor in as a shared demo user.
// A POST (from a form button), so a link or prefetch can never sign anyone in by accident.
export async function POST(request: Request, ctx: RouteContext<"/api/demo/[role]">) {
  const { role } = await ctx.params;
  const home = new URL("/", request.url);
  const password = process.env.DEMO_PASSWORD;

  if (!isDemoRole(role) || !password) {
    home.searchParams.set("demo", "unavailable");
    return NextResponse.redirect(home, 303);
  }

  const result = await signInOnServer(DEMO_USERS[role].email, password);
  if ("error" in result) {
    home.searchParams.set("demo", "unavailable");
    return NextResponse.redirect(home, 303);
  }

  await setSessionCookie(result.cookie);
  return NextResponse.redirect(new URL("/app", request.url), 303);
}
