import Link from "next/link";
import { cookies } from "next/headers";
import { findFood } from "@/app/food/actions";
import { DeviceLocation } from "@/app/food/device-location";
import { findLocations, findRestaurants, point, type Place } from "@/lib/providers/geoapify";
import { getSongsById, searchSongs } from "@/lib/providers/musicbrainz";
import { discoverMovies, getTmdbMovie } from "@/lib/providers/tmdb";
import { record, text, type Category, type Item, type Result } from "@/lib/providers/types";
import { createSupabaseClient } from "@/lib/supabase/server";
import { Credits, ItemList, type Session } from "./items";
import { GuestFlow } from "./guest-flow";
import { signSelection } from "@/lib/item-selection";

const submitClass = "button button-primary";
const inputClass = "field";

type Query = { [name: string]: string | string[] | undefined };

async function foodArea() {
  const area = (await cookies()).get("kindred-food-area");
  try {
    return record(JSON.parse(area?.value ?? "{}"));
  } catch {
    return {};
  }
}

async function foodResults(area: Awaited<ReturnType<typeof foodArea>>) {
  const query = text(area.query).slice(0, 100);
  const center = point(area.lon, area.lat);
  if (center) return { results: await findRestaurants(center), label: text(area.label).slice(0, 200) };
  if (!query) return {};

  const locations = await findLocations(query);
  if (locations.status !== "ok" || locations.items.length === 0) {
    return { locationStatus: locations.status === "ok" ? "empty" : "unavailable" };
  }
  if (locations.items.length > 1) return { choices: locations.items };
  const [place] = locations.items;
  return { results: await findRestaurants(place), label: place.label };
}

async function recentSongs(session: Session | null) {
  if (!session) return [];
  const { data } = await session.supabase.from("catalog_items").select("provider_id")
    .eq("category", "songs").order("added_at", { ascending: false }).limit(8);
  const ids = (data ?? []).map(row => row.provider_id);
  const songs = await getSongsById(ids);
  return ids.flatMap(id => songs.filter(song => song.provider_id === id));
}

async function recommendations(category: Category, session: Session | null, discovered: Item[]) {
  if (!session || (category === "food" && !discovered.length)) return { items: [], explanations: new Map<string, string>() };
  const { data, error } = await session.supabase.rpc("kindred_recommendations", {
    requested_category: category,
    nearby_provider_ids: category === "food" ? discovered.map(item => item.provider_id) : [],
  });
  if (error) console.warn("Database request failed", { step: "recommendations", code: error.code });
  const matches = (data ?? []) as {
    provider_id: string; overlap_count: number; agreement_count: number; loved: boolean;
  }[];
  const known = new Map(discovered.map(item => [item.provider_id, item]));
  const missing = matches.filter(match => !known.has(match.provider_id)).map(match => match.provider_id);
  if (category === "movies") {
    for (const item of await Promise.all(missing.map(getTmdbMovie))) {
      if (item) known.set(item.provider_id, item);
    }
  }
  if (category === "songs") {
    for (const item of await getSongsById(missing)) known.set(item.provider_id, item);
  }
  const explanations = new Map(matches.map(match => [
    match.provider_id,
    `Someone who agreed with ${match.agreement_count} of your ${match.overlap_count} shared ratings ${match.loved ? "loved" : "liked"} this.`,
  ]));
  const items = matches.flatMap(match => {
    const item = known.get(match.provider_id);
    return item ? [item] : [];
  });
  return { items, explanations };
}

