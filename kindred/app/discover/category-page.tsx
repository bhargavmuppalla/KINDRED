import { Suspense } from "react";
import { Navigation, sections } from "./navigation";
import { Discovery } from "./view";
import type { Category } from "@/lib/providers/types";

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

export function CategoryPage({ category, searchParams }: { category: Category; searchParams: Search }) {
  const section = sections[category];
  return (
    <>
      <Navigation category={category} />
      <main id="main-content" className={`site-shell inner-main category-${category}`}>
        <header className="page-intro flex items-start gap-4">
          <span className="category-symbol mt-1" aria-hidden="true">{section.mark}</span>
          <div>
            <h1 className="page-title">{section.title}</h1>
            <p>{section.description}</p>
          </div>
        </header>
        <Suspense fallback={<p className="surface" role="status">Loading {section.title.toLowerCase()}…</p>}>
          <Discovery category={category} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
