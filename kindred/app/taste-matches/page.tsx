import Link from "next/link";
import { Suspense } from "react";
import { GuestFlow } from "@/app/discover/guest-flow";
import { Credits } from "@/app/discover/items";
import { Navigation } from "@/app/discover/navigation";
import { signSelection } from "@/lib/item-selection";
import { discoverMovies } from "@/lib/providers/tmdb";
import { createSupabaseClient } from "@/lib/supabase/server";
import { loadTasteMatches, tasteFilter } from "@/lib/taste-matches";
import { MatchCard, MatchCredits, MatchFilters, RateMore } from "./cards";

export const metadata = { title: "Taste Matches" };

async function TastePreview({ searchParams }: PageProps<"/taste-matches">) {
  const [params, supabase] = await Promise.all([searchParams, createSupabaseClient()]);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const flow = typeof params.flow === "string" ? params.flow : undefined;
  const auth = await supabase?.auth.getClaims();
  const userId = auth?.data?.claims.sub;
  const signedIn = Boolean(userId);
  if (supabase && userId && flow !== "save" && flow !== "preview") {
    const filter = tasteFilter(params.category);
    const matches = await loadTasteMatches(userId, filter);
    return <>
      <MatchFilters filter={filter} />
      {params.error === "update" && <p role="alert" className="status-panel">Couldn’t update your rating or save. Try again.</p>}
      {matches === null ? <p role="status" className="status-panel">Matches are temporarily unavailable.</p>
        : matches.length > 0 ? matches.map(match =>
          <MatchCard key={match.match_id} match={match} filter={filter} session={{ supabase, userId }} />,
        ) : <RateMore filter={filter} />}
      {matches && <MatchCredits matches={matches} />}
      <Link className="inline-block underline" href="/taste-matches?flow=save">Save guest ratings to include them in matches</Link>
    </>;
  }

  const movies = await discoverMovies(query);
  const items = movies.status === "ok" ? movies.items.flatMap(item => {
    const receipt = signSelection(item, "guest", "/movies");
    return receipt ? [{ ...item, receipt }] : [];
  }) : [];

  return (
    <>
      <form action="/taste-matches" className="surface space-y-2">
        {flow && <input type="hidden" name="flow" value={flow} />}
        <label htmlFor="search" className="block font-medium">Find a movie you’ve seen</label>
        <div className="flex max-w-2xl gap-2">
          <input id="search" name="q" type="search" className="field" defaultValue={query} maxLength={100} />
          <button className="button button-primary">Search</button>
        </div>
        {movies.status !== "ok" && <p role="status">Movies are temporarily unavailable. Try searching again.</p>}
        {movies.status === "ok" && !items.length && query && <p role="status">No movies found. Try a different title.</p>}
      </form>
      <GuestFlow key={flow ?? ""} category="movies" from="taste-matches" items={items}
        signedIn={signedIn} flow={flow === "matches" ? "preview" : flow} />
      <Credits category="movies" />
    </>
  );
}

export default function TasteMatchesPage(props: PageProps<"/taste-matches">) {
  return (
    <>
      <Navigation tasteMatches />
      <main id="main-content" className="site-shell inner-main category-movies">
        <header className="page-intro">
          <h1 className="page-title">Taste Matches</h1>
          <p>Who shares your taste? Start with three movies you’ve seen to find picks from people who rate like you.</p>
          <p>Browse your picks as a guest. Sign in when you’re ready to save your ratings or see which members opted in to matching.</p>
        </header>
        <Suspense fallback={<p className="surface" role="status">Loading movies to rate…</p>}>
          <TastePreview {...props} />
        </Suspense>
      </main>
    </>
  );
}
