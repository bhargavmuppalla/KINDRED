"use server";

import { redirect } from "next/navigation";
import { readSelection } from "@/lib/item-selection";
import { providers } from "@/lib/providers/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseClient } from "@/lib/supabase/server";

export async function updateItem(form: FormData) {
  const value = form.get("selection");
  const intent = form.get("intent");
  if (typeof value !== "string" ||
      (intent !== "-1" && intent !== "1" && intent !== "2" && intent !== "save" && intent !== "unsave")) {
    redirect("/account?error=movie-update");
  }

  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect("/account?error=unavailable");
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect("/account");

  const item = readSelection(value, userId);
  if (!item) redirect("/account?error=selection");
  const failed = `${item.path}${item.path.includes("?") ? "&" : "?"}error=update`;
  const admin = createAdminClient();
  if (!admin) redirect(failed);

  const { data: catalog, error } = await admin.from("catalog_items")
    .upsert({ category: item.category, provider: providers[item.category], provider_id: item.providerId }, {
      onConflict: "category,provider,provider_id",
    }).select("id").single();
  if (error) {
    console.warn("Database request failed", { step: "catalog.upsert", code: error.code });
    redirect(failed);
  }

  const row = { user_id: userId, item_id: catalog.id };
  const result = intent === "save"
    ? await supabase.from("saved_items").upsert(row, { onConflict: "user_id,item_id", ignoreDuplicates: true })
    : intent === "unsave"
      ? await supabase.from("saved_items").delete().match(row)
      : await supabase.from("ratings").upsert({ ...row, score: Number(intent) }, { onConflict: "user_id,item_id" });

  if (result.error) {
    console.warn("Database request failed", { step: "taste.update", code: result.error.code });
    redirect(failed);
  }
  redirect(item.path);
}
