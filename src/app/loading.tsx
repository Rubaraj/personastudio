import { BrandLoader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <main className="flex flex-1 items-center justify-center bg-canvas px-4">
      <BrandLoader variant="fullscreen" label="Loading PersonaStudio…" />
    </main>
  );
}
