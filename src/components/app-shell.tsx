import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { SiteHeader } from "@/components/site-header";
import { BrandLoader } from "@/components/ui/loader";
import { PendingButton } from "@/components/pending-button";

/** The signed-in frame: header with sign-out, a back link, and the page's content. */
export function AppShell({
  children,
  back = true,
  wide = false,
}: {
  children: React.ReactNode;
  back?: boolean;
  /** Room for wide tables (the team report). */
  wide?: boolean;
}) {
  return (
    <>
      <SiteHeader homeHref="/app">
        <form action={signOut}>
          <PendingButton variant="ghost" size="sm" idle="Sign out" busy="Signing out…" />
        </form>
      </SiteHeader>
      <main className={`mx-auto w-full ${wide ? "max-w-6xl" : "max-w-4xl"} flex-1 px-4 py-6 sm:px-6 sm:py-10`}>
        {back ? (
          <Link href="/app" className="text-sm text-muted-foreground hover:text-foreground">
            ← Dashboard
          </Link>
        ) : null}
        <div className="mt-4">
          <Suspense fallback={<BrandLoader label="Loading workspace…" />}>{children}</Suspense>
        </div>
      </main>
    </>
  );
}
