"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";

export async function signIn(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");

  if (typeof email !== "string" || !email.trim() ||
      typeof password !== "string" || !password) {
    redirect("/account?error=missing");
  }

  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect("/account?error=unavailable");

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    const reason = error.code === "invalid_credentials" || error.code === "email_not_confirmed"
      ? "credentials"
      : "unavailable";
    redirect(`/account?error=${reason}`);
  }

  redirect("/account");
}

export async function signOut() {
  const supabase = await createSupabaseClient(true);
  if (!supabase) redirect("/account?error=unavailable");

  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/account?error=sign-out");

  redirect("/account");
}
