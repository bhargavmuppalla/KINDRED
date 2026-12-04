import { Suspense } from "react";
import Link from "next/link";
import { Navigation } from "@/app/discover/navigation";
import { destination } from "@/lib/guest";
import { createSupabaseClient } from "@/lib/supabase/server";
import { changeDiscovery, recoverPassword, resetPassword, signIn, signInWithGoogle, signOut, signUp } from "./actions";
import { FeaturedMovie } from "./movie";
import { MyRatings } from "./ratings";

const errors: Record<string, string> = {
  credentials: "Check your email and password. If you just signed up, confirm your email first.",
  legacy: "Check your username and password.",
  unavailable: "Sign-in is temporarily unavailable. Try again in a moment.",
  selection: "That selection expired. Refresh the page and try again.",
  update: "The movie update failed. Try again in a moment.",
  "movie-update": "The movie update failed. Try again in a moment.",
  "sign-out": "Sign-out failed. Try again in a moment.",
  signup: "Couldn’t create the account. Check your email and password and try again.",
  reset: "Couldn’t reset the password. Request a new recovery link and try again.",
  callback: "The sign-in or recovery link couldn’t be completed. Start again in this browser.",
  cancelled: "Google sign-in was cancelled. You can keep browsing.",
  google: "Google sign-in is unavailable. Use your email or keep browsing.",
  profile: "Couldn’t update your discovery settings. Try again.",
};
const notices: Record<string, string> = {
  verify: "Check your email for a link to confirm your account.",
  recovery: "If an account uses that email, you’ll receive a recovery link.",
  profile: "Discovery settings saved.",
};
const inputClass = "field";
const buttonClass = "button button-primary";

function ContextFields({ category, intent, from }: { category: string; intent: string; from: string }) {
  return <>
    <input type="hidden" name="category" value={category} />
    <input type="hidden" name="intent" value={intent} />
    {from && <input type="hidden" name="from" value={from} />}
  </>;
}

function EmailField() {
  return <label className="block space-y-1">
    <span>Email</span>
    <input className={inputClass} type="email" name="email" autoComplete="email" maxLength={254} required />
  </label>;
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
  const from = query.from === "taste-matches" ? query.from : "";
  const back = destination(category, intent, from);
  const context: Record<string, string> = back === "/account" ? {} : { category, intent, ...(from ? { from } : {}) };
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
      <ContextFields category={category} intent={intent} from={from} />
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
            <span>Show me in Taste Matches</span>
          </label>
          <p className="text-sm text-muted">When enabled, matched members can see your display name and the favorites that explain the match.</p>
          <button className={buttonClass}>Save discovery settings</button>
        </form>
        <FeaturedMovie supabase={supabase} userId={claims.sub} />
      </>}
    </>;
  } else if (query.mode === "signup" || query.mode === "recovery") {
    const signup = query.mode === "signup";
    body = <form action={signup ? signUp : recoverPassword} className="space-y-4">
      <h2 className="text-xl font-semibold">{signup ? "Create an account" : "Recover your password"}</h2>
      <ContextFields category={category} intent={intent} from={from} />
      <EmailField />
      {signup && <PasswordField />}
      <button className={buttonClass}>{signup ? "Create account" : "Send recovery email"}</button>
      <Link className="block underline" href={accountMode("signin")}>Back to sign in</Link>
    </form>;
  } else {
    const legacy = query.mode === "legacy";
    body = <>
      <form action={signIn} className="space-y-4">
        <ContextFields category={category} intent={intent} from={from} />
        {legacy ? <label className="block space-y-1">
          <span>Username</span>
          <input className={inputClass} name="username" autoComplete="username" pattern="[A-Za-z0-9_]{3,24}" required />
        </label> : <EmailField />}
        <PasswordField existing />
        <button className={buttonClass} type="submit">Sign in</button>
      </form>
      {!legacy && <form action={signInWithGoogle}>
        <ContextFields category={category} intent={intent} from={from} />
        <button className="button">Continue with Google</button>
      </form>}
      {legacy ? <Link className="underline" href={accountMode("signin")}>Back to email sign-in</Link> : <div className="flex flex-wrap gap-4">
        <Link className="underline" href={accountMode("signup")}>Create an account</Link>
        <Link className="underline" href={accountMode("recovery")}>Forgot password?</Link>
        <Link className="underline" href={accountMode("legacy")}>Sign in with an existing username</Link>
      </div>}
    </>;
  }

  return (
    <>
      {error && <p role="alert" className="status-panel">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {body}
      {!claims?.sub && back !== "/account" && <Link className="underline" href={destination(category, "preview", from)}>Keep browsing</Link>}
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
