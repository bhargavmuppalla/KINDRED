import Link from "next/link";
import { Credits, ItemList, type Session } from "@/app/discover/items";
import { categories } from "@/lib/providers/types";
import { filters, names, singular, tastePath, type TasteFilter, type TasteMatch } from "@/lib/taste-matches";

export function MatchFilters({ filter }: { filter: TasteFilter }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Filter taste matches">
      {filters.map(option => <Link key={option} href={tastePath(option)} prefetch={false}
        aria-current={option === filter ? "page" : undefined}
        className={`button${option === filter ? " button-primary" : ""}`}>{names[option]}</Link>)}
    </nav>
  );
}

export function MatchCredits({ matches }: { matches: TasteMatch[] }) {
  const sources = new Set(matches.flatMap(match => [...match.favorites, ...match.picks].map(item => item.category)));
  return categories.filter(category => sources.has(category)).map(category => <Credits key={category} category={category} />);
}

export function MatchCard({ match, filter, session, profile = false }: {
  match: TasteMatch; filter: TasteFilter; session: Session; profile?: boolean;
}) {
  const [strongest] = match.evidence;
  const strongestFavorite = match.favorites.find(item => item.category === strongest.category && item.bothLoved);
  const missing = categories.filter(category => !match.evidence.some(item => item.category === category));
  const path = tastePath(filter, profile ? match.match_id : undefined);

  return (
    <article className="surface space-y-5" aria-label={match.display_name}>
      <header className="space-y-2">
        <h2 className="section-title break-words">{profile ? match.display_name : (
          <Link prefetch={false} className="underline" href={tastePath(filter, match.match_id)}>{match.display_name}</Link>
        )}</h2>
        <p className="font-semibold">Strong {singular[strongest.category]} match
          {filter === "overall" && missing.length > 0 && ` · ${missing.map(category => names[category]).join(" and ")} taste still unknown`}
        </p>
        <p>You agreed on {strongest.agreed} of {strongest.shared} shared {names[strongest.category].toLowerCase()}
          {strongestFavorite ? ` and both loved ${strongestFavorite.title}` : ""}.</p>
        {filter === "overall" && match.evidence.length > 1 && (
          <ul className="flex flex-wrap gap-3 text-sm text-muted">
            {match.evidence.map(item => <li key={item.category}>{names[item.category]} · {item.agreed} of {item.shared} agreed</li>)}
          </ul>
        )}
      </header>
      {match.favorites.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Shared favorites</h3>
          <ul className="list-inside list-disc">
            {match.favorites.map(item => <li key={`${item.category}:${item.provider_id}`}>
              {item.title}{item.bothLoved && <span className="text-sm text-muted"> · Both loved it</span>}
            </li>)}
          </ul>
        </section>
      )}
      <section className="space-y-2">
        <h3 className="font-semibold">Picks from {match.display_name}</h3>
        {match.picks.length === 0 && <p>No unrated favorites to show right now.</p>}
        {categories.map(category => {
          const items = match.picks.filter(item => item.category === category);
          if (!items.length) return null;
          return <ItemList key={category} items={items} session={session} path={path}
            explanations={new Map(items.map(item => [item.provider_id, `${match.display_name} loved this.`]))} />;
        })}
        {(filter === "food" || filter === "overall") && match.evidence.some(item => item.category === "food") &&
          <Link className="underline" href="/food">Set or change your restaurant area</Link>}
      </section>
    </article>
  );
}

export function RateMore({ filter }: { filter: TasteFilter }) {
  return (
    <section className="surface space-y-3">
      <h2 className="section-title">No matches here yet</h2>
      <p>Rate more familiar items to build overlap. A match needs at least three shared ratings and 75% agreement in a category.</p>
      <div className="flex flex-wrap gap-2">
        {categories.filter(category => filter === "overall" || filter === category).map(category =>
          <Link className="button" prefetch={false} key={category} href={`/${category}`}>Rate {names[category].toLowerCase()}</Link>,
        )}
      </div>
    </section>
  );
}
