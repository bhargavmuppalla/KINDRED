import { providerFetch, record, records, text, type Fields, type Item, type Result } from "./types";

export const featuredMovieId = "329865";

function normalize(movie: Fields): Item | null {
  if (!Number.isSafeInteger(movie.id) || Number(movie.id) < 1 || movie.adult === true) return null;
  const title = text(movie.title);
  if (!title) return null;
  const genre = Array.isArray(movie.genre_ids) ? movie.genre_ids[0] : Array.isArray(movie.genres) ? record(movie.genres[0]).id : null;
  return {
    taste: Number.isInteger(genre) ? String(genre) : undefined,
    category: "movies",
    provider_id: String(movie.id),
    title,
    detail: text(movie.release_date).slice(0, 4),
    source: `https://www.themoviedb.org/movie/${movie.id}`,
  };
}

async function request(path: string, query?: string) {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) throw new Error("TMDB unavailable");
  const url = new URL(`https://api.themoviedb.org/3/movie/${path}`);
  if (query) {
    url.pathname = "/3/search/movie";
    url.search = new URLSearchParams({ query, include_adult: "false" }).toString();
  }
  const step = query ? "tmdb.search" : path === "popular" ? "tmdb.browse" : "tmdb.details";
  const response = await providerFetch(step, url, { Authorization: `Bearer ${token}` });
  if (!response.ok) throw new Error("TMDB unavailable");
  return record(await response.json());
}

export async function getTmdbMovie(id: string) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return null;
  try {
    const movie = normalize(await request(id));
    return movie?.provider_id === id ? movie : null;
  } catch {
    return null;
  }
}

export async function discoverMovies(query: string): Promise<Result<Item>> {
  try {
    const movies = records((await request("popular", query)).results).map(normalize);
    return { status: "ok", items: movies.filter(movie => movie !== null).slice(0, 20) };
  } catch {
    return { status: "unavailable" };
  }
}

export async function discoverMovieGenre(genre: string): Promise<Result<Item>> {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token || !/^\d{1,5}$/.test(genre)) return { status: "unavailable" };
  try {
    const url = new URL("https://api.themoviedb.org/3/discover/movie");
    url.search = new URLSearchParams({ with_genres: genre, include_adult: "false", sort_by: "popularity.desc" }).toString();
    const response = await providerFetch("tmdb.genre", url, { Authorization: `Bearer ${token}` });
    if (!response.ok) return { status: "unavailable" };
    return { status: "ok", items: records(record(await response.json()).results).map(normalize).filter(item => item !== null) };
  } catch {
    return { status: "unavailable" };
  }
}
