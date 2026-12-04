import type { Category, Item } from "@/lib/providers/types";

export type GuestItem = Item & { receipt: string };
export type Draft = GuestItem & { score: -1 | 1 | 2 };
export type Preview = { title: string; items: Item[]; explanation: string };
export const events = ["rating_started", "three_completed", "recommendation_viewed", "ratings_saved"] as const;
export type FunnelEvent = typeof events[number];
export type Intent = "preview" | "save" | "matches";

export function destination(category: unknown, intent: unknown, from?: unknown) {
  return (category === "movies" || category === "food" || category === "songs") &&
    (intent === "preview" || intent === "save" || intent === "matches")
    ? `/${from === "taste-matches" && category === "movies" ? from : category}?flow=${intent}` : "/account";
}

export function accountLink(category: Category, intent: Intent, from?: "taste-matches") {
  return `/account?${new URLSearchParams({ category, intent, ...(from ? { from } : {}) })}`;
}
