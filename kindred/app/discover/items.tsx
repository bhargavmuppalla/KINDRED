import Image from "next/image";
import Link from "next/link";
import { signSelection } from "@/lib/item-selection";
import { providers, type Category, type Item } from "@/lib/providers/types";
import type { createSupabaseClient } from "@/lib/supabase/server";
import { updateItem } from "./actions";

export type Session = {
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseClient>>>;
  userId: string;
};

type ItemState = { score?: number; saved: boolean };
const ratings = [
  { value: -1, label: "Not for me" },
  { value: 1, label: "Liked it" },
  { value: 2, label: "Loved it" },
];

async function itemStates(session: Session, items: Item[]) {
  const states = new Map<string, ItemState>();
  if (!items.length) return states;

  const { supabase, userId } = session;
  const { category } = items[0];
  const catalog = await supabase.from("catalog_items").select("id,provider_id")
    .match({ category, provider: providers[category] }).in("provider_id", items.map(item => item.provider_id));
  if (catalog.error) return null;
  const catalogIds = catalog.data.map(item => item.id);
  if (!catalogIds.length) return states;

  const [scores, saves] = await Promise.all([
    supabase.from("ratings").select("item_id,score").eq("user_id", userId).in("item_id", catalogIds),
    supabase.from("saved_items").select("item_id").eq("user_id", userId).in("item_id", catalogIds),
  ]);
  if (scores.error || saves.error) return null;
  const byId = new Map(scores.data.map(row => [row.item_id, row.score]));
  const saved = new Set(saves.data.map(row => row.item_id));
  for (const item of catalog.data) {
    states.set(item.provider_id, { score: byId.get(item.id), saved: saved.has(item.id) });
  }
  return states;
}

export function Credits({ category }: { category: Category }) {
  return (
    <footer className="space-y-2 border-t border-zinc-300 pt-4 text-sm">
      <h2 className="font-semibold">Credits</h2>
      {category === "movies" && (
        <>
          <a href="https://www.themoviedb.org"><Image src="/tmdb.svg" alt="TMDB" width={77} height={10} unoptimized /></a>
          <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        </>
      )}
      {category === "food" && <p>Places by <a className="underline" href="https://www.geoapify.com/">Geoapify</a> and <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</p>}
      {category === "songs" && <p>Recording data from <a className="underline" href="https://musicbrainz.org/">MusicBrainz</a>.</p>}
    </footer>
  );
}

export async function ItemList({ items, session, path, explanations }: {
  items: Item[]; session: Session | null; path: string; explanations?: Map<string, string>;
}) {
  const states = session ? await itemStates(session, items) : null;
  const choiceClass = "min-h-11 rounded-lg border border-zinc-400 px-3 py-2 text-sm aria-pressed:bg-foreground aria-pressed:text-background";

  return (
    <>
      {!session && items.length > 0 && <p><Link href="/account" className="underline">Sign in</Link> to rate and save.</p>}
      {session && !states && <p role="alert">Your ratings are temporarily unavailable.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(item => {
          const state = states?.get(item.provider_id);
          const selection = session && states && signSelection(item, session.userId, path);
          return (
            <li key={item.provider_id} className="min-w-0 space-y-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
              <h3 className="break-words text-lg font-semibold">
                {item.source ? <a className="hover:underline" href={item.source}>{item.title}</a> : item.title}
              </h3>
              {item.detail && <p className="break-words text-sm">{item.detail}</p>}
              {explanations?.has(item.provider_id) && <p className="text-sm">{explanations.get(item.provider_id)}</p>}
              {selection && (
                <form action={updateItem} className="space-y-2">
                  <input type="hidden" name="selection" value={selection} />
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Your rating</legend>
                    <div className="flex flex-wrap gap-2">
                      {ratings.map(choice => (
                        <button className={choiceClass} key={choice.value} type="submit" name="intent"
                          value={choice.value} aria-pressed={state?.score === choice.value}>{choice.label}</button>
                      ))}
                    </div>
                  </fieldset>
                  <button className={choiceClass} type="submit" name="intent" value={state?.saved ? "unsave" : "save"}>
                    {state?.saved ? "Remove from saved" : "Save"}
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
