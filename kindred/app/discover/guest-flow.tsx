"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { accountLink, destination, type Draft, type FunnelEvent, type GuestItem, type Preview } from "@/lib/guest";
import type { Category } from "@/lib/providers/types";
import { getDraftMatches, getGuestPreview, measureFunnel, saveGuestRatings, startSongs } from "./guest-actions";

const changed = "kindred:guest-storage";
const empty = "{}";
const prerender = "prerender";
const choices = [{ score: -1, text: "Not for me" }, { score: 1, text: "Liked it" }, { score: 2, text: "Loved it" }] as const;
const actionStyle = "button";
const primary = "button button-primary";

type Local = { mode?: "open" | "dismissed"; drafts?: Draft[]; skipped?: string[]; visit?: string };
function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener("storage", listener);
  };
}
function get(key: string) {
  try { return localStorage.getItem(key) ?? empty; } catch { return empty; }
}
function parse(value: string): Local {
  try { return JSON.parse(value) ?? {}; } catch { return {}; }
}
function store(key: string, data: Local) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}

export function GuestFlow({ category, items, signedIn, flow, memberMatches, from }: {
  category: Category; items: GuestItem[]; signedIn: boolean; flow?: string; from?: "taste-matches";
  memberMatches?: { display_name: string; shared: number; agreed: number }[];
}) {
  const key = `kindred-guest-v1:${category}`;
  const raw = useSyncExternalStore(subscribe, () => get(key), () => prerender);
  const local = parse(raw);
  const drafts = Array.isArray(local.drafts) ? local.drafts : [];
  const skipped = Array.isArray(local.skipped) ? local.skipped : [];
  const [starter, setStarter] = useState<GuestItem[]>([]);
  const [preview, setPreview] = useState<{ version: string; data: Preview | null }>();
  const [message, setMessage] = useState("");
  const [draftMatches, setDraftMatches] = useState<typeof memberMatches>();
  const [pending, transition] = useTransition();
  const [confirm, setConfirm] = useState(flow === "save");
  const [stored, setStored] = useState(false);
  const open = local.mode === "open" || (flow === "save" && !stored);
  const panel = useRef<HTMLElement>(null);
  const available = items.length ? items : starter;
  const rated = new Map(drafts.map(item => [item.provider_id, item]));
  const availableForRating = available.filter(item => !skipped.includes(item.provider_id) && !rated.has(item.provider_id)).slice(0, 5);
  const version = raw + "|" + available.map(item => item.provider_id).join(",");
  const currentPreview = preview?.version === version ? preview.data : undefined;

  function focusNext(selector: string) {
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(selector)?.focus());
  }

  function change(patch: Partial<Local>) {
    const latest = parse(get(key));
    const visit = latest.visit || crypto.randomUUID();
    if (!store(key, { ...latest, ...patch, visit })) {
      setMessage("Browser storage is unavailable. Enable it to keep your ratings.");
      return null;
    }
    return visit;
  }
  function event(name: FunnelEvent) {
    const visit = parse(get(key)).visit;
    if (visit) void measureFunnel(visit, category, name).catch(() => {});
  }
  function begin() {
    setMessage("");
    if (change({ mode: "open" })) {
      event("rating_started");
      focusNext("[data-rating-heading]");
    }
    if (category === "songs" && !available.length) {
      transition(async () => {
        const songs = await startSongs();
        setStarter(songs);
        if (!songs.length) setMessage("Song suggestions are temporarily unavailable. Try searching for a song.");
      });
    }
  }

  const loadPreview = useEffectEvent((payload: Pick<Draft, "receipt" | "score">[]) =>
    getGuestPreview(category, payload, items.length ? items : starter));
  useEffect(() => {
    if (!open || flow === "save") return;
    const state = parse(raw);
    if (!state.drafts || state.drafts.length < 3) return;
    let active = true;
    const payload = state.drafts.map(({ receipt, score }) => ({ receipt, score }));
    if (state.visit) void measureFunnel(state.visit, category, "three_completed").catch(() => {});
    loadPreview(payload).then(data => {
      if (!active) return;
      setPreview({ version, data });
      if (data?.items.length && state.visit) void measureFunnel(state.visit, category, "recommendation_viewed").catch(() => {});
    }).catch(() => { if (active) setPreview({ version, data: null }); });
    return () => { active = false; };
  }, [category, flow, open, raw, version]);

  useEffect(() => {
    if (!signedIn || flow !== "matches") return;
    const state = parse(raw);
    if (!state.drafts || state.drafts.length < 3) return;
    let active = true;
    getDraftMatches(category, state.drafts.map(({ receipt, score }) => ({ receipt, score })))
      .then(data => { if (active && data) setDraftMatches(data); })
      .catch(() => {});
    return () => { active = false; };
  }, [category, flow, raw, signedIn]);

  const people = drafts.length >= 3 ? draftMatches ?? memberMatches : memberMatches;
  function rate(item: GuestItem, score: Draft["score"]) {
    const next = [...drafts.filter(row => row.provider_id !== item.provider_id), { ...item, score }];
    if (next.length <= 30) change({ drafts: next });
    else setMessage("You have 30 draft ratings. Save or remove some before adding more.");
  }
  function save() {
    setMessage("");
    transition(async () => {
      const payload = drafts.map(({ receipt, score }) => ({ receipt, score }));
      try {
        const result = await saveGuestRatings(category, payload);
        if (!result.ok) {
          setMessage("Couldn’t save your ratings. Your drafts are still here. Try again.");
          return;
        }
        setMessage(`Saved ${result.imported} new rating${result.imported === 1 ? "" : "s"}. Existing ratings were kept.`);
        event("ratings_saved");
        const latest = parse(get(key)).drafts ?? [];
        change({ drafts: latest.filter(row => !drafts.some(item => item.receipt === row.receipt && item.score === row.score)) });
        setConfirm(false);
        setStored(true);
      } catch {
        setMessage("Couldn’t save your ratings. Your drafts are still here. Try again.");
      }
    });
  }

  if (raw === prerender) return <p role="status">Loading quick ratings…</p>;

  return (
    <section ref={panel} className="surface quick-panel space-y-4" aria-label="Quick ratings">
      {!open && (
        <div className="flex flex-wrap gap-2">
          <button data-rating-reopen className={local.mode === "dismissed" ? "min-h-11 underline" : primary} onClick={begin}>Get picks for you</button>
          {local.mode !== "dismissed" && <button className={actionStyle} onClick={() => { change({ mode: "dismissed" }); focusNext("[data-rating-reopen]"); }}>Dismiss</button>}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {open && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title" data-rating-heading tabIndex={-1}>Get picks for you</h2>
            {flow !== "save" && <button className={actionStyle} onClick={() => { change({ mode: "dismissed" }); focusNext("[data-rating-reopen]"); }}>Dismiss</button>}
          </div>
          <p aria-live="polite">{Math.min(drafts.length, 3)} of 3 ratings</p>
          <progress className="rating-progress" aria-label="Rating progress" max={3} value={Math.min(3, drafts.length)} />
          {pending && <p role="status">Working…</p>}
          {availableForRating.length === 0 && drafts.length < 3 && (
            <p>{category === "food" ? "Find restaurants by ZIP, city, or location to get started." : "Search for more items to rate."}</p>
          )}
          {flow !== "save" && <ul className="space-y-3">
            {availableForRating.map(item => (
              <li key={item.provider_id} className="quick-card space-y-2">
                <h3 className="break-words font-medium">{item.title}</h3>
                {item.detail && <p className="text-sm">{item.detail}</p>}
                <div className="flex flex-wrap gap-2" role="group" aria-label={`Rate ${item.title}`}>
                  {choices.map(choice => <button className={actionStyle} key={choice.score} onClick={() => { rate(item, choice.score); focusNext("[data-rate-choice]"); }} data-rate-choice>{choice.text}</button>)}
                  <button className={actionStyle} onClick={() => { change({ skipped: [...skipped, item.provider_id].slice(-100) }); focusNext("[data-rate-choice]"); }}>Skip</button>
                </div>
              </li>
            ))}
          </ul>}
          {flow !== "save" && <a className="inline-block underline" href={category === "food" ? "#food-location" : "#search"}>Search for replacements</a>}
          {drafts.length > 0 && <details open={flow === "save"}>
            <summary className="cursor-pointer py-2 font-medium">Review and edit your ratings</summary>
            <ul className="space-y-3">
              {drafts.map(item => (
                <li key={item.provider_id} className="space-y-2">
                  <h3 className="break-words">{item.title}</h3>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Edit ${item.title}`}>
                    {choices.map(choice => <button className={actionStyle} key={choice.score}
                      aria-pressed={item.score === choice.score} onClick={() => rate(item, choice.score)}>{choice.text}</button>)}
                    <button className={actionStyle} onClick={() => change({ drafts: drafts.filter(row => row.provider_id !== item.provider_id) })}>Remove rating</button>
                  </div>
                </li>
              ))}
            </ul>
          </details>}
          {drafts.length >= 3 && flow !== "save" && (
            <div className="space-y-2" aria-live="polite">
              {currentPreview === undefined && <p>Finding your picks…</p>}
              {currentPreview === null && <p>Recommendations are temporarily unavailable. Refresh to try again.</p>}
              {currentPreview && <>
                <h3 className="font-semibold">{currentPreview.title}</h3>
                <p>{currentPreview.explanation}</p>
                {currentPreview.items.length === 0 && <p>Search again to find more picks.</p>}
                <ul className="list-inside list-disc">
                  {currentPreview.items.map(item => <li key={item.provider_id}>{item.source ? <a className="underline" href={item.source}>{item.title}</a> : item.title}</li>)}
                </ul>
              </>}
              <div className="flex flex-wrap gap-4">
                {signedIn ? <>
                  <button className="min-h-11 underline" onClick={() => setConfirm(true)}>Save my ratings</button>
                  <Link className="min-h-11 py-2 underline" href={destination(category, "matches", from)}>See who shares my taste</Link>
                </> : <>
                  <Link className="min-h-11 py-2 underline" href={accountLink(category, "save", from)}>Save my ratings</Link>
                  <Link className="min-h-11 py-2 underline" href={accountLink(category, "matches", from)}>See who shares my taste</Link>
                </>}
              </div>
            </div>
          )}
          {signedIn && confirm && (
            <div className="space-y-2">
              <h3 className="font-semibold">Save my ratings</h3>
              <p>{drafts.length ? "Save these draft ratings to your account. Existing ratings will stay as they are." : "There are no draft ratings to save."}</p>
              {drafts.length > 0 && <button className={primary} disabled={pending} onClick={save}>Confirm save</button>}
              <Link href="/account?mode=ratings" className="block underline">My Ratings</Link>
            </div>
          )}
        </>
      )}
      {stored && <Link href="/account?mode=ratings" className="block underline">My Ratings</Link>}
      {signedIn && flow !== "matches" && (!open || drafts.length < 3) &&
        <Link className="inline-block min-h-11 py-2 underline" href={destination(category, "matches", from)}>See who shares my taste</Link>}
      {signedIn && flow === "matches" && (
        <div className="space-y-2">
          <h3 className="font-semibold">People who share your taste</h3>
          {people?.length ? <ul className="list-inside list-disc">
            {people.map((person, index) => <li key={index}>{person.display_name} agreed with {person.agreed} of {person.shared} shared ratings.</li>)}
          </ul> : <p>No discoverable members matched. Rate more items in this category to build overlap.</p>}
        </div>
      )}
    </section>
  );
}
