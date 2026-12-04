import { createHmac, timingSafeEqual } from "node:crypto";
import { categories, type Category, type Item } from "@/lib/providers/types";

const lifetime = 60 * 60 * 1000;

function signature(body: string) {
  const secret = process.env.SUPABASE_SECRET_KEY;
  return secret && createHmac("sha256", secret).update("kindred:item:v1:").update(body).digest();
}

export function signSelection(item: Item, userId: string, path: string) {
  const body = Buffer.from(JSON.stringify({
    category: item.category, providerId: item.provider_id, userId, path,
    taste: userId === "guest" ? item.taste?.slice(0, 150) : undefined,
    expires: Date.now() + lifetime * (userId === "guest" ? 24 * 365 : 1),
  })).toString("base64url");
  const signed = signature(body);
  return signed ? `${body}.${signed.toString("base64url")}` : null;
}

export function readSelection(value: string, userId: string) {
  if (value.length > 2048 || !/^[\w-]+\.[\w-]+$/.test(value)) return null;
  const [body, encoded] = value.split(".");
  const expected = signature(body);
  const actual = Buffer.from(encoded, "base64url");
  if (!expected || actual.length !== expected.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const selection = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      category: Category; providerId: string; userId: string; path: string; expires: number; taste?: string;
    };
    const path = new URL(selection.path, "https://kindred.invalid");
    const allowedPath = ["/account", `/${selection.category}`, "/taste-matches"].includes(path.pathname) ||
      /^\/taste-matches\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(path.pathname);
    if (selection.userId !== userId || selection.expires < Date.now() ||
        !categories.includes(selection.category) || !selection.providerId ||
        selection.providerId.length > 255 || path.origin !== "https://kindred.invalid" ||
        !allowedPath) return null;

    return { ...selection, path: path.pathname + path.search };
  } catch {
    return null;
  }
}
