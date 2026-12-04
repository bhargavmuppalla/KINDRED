import { foodArea, foodResults } from "@/lib/food-area";
import { getRestaurant } from "@/lib/providers/geoapify";
import { getSongsById } from "@/lib/providers/musicbrainz";
import { getTmdbMovie } from "@/lib/providers/tmdb";
import { categories, type Category, type Item } from "@/lib/providers/types";
import { createAdminClient } from "@/lib/supabase/admin";

export const filters = ["overall", ...categories] as const;
export type TasteFilter = typeof filters[number];
export const names = { overall: "Overall", movies: "Movies", food: "Food", songs: "Songs" };
export const singular = { movies: "movie", food: "restaurant", songs: "song" };

type Reference = { category: Category; provider_id: string };
type Evidence = { category: Category; shared: number; agreed: number; both_loved: number };
export type TasteMatch = {
  match_id: string;
  display_name: string;
  evidence: Evidence[];
  favorites: (Item & { bothLoved: boolean })[];
  picks: Item[];
};

export function tasteFilter(value: unknown): TasteFilter {
  return filters.find(filter => filter === value) ?? "overall";
}

export function tastePath(filter: TasteFilter, id?: string) {
  return `/taste-matches${id ? `/${id}` : ""}${filter !== "overall" ? `?category=${filter}` : ""}`;
}

const itemKey = (item: Reference) => `${item.category}:${item.provider_id}`;

export async function loadTasteMatches(viewer: string, filter: TasteFilter, id?: string) {
  const admin = createAdminClient();
  if (!admin) return null;
  const nearby = filter === "overall" || filter === "food" ? await foodResults(await foodArea()) : {};
  const localItems = nearby.results?.status === "ok" ? nearby.results.items : [];
  const { data, error } = await admin.rpc("taste_match_profiles", {
    viewer, category_filter: filter, nearby_ids: localItems.map(item => item.provider_id),
    requested_match: id ?? null,
  });
  if (error) return null;

  const rows = (data ?? []) as (Omit<TasteMatch, "favorites" | "picks"> & {
    favorites: (Reference & { both_loved: boolean })[];
    picks: Reference[];
  })[];
  const known = new Map(localItems.map(item => [itemKey(item), item]));
  const refs = [...new Map(rows.flatMap(row => [...row.favorites, ...row.picks])
    .map(item => [itemKey(item), item])).values()].filter(item => !known.has(itemKey(item)));
  const songs = refs.filter(item => item.category === "songs").map(item => item.provider_id);
  const hydrated = await Promise.all([
    getSongsById(songs),
    Promise.all(refs.filter(item => item.category !== "songs").map(item =>
      item.category === "movies" ? getTmdbMovie(item.provider_id) : getRestaurant(item.provider_id))),
  ]);
  for (const item of hydrated.flat()) if (item) known.set(itemKey(item), item);

  return rows.map(row => ({
    ...row,
    favorites: row.favorites.flatMap(ref => {
      const item = known.get(itemKey(ref));
      return item ? [{ ...item, bothLoved: ref.both_loved }] : [];
    }),
    picks: row.picks.flatMap(ref => {
      const item = known.get(itemKey(ref));
      return item ? [item] : [];
    }),
  }));
}
