"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { point } from "@/lib/providers/geoapify";

export async function findFood(form: FormData) {
  const query = form.get("location");
  const lat = form.get("lat");
  const lon = form.get("lon");
  const coords = typeof lat === "string" && lat.trim() && typeof lon === "string" && lon.trim()
    ? point(Number(lon), Number(lat))
    : null;
  const mode = form.get("mode");
  const search = typeof query === "string" ? query.trim() : "";
  const label = form.get("label");
  let area;

  if ((mode === "device" || mode === "choice") && coords) {
    const precision = mode === "device" ? 100 : 1000000;
    area = {
      lat: Math.round(coords.lat * precision) / precision,
      lon: Math.round(coords.lon * precision) / precision,
      label: mode === "choice" && typeof label === "string" ? label.slice(0, 200) : "Near you",
    };
  } else if (mode === "manual" && search.length >= 2 && search.length <= 100) {
    area = { query: search };
  }
  if (!area) redirect("/food?error=location");

  const store = await cookies();
  store.set("kindred-food-area", JSON.stringify(area), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/food",
    maxAge: 60 * 30,
  });
  redirect("/food");
}
