"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { destination } from "@/lib/guest";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

const usernameEmailDomain = "@accounts.kindred.invalid";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function originAction(form: FormData, query: Record<string, string> = {}) {
  const category = field(form, "category");
  const intent = field(form, "intent");
  const from = field(form, "from");
  return new URLSearchParams({ ...(destination(category, intent, from) === "/account" ? {} : { category, intent, ...(from === "taste-matches" ? { from } : {}) }), ...query });
}

async function callback(form: FormData, purpose: "signup" | "recovery" | "oauth") {
  const incoming = await headers();
  const host = incoming.get("host");
  const protocol = host?.startsWith("localhost:") || host?.startsWith("127.0.0.1:") ? "http:" : "https:";
  const base = host ? `${protocol}//${host}` : "https://kindred-wine-nine.vercel.app";
  const url = new URL("/account/callback", base);
  url.search = originAction(form, { purpose }).toString();
  return url.toString();
}

export async function signIn(form: FormData) {
  const identity = (field(form, "username") || field(form, "email")).trim().toLowerCase();
  const legacy = form.has("username");
  const password = field(form, "password");
  const failure = `/account?${originAction(form, legacy ? { mode: "legacy", error: "legacy" } : { error: "credentials" })}`;
  if (!identity || !password || identity.length > 254) redirect(failure);
  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect(failure);

  let email = identity;
  if (legacy) {
    const admin = createAdminClient();
    if (!admin || !/^[a-z0-9_]{3,24}$/.test(identity)) redirect(failure);
    const profile = await admin.from("member_profiles").select("user_id").eq("username", identity).maybeSingle();
    if (!profile.data) redirect(failure);
    const user = await admin.auth.admin.getUserById(profile.data.user_id);
    if (!user.data.user?.email) redirect(failure);
    email = user.data.user.email;
  } else if (!email.includes("@") || email.endsWith(usernameEmailDomain)) {
    redirect(failure);
  }

  if ((await supabase.auth.signInWithPassword({ email, password })).error) redirect(failure);
  redirect(destination(field(form, "category"), field(form, "intent"), field(form, "from")));
}

export async function signUp(form: FormData) {
  const email = field(form, "email").trim().toLowerCase();
  const password = field(form, "password");
  const failure = `/account?${originAction(form, { mode: "signup", error: "signup" })}`;
  if (!email.includes("@") || email.length > 254 || email.endsWith(usernameEmailDomain) ||
      password.length < 8 || password.length > 128) redirect(failure);
  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect(failure);

  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { emailRedirectTo: await callback(form, "signup") },
  });
  if (error) redirect(failure);
  if (!data.session) redirect(`/account?${originAction(form, { notice: "verify" })}`);
  redirect(destination(field(form, "category"), field(form, "intent"), field(form, "from")));
}

export async function recoverPassword(form: FormData) {
  const email = field(form, "email").trim().toLowerCase();
  const supabase = await createSupabaseClient(true);
  if (supabase && email && email.length <= 254 && !email.endsWith(usernameEmailDomain)) {
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: await callback(form, "recovery") });
  }
  redirect(`/account?${originAction(form, { notice: "recovery" })}`);
}

export async function resetPassword(form: FormData) {
  const password = field(form, "password");
  const failure = `/account?${originAction(form, { mode: "reset", error: "reset" })}`;
  const supabase = await createSupabaseClient(true);
  if (!supabase || password.length < 8) redirect(failure);
  if ((await supabase.auth.updateUser({ password })).error) redirect(failure);
  redirect(destination(field(form, "category"), field(form, "intent"), field(form, "from")));
}

export async function signInWithGoogle(form: FormData) {
  const failure = `/account?${originAction(form, { error: "google" })}`;
  const config = getSupabaseConfig();
  const supabase = await createSupabaseClient(true);
  if (!config || !supabase) redirect(failure);
  let enabled = false;
  try {
    const response = await fetch(new URL("/auth/v1/settings", config.url), {
      headers: { apikey: config.key }, cache: "no-store", signal: AbortSignal.timeout(6000),
    });
    enabled = response.ok && (await response.json()).external?.google === true;
  } catch { /* The sign-in form and guest routes remain usable. */ }
  if (!enabled) redirect(failure);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google", options: { redirectTo: await callback(form, "oauth"), skipBrowserRedirect: true },
  });
  if (error || !data.url) redirect(failure);
  redirect(data.url);
}

export async function changeDiscovery(form: FormData) {
  const supabase = await createSupabaseClient(true);
  const claims = await supabase?.auth.getClaims();
  const userId = claims?.data?.claims.sub;
  if (!supabase || !userId) redirect("/account");
  const display_name = field(form, "display_name").trim();
  if (!display_name || display_name.length > 40) redirect("/account?error=profile");
  const { error } = await supabase.from("member_profiles").upsert({
    user_id: userId, display_name, discoverable: form.get("discoverable") === "on",
  }, { onConflict: "user_id" });
  redirect(error ? "/account?error=profile" : "/account?notice=profile");
}

export async function signOut() {
  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect("/account?error=unavailable");
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/account?error=sign-out");
  redirect("/account");
}
