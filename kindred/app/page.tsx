import Link from "next/link";
import { Navigation } from "./discover/navigation";

const destinations = [
  { href: "/movies", title: "Movies", description: "Browse popular movies or search by title." },
  { href: "/food", title: "Food", description: "Find nearby restaurants by ZIP code, city, or device location." },
  { href: "/songs", title: "Songs", description: "Look up recordings by title or artist." },
];

export default function Home() {
  return (
    <>
      <Navigation />
      <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-12 sm:px-6">
        <div className="max-w-xl space-y-3">
          <h1 className="text-4xl font-bold sm:text-5xl">Movies, food, and songs</h1>
          <p className="text-lg">Rate what you try and get recommendations from people who share your taste.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {destinations.map(({ href, title, description }) => (
            <Link key={href} href={href} prefetch={false}
              className="space-y-2 rounded-xl border border-zinc-300 p-5 hover:border-foreground dark:border-zinc-700">
              <h2 className="text-xl font-semibold">{title}</h2>
              <p>{description}</p>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
