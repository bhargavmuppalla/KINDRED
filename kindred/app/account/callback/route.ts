import { destination } from "@/lib/guest";
import { createSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const category = url.searchParams.get("category");
  const intent = url.searchParams.get("intent");
  const from = url.searchParams.get("from") === "taste-matches" ? "taste-matches" : "";
  const next = destination(category, intent, from);
  const context: Record<string, string> = next === "/account" ? {} : { category: category!, intent: intent!, ...(from ? { from } : {}) };
  const go = (path: string) => new Response(null, {
    status: 303, headers: { Location: path, "Cache-Control": "private, no-store" },
  });
  const supabase = await createSupabaseClient(true);
  const code = url.searchParams.get("code");
  const hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const result = code && supabase ? await supabase.auth.exchangeCodeForSession(code)
    : hash && supabase && (type === "email" || type === "signup" || type === "recovery")
      ? await supabase.auth.verifyOtp({ token_hash: hash, type })
      : null;
  if (!result || result.error) {
    const cancelled = url.searchParams.get("error") === "access_denied";
    if (cancelled && next !== "/account") return go(destination(category, "preview", from));
    return go(`/account?${new URLSearchParams({ ...context, error: cancelled ? "cancelled" : "callback" })}`);
  }
  if (url.searchParams.get("purpose") === "recovery" || type === "recovery") {
    return go(`/account?${new URLSearchParams({ ...context, mode: "reset" })}`);
  }
  return go(next);
}
