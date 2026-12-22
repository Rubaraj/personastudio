import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";

/** `homeHref`: where the logo goes. Signed-in pages pass "/app", so it never looks like signing out. */
export function SiteHeader({ children, homeHref = "/" }: { children?: React.ReactNode; homeHref?: string }) {
  return (
    <header className="border-b bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href={homeHref} className="inline-flex shrink-0 items-center gap-2 font-semibold tracking-tight sm:gap-2.5">
          <BrandMark className="size-7" />
          <span>PersonaStudio</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {children}
        </nav>
      </div>
    </header>
  );
}

/** A centered card layout for the sign-in, sign-up and join pages. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-10 sm:px-6 sm:py-16">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-2 text-muted-foreground">{subtitle}</p> : null}
        <div className="mt-8">{children}</div>
      </main>
    </>
  );
}
