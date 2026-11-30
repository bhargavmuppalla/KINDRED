import { Suspense } from "react";
import { Navigation } from "@/app/discover/navigation";
import { Discovery } from "@/app/discover/view";

export default function Page({ searchParams }: PageProps<"/songs">) {
  return (
    <>
      <Navigation category="songs" />
      <main className="mx-auto w-full max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <h1 className="text-3xl font-bold">Songs</h1>
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Discovery category="songs" searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