function LocationChoices({ choices }: { choices: Place[] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Choose a location</h2>
      <ul className="flex flex-wrap gap-2">
        {choices.map(place => (
          <li key={place.label}>
            <form action={findFood}>
              <input type="hidden" name="mode" value="choice" />
              <input type="hidden" name="label" value={place.label} />
              <input type="hidden" name="lat" value={place.lat} />
              <input type="hidden" name="lon" value={place.lon} />
              <button className="button">{place.label}</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function Discovery({ category, searchParams }: { category: Category; searchParams: Promise<Query> }) {
  const [params, supabase] = await Promise.all([searchParams, createSupabaseClient()]);
  const auth = await supabase?.auth.getClaims();
  const userId = auth?.data?.claims.sub;
  const session = supabase && userId ? { supabase, userId } : null;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const path = `/${category}${query && category !== "food" ? `?${new URLSearchParams({ q: query })}` : ""}`;
  const area = category === "food" ? await foodArea() : {};
  const food = category === "food" ? await foodResults(area) : {};
  let results: Result<Item> | undefined;
  if (category === "movies") results = await discoverMovies(query);
  if (category === "songs") results = query ? await searchSongs(query) : { status: "ok", items: await recentSongs(session) };
  if (category === "food") results = food.results;

  const items = results?.status === "ok" ? results.items : [];
  const picks = await recommendations(category, session, items);
  const flow = typeof params.flow === "string" ? params.flow : undefined;
  const people = session && flow === "matches"
    ? await session.supabase.rpc("discover_taste_members", { requested_category: category })
    : null;
  const guestItems = items.flatMap(item => {
    const receipt = signSelection(item, "guest", `/${category}`);
    return receipt ? [{ ...item, receipt }] : [];
  });
  const error = results?.status === "busy" ? "MusicBrainz is busy. Wait a moment and try again."
    : results?.status === "unavailable" ? "Results are temporarily unavailable. Try again."
    : food.locationStatus === "unavailable" ? "Location search is temporarily unavailable. Try again."
    : food.locationStatus === "empty" ? "No matching U.S. location. Try another ZIP code or city."
    : null;

  return (
    <div className="space-y-8">
      {params.error === "update" && <p role="alert">Couldn’t update your rating or save. Try again.</p>}
      {params.error === "location" && <p role="alert">Enter a valid ZIP code or city, or try your location again.</p>}

      {category === "food" ? (
        <div className="surface space-y-4">
          <form action={findFood} className="max-w-lg space-y-2">
            <input type="hidden" name="mode" value="manual" />
            <label className="block font-medium" htmlFor="food-location">U.S. ZIP code or city</label>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <input id="food-location" name="location" className={inputClass} defaultValue={text(area.query)}
                minLength={2} maxLength={100} required />
              <button className={submitClass}>Find restaurants</button>
            </div>
          </form>
          <DeviceLocation />
          {food.choices && <LocationChoices choices={food.choices} />}
        </div>
      ) : (
        <form action={`/${category}`} className="surface space-y-2">
          <label className="block font-medium" htmlFor="search">{category === "movies" ? "Movie title" : "Song title or artist"}</label>
          <div className="flex max-w-2xl gap-2">
            <input id="search" name="q" type="search" className={inputClass} defaultValue={query} maxLength={100}
              required={category === "songs"} />
            <button className={submitClass}>Search</button>
          </div>
          {query && <Link href={`/${category}`} prefetch={false} className="text-sm underline">Clear search</Link>}
        </form>
      )}

      {error && (
        <div role="status" className="status-panel space-y-2">
          <p>{error}</p>
          {food.locationStatus !== "empty" && <a className="underline" href={path}>Try again</a>}
        </div>
      )}

      <GuestFlow key={`${category}:${flow ?? ""}`} category={category} items={guestItems} signedIn={Boolean(session)}
        flow={flow} memberMatches={people?.data ?? []} />

      {picks.items.length > 0 && (
        <section className="space-y-3">
          <h2 className="section-title">Recommended for you</h2>
          <ItemList items={picks.items} session={session} path={path} explanations={picks.explanations} />
        </section>
      )}

      {results?.status === "ok" && (
        <section className="space-y-3">
          <h2 className="section-title">
            {category === "food" ? (food.label === "Near you" ? "Restaurants near you" : `Restaurants near ${food.label}`)
              : query ? "Search results" : category === "movies" ? "Popular movies" : "Recently rated or saved songs"}
          </h2>
          {items.length > 0
            ? <ItemList items={items} session={session} path={path} />
            : <p>{category === "songs" && !query ? "Search for a title or artist to find a song." : "No results found. Try a different search."}</p>}
        </section>
      )}
      <Credits category={category} />
    </div>
  );
}
