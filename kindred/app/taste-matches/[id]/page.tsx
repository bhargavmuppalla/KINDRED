import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Navigation } from "@/app/discover/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";
import { loadTasteMatches, tasteFilter, tastePath } from "@/lib/taste-matches";
import { MatchCard, MatchCredits } from "../cards";

export const metadata = { title: "Match profile", robots: { index: false, follow: false } };

async function Profile({ params, searchParams }: PageProps<"/taste-matches/[id]">) {
  const [{ id }, query, supabase] = await Promise.all([params, searchParams, createSupabaseClient()]);
  const auth = await supabase?.auth.getClaims();
  const userId = auth?.data?.claims.sub;
  if (!supabase || !userId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) notFound();
  const filter = tasteFilter(query.category);
  const matches = await loadTasteMatches(userId, filter, id);
  if (matches === null) return <p className="status-panel" role="status">This match is temporarily unavailable.</p>;
  const [match] = matches;
  if (!match) notFound();

  return <>
    <Link className="inline-block underline" href={tastePath(filter)}>Back to Taste Matches</Link>
    {query.error === "update" && <p role="alert" className="status-panel">Couldn’t update your rating or save. Try again.</p>}
    <MatchCard match={match} filter={filter} session={{ supabase, userId }} profile />
    <MatchCredits matches={[match]} />
  </>;
}

export default function ProfilePage(props: PageProps<"/taste-matches/[id]">) {
  return (
    <>
      <Navigation tasteMatches />
      <main id="main-content" className="site-shell inner-main category-movies">
        <h1 className="page-title">Match profile</h1>
        <Suspense fallback={<p role="status">Loading match…</p>}><Profile {...props} /></Suspense>
      </main>
    </>
  );
}
