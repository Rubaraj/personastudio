import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="border-b bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
        <Link href="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
          <BrandMark className="size-7" />
          <span>PersonaStudio</span>
        </Link>
        <nav className="flex items-center gap-2">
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
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-2 text-muted-foreground">{subtitle}</p> : null}
        <div className="mt-8">{children}</div>
      </main>
    </>
  );
}
