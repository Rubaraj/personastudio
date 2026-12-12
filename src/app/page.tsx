import { Suspense } from "react";
import Link from "next/link";
import { OAuthLanding } from "@/components/oauth-landing";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <OAuthLanding />
      <SiteHeader>
        <Link href="/signin" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Sign in
        </Link>
        <Link href="/signup" className={buttonVariants({ size: "sm" })}>
          Get started
        </Link>
      </SiteHeader>
      <main className="flex flex-1 flex-col items-center px-6 py-20 text-center">
        <p className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          AI roleplay training for teams
        </p>
        <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Practice the hard conversations before they happen.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Describe a training topic and AI turns it into a persona, like an upset customer or a
          skeptical buyer. Your team practices by voice or text and gets a scorecard after every
          session.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Create your company
          </Link>
        </div>

        <section className="mt-14 w-full max-w-xl rounded-xl border p-6">
          <h2 className="font-medium">Just looking? Try the demo company</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            No sign-up needed. The demo company is shared with other visitors.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <form action="/api/demo/admin" method="post">
              <Button type="submit" variant="outline">
                Try as Admin
              </Button>
            </form>
            <form action="/api/demo/employee" method="post">
              <Button type="submit" variant="outline">
                Try as Employee
              </Button>
            </form>
          </div>
          <Suspense fallback={null}>
            <DemoNotice searchParams={searchParams} />
          </Suspense>
        </section>

        <p className="mt-14 text-sm text-muted-foreground">
          Built on AWS Amplify for the Amplify Your Ideas competition.
        </p>
      </main>
    </>
  );
}

async function DemoNotice({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { demo } = await searchParams;
  if (demo !== "unavailable") return null;
  return (
    <p role="status" className="mt-4 text-sm text-destructive">
      The demo isn&apos;t available right now. Please try again in a few minutes.
    </p>
  );
}
