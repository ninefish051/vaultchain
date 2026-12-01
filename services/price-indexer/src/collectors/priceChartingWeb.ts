import type { NewSample } from "@vaultchain/db";
import { config } from "../config";
import { titleMatches } from "../match";
import type { Collector, TrackedCard } from "./types";

/**
 * PriceCharting product pages (public, allowed by its robots.txt, plain HTTP, no browser).
 * Each page lists recent completed sales of the card by grade (mostly eBay, also Goldin
 * auctions) with date, title and price, plus a current value per grade/grader.
 *
 *  - every completed sale whose title is this card at this grader and grade → "sold" sample
 *  - the page's own "<grader> <grade>" value (e.g. "PSA 10") → "reference" sample
 *
 * Polite by design: an honest user agent, one page per card at most every
 * PRICECHARTING_WEB_HOURS (default 12), and PRICECHARTING_WEB_DELAY_MS between requests.
 */
const BASE = "https://www.pricecharting.com";
const lastFetch = new Map<string, number>();
/** After a 403 the site is refusing this network: stop asking until this time. */
let blockedUntil = 0;

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#43;/g, "+")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const money = (s: string) => {
  const m = s.match(/\$([\d,]+(?:\.\d+)?)/);
  return m ? Number(m[1]!.replace(/,/g, "")) : undefined;
};
const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<{ url: string; html: string }> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": config.priceChartingWeb.userAgent, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(30_000) });
    if (r.status === 403 || r.status === 429) {
      blockedUntil = Date.now() + config.priceChartingWeb.hours * 3_600_000;
      throw new Error(`PriceCharting ${r.status}: refusing requests from this network; pausing for ${config.priceChartingWeb.hours} h`);
    }
    if (!r.ok) throw new Error(`PriceCharting ${r.status} ${url}`);
    return { url: r.url, html: await r.text() };
  } finally {
    await sleep(config.priceChartingWeb.delayMs); // also after failures
  }
}

const baseName = (card: TrackedCard) => card.name.replace(/\(.*?\)/g, "").trim();
const num = (card: TrackedCard) => card.number.split("/")[0]!.replace(/^0+/, "");
/** Variants PriceCharting lists as separate products, in [brackets]. */
const bracketFor = (variant: string) => ({ "1st": "1st edition", shadowless: "shadowless", reverse: "reverse holo" })[variant.toLowerCase()];

/** Is this search result the card type's product? Console must be "Pokemon <set name>", title "<name> … #<number>". */
export function productMatches(card: TrackedCard, title: string, consoleName: string): boolean {
  if (slug(consoleName) !== slug(`pokemon ${card.setName}`)) return false;
  const t = title.toLowerCase();
  if (!new RegExp(`#0*${num(card)}(?![0-9])`).test(t)) return false;
  if (!t.includes(baseName(card).split(" ")[0]!.toLowerCase())) return false;
  const bracket = t.match(/\[([^\]]+)\]/)?.[1];
  const want = bracketFor(card.variant);
  return want ? bracket === want : !bracket;
}

/** Search results page → product URLs that match the card type. */
export function parseSearch(card: TrackedCard, html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<tr id="product-\d+"[\s\S]*?<\/tr>/g)) {
    const row = m[0];
    const a = row.match(/<td class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const c = row.match(/<td class="console[^"]*">\s*<a[^>]*>([\s\S]*?)<\/a>/);
    const href = a ? decode(a[1]!) : "";
    if (a && c && productMatches(card, decode(a[2]!), decode(c[1]!))) out.push(href.startsWith("http") ? href : BASE + href);
  }
  return out;
}

