import { Credits, ItemList, type Session } from "@/app/discover/items";
import { featuredMovieId, getTmdbMovie } from "@/lib/providers/tmdb";

export async function FeaturedMovie(session: Session) {
  const movie = await getTmdbMovie(featuredMovieId);
  if (!movie) return <p>The featured movie is temporarily unavailable.</p>;

  return (
    <section className="space-y-4 border-t border-zinc-300 pt-6">
      <h2 className="text-xl font-semibold">Featured movie</h2>
      <div className="grid"><ItemList items={[movie]} session={session} path="/account" /></div>
      <Credits category="movies" />
    </section>
  );
}
