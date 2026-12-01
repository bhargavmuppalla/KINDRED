"use server";

import { events, type Draft, type FunnelEvent, type GuestItem, type Preview } from "@/lib/guest";
import { readSelection, signSelection } from "@/lib/item-selection";
import { getSongsById, searchSongs } from "@/lib/providers/musicbrainz";
import { discoverMovieGenre, discoverMovies, getTmdbMovie } from "@/lib/providers/tmdb";
import { categories, providers, type Category, type Item } from "@/lib/providers/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseClient } from "@/lib/supabase/server";

function verified(category: Category, drafts: Pick<Draft, "receipt" | "score">[]) {
  if (!categories.includes(category) || !Array.isArray(drafts) || drafts.length > 30) return null;
  const rows = new Map<string, { provider_id: string; score: -1 | 1 | 2; taste?: string }>();
  for (const row of drafts) {
    if (!row || typeof row.receipt !== "string" || ![-1, 1, 2].includes(row.score)) return null;
    const item = readSelection(row.receipt, "guest");
    if (!item || item.category !== category) return null;
    rows.set(item.providerId, { provider_id: item.providerId, score: row.score, taste: item.taste });
  }
  return [...rows.values()];
}

export async function startSongs(): Promise<GuestItem[]> {
  const results = await searchSongs("The Beatles");
  if (results.status !== "ok") return [];
  return results.items.slice(0, 10).flatMap(item => {
    const receipt = signSelection(item, "guest", "/songs");
    return receipt ? [{ ...item, receipt }] : [];
  });
}

export async function getGuestPreview(
  category: Category, drafts: Pick<Draft, "receipt" | "score">[], options: GuestItem[],
): Promise<Preview | null> {
  const rows = verified(category, drafts);
  if (!rows || rows.length < 3 || !Array.isArray(options) || options.length > 40) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const available = options.filter(option => {
    if (!option || typeof option.receipt !== "string") return false;
    const value = readSelection(option.receipt, "guest");
    return value?.category === category && value.providerId === option.provider_id;
  });
  const rated = new Set(rows.map(row => row.provider_id));
  const { data, error } = await admin.rpc("guest_taste_picks", {
    requested_category: category,
    draft: rows.map(({ provider_id, score }) => ({ provider_id, score })),
    nearby_ids: category === "food" ? available.map(item => item.provider_id) : [],
  });
  if (error) return null;
  const ids: string[] = (data ?? []).map((row: { provider_id: string }) => row.provider_id);
  const matches = category === "movies" ? (await Promise.all(ids.map(getTmdbMovie))).filter(item => item !== null)
    : category === "songs" ? await getSongsById(ids)
    : ids.flatMap(id => available.filter(item => item.provider_id === id));
  if (matches.length) return {
    title: "Taste matches",
    items: matches,
    explanation: "People with similar ratings liked these unrated picks.",
  };

  const taste = rows.filter(row => row.score > 0 && row.taste).sort((a, b) => b.score - a.score)[0]?.taste;
  let alternatives: Item[] = available;
  if (category === "movies") {
    const result = taste ? await discoverMovieGenre(taste) : await discoverMovies("");
    if (result.status === "ok") alternatives = [...result.items, ...available];
  }
  const unique = [...new Map(alternatives.map(item => [item.provider_id, item])).values()]
    .filter(item => !rated.has(item.provider_id));
  const preferred = taste ? unique.filter(item => item.taste === taste) : [];
  const prioritized = preferred.length > 0;
  return {
    title: "Fallback picks",
    items: (prioritized ? preferred : unique).slice(0, 5),
    explanation: prioritized
      ? "We found too little overlap. These picks share a genre, cuisine, or artist with something you liked."
      : "We found too little overlap. These are other available picks in this category.",
  };
}

export async function saveGuestRatings(category: Category, drafts: Pick<Draft, "receipt" | "score">[]) {
  const rows = verified(category, drafts);
  const supabase = await createSupabaseClient(true);
  const session = await supabase?.auth.getClaims();
  const userId = session?.data?.claims.sub;
  const admin = createAdminClient();
  if (!rows?.length || !userId || !admin) return { ok: false as const };
  const { data, error } = await admin.rpc("import_kindred_ratings", {
    member_id: userId,
    selected_items: rows.map(({ provider_id, score }) => ({ category, provider: providers[category], provider_id, score })),
  });
  return error ? { ok: false as const } : { ok: true as const, imported: Number(data) };
}

export async function measureFunnel(visitId: string, category: Category, event: FunnelEvent) {
  if (typeof visitId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(visitId) ||
      !categories.includes(category) || !events.includes(event)) return;
  await createAdminClient()?.from("kindred_funnel_events").upsert({
    visit_id: visitId, category, event,
  }, { onConflict: "visit_id,category,event", ignoreDuplicates: true });
}

export async function getDraftMatches(category: Category, drafts: Pick<Draft, "receipt" | "score">[]) {
  const rows = verified(category, drafts);
  const client = await createSupabaseClient(true);
  const claims = await client?.auth.getClaims();
  const userId = claims?.data?.claims.sub;
  const admin = createAdminClient();
  if (!rows || rows.length < 3 || !userId || !admin) return null;
  const { data, error } = await admin.rpc("discover_draft_members", {
    requested_category: category, member_id: userId,
    draft: rows.map(({ provider_id, score }) => ({ provider_id, score })),
  });
  return error ? null : data as { display_name: string; shared: number; agreed: number }[];
}
