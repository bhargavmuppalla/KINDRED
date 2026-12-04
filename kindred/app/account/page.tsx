import { Suspense } from "react";
import Link from "next/link";
import { Navigation } from "@/app/discover/navigation";
import { destination } from "@/lib/guest";
import { createSupabaseClient } from "@/lib/supabase/server";
import { changeDiscovery, recoverPassword, resetPassword, signIn, signInWithGoogle, signOut, signUp } from "./actions";
import { FeaturedMovie } from "./movie";
import { MyRatings } from "./ratings";

const errors: Record<string, string> = {
  credentials: "Check your username or email and password.",
  unavailable: "Sign-in is temporarily unavailable. Try again in a moment.",
  selection: "That selection expired. Refresh the page and try again.",
  update: "The movie update failed. Try again in a moment.",
  "movie-update": "The movie update failed. Try again in a moment.",
  "sign-out": "Sign-out failed. Try again in a moment.",
  signup: "Couldn’t create the account. Check your details or try another username.",
  reset: "Couldn’t reset the password. Request a new recovery link and try again.",
  callback: "The sign-in or recovery link couldn’t be completed. Start again in this browser.",
  cancelled: "Google sign-in was cancelled. You can keep browsing.",
  google: "Google sign-in is unavailable. Use your username or email, or keep browsing.",
  profile: "Couldn’t update your discovery settings. Try again.",
};
const notices: Record<string, string> = {
  created: "Account created. Sign in with your username and password.",
  recovery: "If an account uses that email, you’ll receive a recovery link.",
  profile: "Discovery settings saved.",
};
const inputClass = "field";
const buttonClass = "button button-primary";

function ContextFields({ category, intent }: { category: string; intent: string }) {
  return <>
    <input type="hidden" name="category" value={category} />
    <input type="hidden" name="intent" value={intent} />
  </>;
}

function PasswordField({ existing = false }: { existing?: boolean }) {
  return (
    <label className="block space-y-1">
      <span>Password</span>
      <input className={inputClass} type="password" name="password" minLength={existing ? undefined : 8}
        maxLength={128} autoComplete={existing ? "current-password" : "new-password"} required />
    </label>
  );
}

async function AccountForm({ searchParams }: PageProps<"/account">) {
  const query = await searchParams;
  const category = typeof query.category === "string" ? query.category : "";
  const intent = typeof query.intent === "string" ? query.intent : "";
  const back = destination(category, intent);
  const context: Record<string, string> = back === "/account" ? {} : { category, intent };
  const accountMode = (mode: string) => `/account?${new URLSearchParams({ ...context, mode })}`;
  const error = typeof query.error === "string" && Object.hasOwn(errors, query.error) ? errors[query.error] : null;
  const notice = typeof query.notice === "string" && Object.hasOwn(notices, query.notice) ? notices[query.notice] : null;
  const supabase = await createSupabaseClient();
  if (!supabase) return <p>Account access is temporarily unavailable.</p>;

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  let body;
  if (query.mode === "reset" && claims?.sub) {
    body = <form action={resetPassword} className="space-y-4">
      <h2 className="text-xl font-semibold">Set a new password</h2>
      <ContextFields category={category} intent={intent} />
      <PasswordField />
      <button className={buttonClass}>Update password</button>
    </form>;
  } else if (claims?.sub) {
    const profile = await supabase.from("member_profiles").select("username,display_name,discoverable").eq("user_id", claims.sub).maybeSingle();
    const page = typeof query.page === "string" && /^\d{1,4}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
    body = <>
      <form action={signOut} className="space-y-4">
        <p>Signed in{profile.data?.username ? ` as ${profile.data.username}` : claims.email ? ` as ${claims.email}` : ""}.</p>
        <button className={buttonClass} type="submit">Sign out</button>
      </form>
      {back !== "/account" && <Link className="underline" href={back}>Continue</Link>}
      <nav className="flex flex-wrap gap-4" aria-label="Account navigation">
        <Link className="underline" href="/account?mode=ratings">My Ratings</Link>
        <Link className="underline" href="/account">Discovery settings</Link>
      </nav>
      {query.mode === "ratings" ? <MyRatings supabase={supabase} userId={claims.sub} page={page} /> : <>
        <form action={changeDiscovery} className="space-y-3 border-t pt-4">
          <h2 className="text-xl font-semibold">Discovery settings</h2>
          <label className="block space-y-1">
            <span>Display name</span>
            <input name="display_name" className={inputClass} required maxLength={40} defaultValue={profile.data?.display_name ?? ""} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="discoverable" defaultChecked={profile.data?.discoverable ?? false} />
            <span>Show my display name to members with similar taste</span>
          </label>
          <button className={buttonClass}>Save discovery settings</button>
        </form>
        <FeaturedMovie supabase={supabase} userId={claims.sub} />
      </>}
    </>;
  } else if (query.mode === "signup" || query.mode === "recovery") {
    const signup = query.mode === "signup";
    body = <form action={signup ? signUp : recoverPassword} className="space-y-4">
      <h2 className="text-xl font-semibold">{signup ? "Create an account" : "Recover your password"}</h2>
      <ContextFields category={category} intent={intent} />
      {signup && <label className="block space-y-1">
        <span>Username</span>
        <input className={inputClass} name="username" pattern="[A-Za-z0-9_]{3,24}" autoComplete="username" required />
        <span className="text-sm">3–24 letters, numbers, or underscores.</span>
      </label>}
      {signup ? <>
        <PasswordField />
        <p className="text-sm text-muted">Save your password. Accounts created with a username alone can’t reset it by email.</p>
      </> : <label className="block space-y-1">
        <span>Email</span>
        <input className={inputClass} type="email" name="email" autoComplete="email" maxLength={254} required />
      </label>}
      <button className={buttonClass}>{signup ? "Create account" : "Send recovery email"}</button>
      <Link className="block underline" href={accountMode("signin")}>Back to sign in</Link>
    </form>;
  } else {
    body = <>
      <form action={signIn} className="space-y-4">
        <ContextFields category={category} intent={intent} />
        <label className="block space-y-1">
          <span>Username or email</span>
          <input className={inputClass} name="identity" autoComplete="username" maxLength={254} required />
        </label>
        <PasswordField existing />
        <button className={buttonClass} type="submit">Sign in</button>
      </form>
      <form action={signInWithGoogle}>
        <ContextFields category={category} intent={intent} />
        <button className="button">Continue with Google</button>
      </form>
      <div className="flex flex-wrap gap-4">
        <Link className="underline" href={accountMode("signup")}>Create an account</Link>
        <Link className="underline" href={accountMode("recovery")}>Forgot password?</Link>
      </div>
    </>;
  }

  return (
    <>
      {error && <p role="alert" className="status-panel">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {body}
      {!claims?.sub && back !== "/account" && <Link className="underline" href={destination(category, "preview")}>Keep browsing</Link>}
    </>
  );
}

export const metadata = { title: "Account" };

export default function AccountPage(props: PageProps<"/account">) {
  return (
    <>
      <Navigation account />
      <main id="main-content" className="site-shell inner-main account-main">
        <header className="page-intro">
          <h1 className="page-title">Account</h1>
          <p>Sign in to keep your ratings and manage whether other members can find you.</p>
        </header>
        <div className="surface space-y-5">
          <Suspense fallback={<p role="status">Loading account…</p>}>
            <AccountForm {...props} />
          </Suspense>
        </div>
      </main>
    </>
  );
}