async function resolveProduct(card: TrackedCard): Promise<string | undefined> {
  const q = encodeURIComponent(`${baseName(card)} ${card.setName} ${num(card)}`);
  const { url, html } = await get(`${BASE}/search-products?q=${q}&type=prices`);
  if (url.includes("/game/")) {
    // a single hit redirects straight to the product; check it is the right one
    const title = decode(html.match(/<h1[^>]*id="product_name"[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "");
    const consoleName = decode(html.match(/<h1[^>]*id="product_name"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "");
    const clean = url.split("?")[0]!;
    if (productMatches(card, title.replace(consoleName, "").trim(), consoleName)) return clean;
    // fall back to the URL shape /game/pokemon-<set>/<name>-<number>
    return clean.includes(`/game/${slug(`pokemon ${card.setName}`)}/`) && new RegExp(`-${num(card)}$`).test(clean) ? clean : undefined;
  }
  const hits = parseSearch(card, html);
  return hits.length === 1 ? hits[0] : undefined;
}

/** Product page → sold samples (title-filtered) and the page's own value for this grader + grade. */
export function parseProduct(card: TrackedCard, html: string, pageUrl: string, now = new Date()): NewSample[] {
  const out: NewSample[] = [];
  const oldest = now.getTime() - 365 * 86_400_000;
  const seen = new Set<string>();
  for (const m of html.matchAll(/<tr id="([a-z]+)-([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const [, site, id, row] = m as unknown as [string, string, string, string];
    const date = row.match(/<td class="date">\s*(\d{4}-\d{2}-\d{2})\s*<\/td>/)?.[1];
    const titleCell = row.match(/<td class="title">([\s\S]*?)<\/td>/)?.[1];
    const priceCell = row.match(/<td class="numeric">\s*<span class="js-price"[^>]*>([^<]+)<\/span>/)?.[1];
    if (!date || !titleCell || !priceCell) continue;
    const title = decode(titleCell).replace(/\s*\[[^\]]+\]\s*$/, "");
    const price = money(priceCell);
    const key = `${site}-${id}`;
    const at = new Date(`${date}T12:00:00Z`);
    if (!price || seen.has(key) || at.getTime() < oldest || !titleMatches(card, title)) continue;
    seen.add(key);
    out.push({
      source: `pricecharting:${site}`,
      kind: "sold",
      externalId: key,
      priceUsd: price,
      originalPrice: price,
      currency: "USD",
      title,
      url: row.match(/href="(https:\/\/www\.ebay\.com\/itm\/\d+)/)?.[1] ?? pageUrl,
      observedAt: at,
    });
  }
  // "PSA 10 $32,600.00" in the full price table
  const label = `${card.grader} ${card.grade}`;
  let value: number | undefined;
  for (const m of html.matchAll(/<td>([^<]+)<\/td>\s*<td class="price js-price">\s*([^<]+)<\/td>/g)) {
    if (decode(m[1]!) === label) {
      value = money(m[2]!);
      break;
    }
  }
  if (!value) return out;
  const day = now.toISOString().slice(0, 10);
  // A lone mislabelled sale (e.g. a 1st Edition sold under the unlimited product) cannot be caught by
  // outlier filtering when it is the only recent sale; PriceCharting's own value is the sanity bound.
  const sane = out.filter((x) => x.priceUsd <= value! * 3 && x.priceUsd >= value! / 3);
  sane.push({ source: "pricecharting:value", kind: "reference", externalId: `${pageUrl}:${label}:${day}`, priceUsd: value, originalPrice: value, currency: "USD", title: `PriceCharting ${label} value`, url: pageUrl, observedAt: now });
  return sane;
}

export const priceChartingWeb: Collector & { onResolved?: (cardKey: string, url: string) => Promise<void> } = {
  name: "pricecharting-web",
  enabled: () => config.priceChartingWeb.enabled,
  async collect(card) {
    if (Date.now() < blockedUntil) return [];
    const last = lastFetch.get(card.cardKey) ?? 0;
    if (Date.now() - last < config.priceChartingWeb.hours * 3_600_000) return [];
    lastFetch.set(card.cardKey, Date.now());
    let url = card.priceChartingUrl;
    if (!url) {
      url = await resolveProduct(card);
      if (!url) throw new Error(`no unique PriceCharting product for "${baseName(card)} ${card.setName} #${num(card)}"; set its URL in the card catalogue`);
      await priceChartingWeb.onResolved?.(card.cardKey, url);
    }
    const { html } = await get(url);
    return parseProduct(card, html, url);
  },
};
