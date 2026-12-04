import { cookies } from "next/headers";
import { findLocations, findRestaurants, point } from "@/lib/providers/geoapify";
import { record, text } from "@/lib/providers/types";

export async function foodArea() {
  const store = await cookies();
  const area = store.get("kindred-taste-area") ?? store.get("kindred-food-area");
  try {
    return record(JSON.parse(area?.value ?? "{}"));
  } catch {
    return {};
  }
}

export async function foodResults(area: Awaited<ReturnType<typeof foodArea>>) {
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
