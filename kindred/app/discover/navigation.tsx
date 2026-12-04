import Link from "next/link";
import { categories, type Category } from "@/lib/providers/types";

export const sections = {
  movies: { title: "Movies", mark: "▶", description: "Browse popular movies or search by title." },
  food: { title: "Food", mark: "♨", description: "Find restaurants by ZIP, city, or device location." },
  songs: { title: "Songs", mark: "♫", description: "Find recordings by title or artist." },
};

export function Navigation({ category, account = false, tasteMatches = false }: { category?: Category; account?: boolean; tasteMatches?: boolean }) {
  return (
    <header className="site-header">
      <nav aria-label="Main navigation" className="site-shell site-nav">
        <Link href="/" className="wordmark"><span className="wordmark-mark" aria-hidden="true">✦</span>Kindred</Link>
        <div className="nav-categories">
          {categories.map(tab => (
            <Link key={tab} href={`/${tab}`} prefetch={false} aria-current={category === tab ? "page" : undefined}
              className="nav-tab">
              {sections[tab].title}
            </Link>
          ))}
          <Link href="/taste-matches" prefetch={false} aria-current={tasteMatches ? "page" : undefined} className="nav-tab">Taste Matches</Link>
        </div>
        <Link href="/account" prefetch={false} className="nav-account" aria-current={account ? "page" : undefined}>Account</Link>
      </nav>
    </header>
  );
}
