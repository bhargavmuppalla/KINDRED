import Link from "next/link";
import { categories, type Category } from "@/lib/providers/types";

const labels = { movies: "Movies", food: "Food", songs: "Songs" };

export function Navigation({ category }: { category?: Category }) {
  return (
    <header className="border-b border-zinc-300 dark:border-zinc-700">
      <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="text-xl font-bold">Kindred</Link>
        {categories.map(tab => (
          <Link key={tab} href={`/${tab}`} prefetch={false} aria-current={category === tab ? "page" : undefined}
            className="rounded-md py-2 text-sm aria-[current=page]:font-bold aria-[current=page]:underline">
            {labels[tab]}
          </Link>
        ))}
        <Link href="/account" prefetch={false} className="ml-auto rounded-md py-2 text-sm underline">Account</Link>
      </nav>
    </header>
  );
}
