import { readCurrentUser } from "@/lib/backend";
import { DEMO_USERS } from "@/lib/demo";

// GET /api/auth/session: is this browser signed in? The public pages stay static (served from the
// CDN), so they ask here after loading and swap "Sign in" for "Dashboard". Says nothing else about
// the user: no name, no email.
export async function GET() {
  const user = await readCurrentUser();
  const demo = !!user && Object.values(DEMO_USERS).some((d) => d.email === user.email);
  return Response.json(
    { signedIn: !!user, demo },
    { headers: { "cache-control": "private, no-store" } },
  );
}
