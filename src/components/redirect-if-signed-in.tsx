import { redirect } from "next/navigation";
import { readCurrentUser } from "@/lib/backend";

/**
 * On the sign-in and sign-up pages: someone already signed in goes straight to their dashboard
 * instead of being asked to sign in again. Render it inside <Suspense> (it reads the cookie).
 */
export async function RedirectIfSignedIn() {
  if (await readCurrentUser()) redirect("/app");
  return null;
}
