export const categories = ["movies", "food", "songs"] as const;
export type Category = typeof categories[number];

export const providers = { movies: "tmdb", food: "geoapify", songs: "musicbrainz" } as const;

export type Item = {
  category: Category;
  provider_id: string;
  title: string;
  detail?: string;
  taste?: string;
  source?: string;
};

export type Result<T> =
  | { status: "ok"; items: T[] }
  | { status: "busy" | "unavailable" };

export type Fields = Record<string, unknown>;

export function record(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
}

export function records(value: unknown): Fields[] {
  if (!Array.isArray(value)) throw new Error("Unexpected provider data");
  return value.map(record);
}

export async function providerFetch(step: string, url: URL | string, headers?: HeadersInit) {
  const started = performance.now();
  try {
    const response = await fetch(url, { headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6500) });
    if (!response.ok) console.warn("Provider request failed", {
      step, status: response.status, elapsedMs: Math.round(performance.now() - started),
    });
    return response;
  } catch (error) {
    console.warn("Provider request failed", {
      step, reason: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network",
      elapsedMs: Math.round(performance.now() - started),
    });
    throw error;
  }
}

export function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
