import Link from "next/link";
import { getRestaurant } from "@/lib/providers/geoapify";
import { getSongsById } from "@/lib/providers/musicbrainz";
import { getTmdbMovie } from "@/lib/providers/tmdb";
import type { Category } from "@/lib/providers/types";
import type { Session } from "@/app/discover/items";

const ratings: Record<number, string> = { [-1]: "Not for me", 1: "Liked it", 2: "Loved it" };
const categories = { movies: "Movies", food: "Food", songs: "Songs" };

export async function MyRatings({ supabase, userId, page }: Session & { page: number }) {
  const { data, error } = await supabase.from("ratings")
    .select("score,catalog_items!inner(category,provider_id)")
    .eq("user_id", userId).order("updated_at", { ascending: false }).order("item_id")
    .range((page - 1) * 10, page * 10);
  if (error) return <p>Ratings are temporarily unavailable.</p>;
  const rows = data as unknown as { score: number; catalog_items: { category: Category; provider_id: string } }[];
  const shown = rows.slice(0, 10);
  const songs = await getSongsById(shown.filter(row => row.catalog_items.category === "songs").map(row => row.catalog_items.provider_id));
  const named = await Promise.all(shown.map(async ({ catalog_items: item, score }) => {
    const provider = item.category === "movies" ? await getTmdbMovie(item.provider_id)
      : item.category === "food" ? await getRestaurant(item.provider_id)
      : songs.find(song => song.provider_id === item.provider_id);
    return { ...item, title: provider?.title ?? `Unavailable ${item.category === "movies" ? "movie" : item.category === "food" ? "restaurant" : "song"}`, score };
  }));
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">My Ratings</h2>
      {named.length ? <ul className="divide-y">{named.map(item => (
        <li key={`${item.category}:${item.provider_id}`} className="py-2">
          <p className="break-words font-medium">{item.title}</p>
          <p className="text-sm">{categories[item.category]} · {ratings[item.score]}</p>
        </li>
      ))}</ul> : <p>You don’t have ratings on this page.</p>}
      <nav aria-label="Ratings pages" className="flex gap-4">
        {page > 1 && <Link className="underline" href={`/account?mode=ratings&page=${page - 1}`}>Previous</Link>}
        {rows.length > 10 && <Link className="underline" href={`/account?mode=ratings&page=${page + 1}`}>Next</Link>}
      </nav>
    </section>
  );
}
