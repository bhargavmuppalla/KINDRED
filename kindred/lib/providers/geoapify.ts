import { providerFetch, record, records, text, type Item, type Result } from "./types";

export type Point = { lon: number; lat: number };
export type Place = Point & { label: string };
export const restaurantRadius = 5000;
export const restaurantLimit = 20;

export function point(lon: unknown, lat: unknown): Point | null {
  if (typeof lon !== "number" || typeof lat !== "number" ||
      !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  return { lon, lat };
}

async function request(path: string, params: Record<string, string>) {
  const key = process.env.GEOAPIFY_API_KEY;
  if (!key) throw new Error("Geoapify unavailable");
  const url = new URL(`https://api.geoapify.com/${path}`);
  url.search = new URLSearchParams({ ...params, apiKey: key }).toString();
  const step = path === "v1/geocode/search" ? "geoapify.geocoding" : "geoapify.places";
  const response = await providerFetch(step, url);
  if (!response.ok) throw new Error("Geoapify unavailable");
  return record(await response.json());
}

export async function findLocations(query: string): Promise<Result<Place>> {
  const zip = /^\d{5}$/.test(query);
  try {
    const data = await request("v1/geocode/search", {
      ...(zip ? { postcode: query, type: "postcode" } : { text: query, type: "city" }),
      filter: "countrycode:us", limit: zip ? "1" : "5", format: "json",
    });
    const places = records(data.results).flatMap(row => {
      const coords = point(row.lon, row.lat);
      const label = text(row.formatted);
      return coords && label ? [{ ...coords, label }] : [];
    });
    return { status: "ok", items: [...new Map(places.map(place => [place.label, place])).values()] };
  } catch {
    return { status: "unavailable" };
  }
}

export async function findRestaurants(center: Point, radius = restaurantRadius, limit = restaurantLimit): Promise<Result<Item>> {
  if (!point(center.lon, center.lat) || !Number.isInteger(radius) || radius < 1 || radius > restaurantRadius ||
      !Number.isInteger(limit) || limit < 1 || limit > restaurantLimit) return { status: "unavailable" };
  try {
    const data = await request("v2/places", {
      categories: "catering.restaurant",
      filter: `circle:${center.lon},${center.lat},${radius}`,
      bias: `proximity:${center.lon},${center.lat}`, limit: String(limit),
    });
    const items = records(data.features).flatMap(({ properties }) => {
      const place = record(properties);
      const title = text(place.name), provider_id = text(place.place_id);
      return title && provider_id && provider_id.length <= 255
        ? [{ category: "food" as const, provider_id, title, detail: text(place.formatted),
            taste: Array.isArray(place.categories) ? place.categories.find((category): category is string => typeof category === "string" && category.startsWith("catering.restaurant.")) : undefined }]
        : [];
    });
    return { status: "ok", items: [...new Map(items.map(item => [item.provider_id, item])).values()] };
  } catch {
    return { status: "unavailable" };
  }
}

export async function getRestaurant(id: string): Promise<Item | null> {
  try {
    const data = await request("v2/place-details", { id, features: "details" });
    const place = record(records(data.features)[0]?.properties);
    const title = text(place.name);
    return title ? { category: "food", provider_id: id, title, detail: text(place.formatted) } : null;
  } catch {
    return null;
  }
}
