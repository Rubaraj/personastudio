import { SiteHeader } from "@/components/site-header";
import { DashboardSkeleton } from "@/components/ui/loader";

export default function AppLoading() {
  return (
    <>
      <SiteHeader homeHref="/app" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <DashboardSkeleton />
      </main>
    </>
  );
}
