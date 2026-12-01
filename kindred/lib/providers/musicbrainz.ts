import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerFetch, record, records, text, type Fields, type Item, type Result } from "./types";

function song(row: Fields): Item | null {
  const id = text(row.provider_id);
  const title = text(row.title);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !title) return null;
  return { category: "songs", provider_id: id, title, taste: text(row.artist), detail: text(row.artist), source: `https://musicbrainz.org/recording/${id}` };
}

export async function getSongsById(ids: string[]) {
  const admin = createAdminClient();
  if (!admin || !ids.length) return [];
  const { data } = await admin.from("musicbrainz_recordings").select("provider_id,title,artist").in("provider_id", ids);
  return (data ?? []).map(song).filter(item => item !== null);
}

export async function searchSongs(query: string): Promise<Result<Item>> {
  const agent = process.env.MUSICBRAINZ_USER_AGENT;
  const admin = createAdminClient();
  if (!agent || agent.includes("maintainer@example.com") || !admin) return { status: "unavailable" };
  const term = query.trim().replace(/\s+/g, " ").toLowerCase();
  const key = createHash("sha256").update(term).digest("hex");

  let permitId: string | null = null;
  try {
    const cache = await admin.from("musicbrainz_search_cache").select("results")
      .eq("query_key", key).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (cache.error) return { status: "unavailable" };
    if (cache.data) return { status: "ok", items: records(cache.data.results).map(song).filter(item => item !== null) };

    const permit = await admin.rpc("take_musicbrainz_permit");
    if (permit.error) return { status: "unavailable" };
    if (!permit.data) return { status: "busy" };
    permitId = permit.data;

    const phrase = term.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    const url = new URL("https://musicbrainz.org/ws/2/recording");
    url.search = new URLSearchParams({
      query: `recording:"${phrase}" OR artist:"${phrase}"`, fmt: "json", limit: "15",
    }).toString();
    const response = await providerFetch("musicbrainz.search", url, { "User-Agent": agent });
    if (response.status === 429 || response.status === 503) return { status: "busy" };
    if (!response.ok) return { status: "unavailable" };

    const normalized = records(record(await response.json()).recordings).flatMap(row => {
      const artist = records(row["artist-credit"] ?? []).map(credit =>
        text(credit.name || record(credit.artist).name) + (typeof credit.joinphrase === "string" ? credit.joinphrase : ""),
      ).join("").trim();
      const item = song({ provider_id: row.id, title: row.title, artist });
      return item ? [{ provider_id: item.provider_id, title: item.title, artist }] : [];
    });
    const rows = [...new Map(normalized.map(row => [row.provider_id, row])).values()];
    if (rows.length) {
      const write = await admin.from("musicbrainz_recordings").upsert(rows);
      if (write.error) return { status: "unavailable" };
    }
    await Promise.all([
      admin.from("musicbrainz_search_cache").delete().lte("expires_at", new Date().toISOString()),
      admin.from("musicbrainz_search_cache").upsert({
        query_key: key, results: rows, expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }),
    ]);
    return { status: "ok", items: rows.map(song).filter(item => item !== null) };
  } catch {
    return { status: "unavailable" };
  } finally {
    if (permitId) await admin.rpc("finish_musicbrainz_permit", { held_permit: permitId });
  }
}
