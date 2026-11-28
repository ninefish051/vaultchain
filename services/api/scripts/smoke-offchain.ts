/**
 * Regression check of everything that needs no gas: public pages, read APIs, CORS, signed off-chain
 * actions (listing, offer, counter, cancel), auth refusals, the agent, and that the oracle and workers
 * are alive. Safe to run against production on testnet: it creates one listing and cancels it.
 *
 *   AWS_PROFILE=vaultchain pnpm --filter @vaultchain/api smoke
 *
 * Uses the buyer and seller wallets from Secrets Manager vaultchain/e2e only to sign API requests.
 */
import { execFileSync } from "node:child_process";
import { createPublicClient, http, keccak256, toBytes, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { cardPriceOracleAbi, DEMO_CARDS, hskTestnet, requireDeployment } from "@vaultchain/shared";

const API = process.env.API_URL ?? "https://api.vaultchain.asia";
const AGENT = process.env.AGENT_URL ?? "https://agent.vaultchain.asia";
const WEB = process.env.WEB_URL ?? "https://vaultchain.asia";
const ORIGIN = "https://vaultchain.asia";

const secret = JSON.parse(
  execFileSync("aws", ["secretsmanager", "get-secret-value", "--secret-id", "vaultchain/e2e", "--region", process.env.AWS_REGION ?? "ap-southeast-2",
    "--query", "SecretString", "--output", "text"], { encoding: "utf8" }),
) as Record<string, Hex>;
const buyer = privateKeyToAccount(secret.BUYER_KEY!);
const seller = privateKeyToAccount(secret.SELLER_KEY!);
type Account = typeof buyer;

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<string | void>) {
  try {
    const note = await fn();
    passed++;
    console.log(`  ✓ ${name}${note ? ` — ${note}` : ""}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name} — ${(e as Error).message}`);
  }
}
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
/** Throws with the response body only when the request failed (reading it consumes the body). */
async function expectOk(r: Response) {
  if (!r.ok) throw new Error(`status ${r.status} ${await r.text()}`);
}
const json = async <T>(r: Response) => (await r.json()) as T;

async function signed(a: Account, method: "POST" | "GET" | "DELETE", path: string, body?: unknown) {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const msg = `VaultChain API\n${method} ${path}\n${ts}\n${raw ? keccak256(toBytes(raw)) : "0x0"}`;
  const signature = await a.signMessage({ message: msg });
  return fetch(`${API}${path}`, {
    method,
    body: raw,
    headers: { ...(raw ? { "content-type": "application/json" } : {}), "x-vc-address": a.address, "x-vc-timestamp": ts, "x-vc-signature": signature },
  });
}

console.log(`Off-chain regression · API ${API} · web ${WEB}`);

// ---------------------------------------------------------------- health and reads
await check("api /health", async () => {
  const h = await json<{ ok: boolean; mode: string; chain: number }>(await fetch(`${API}/health`));
  assert(h.ok && h.mode === "postgres" && h.chain === 133, JSON.stringify(h));
  return `${h.mode}, chain ${h.chain}`;
});
await check("agent /health", async () => {
  const h = await json<{ ok: boolean; model: string }>(await fetch(`${AGENT}/health`));
  assert(h.ok, JSON.stringify(h));
  return h.model;
});
await check("GET /config", async () => {
  const c = await json<{ chainId: number }>(await fetch(`${API}/config`));
  assert(c.chainId === 133, JSON.stringify(c));
});
let cardKey: Hex = "0x";
let fair = 0;
await check("GET /cards (catalogue with prices)", async () => {
  const cards = await json<{ cardKey: Hex; name: string; price?: { fairValueUsd: number } }[]>(await fetch(`${API}/cards?sort=price_desc`));
  assert(cards.length >= 20, `only ${cards.length} cards`);
  assert(cards.every((c) => (c.price?.fairValueUsd ?? 0) > 0), "a card has no price");
  const b = cards.find((c) => c.name === "Blastoise")!;
  cardKey = b.cardKey;
  fair = b.price!.fairValueUsd;
  return `${cards.length} cards`;
});
await check("GET /cards/:cardKey (detail + history)", async () => {
  const r = await fetch(`${API}/cards/${cardKey}`);
  assert(r.ok, `status ${r.status}`);
});
await check("GET /listings, /swap-offers, /orders, /swaps, /assets", async () => {
  for (const p of ["/listings", "/swap-offers", `/orders?address=${buyer.address}`, `/swaps?address=${buyer.address}`, `/assets?owner=${buyer.address}`]) {
    const r = await fetch(`${API}${p}`);
    assert(r.ok, `${p} → ${r.status}`);
  }
});
await check("POST /quote/order (deposit quote)", async () => {
  const q = await json<{ depositBps: number; depositUsd: number }>(
    await fetch(`${API}/quote/order`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardKey, priceUsd: Math.round(fair) }) }),
  );
  assert(q.depositBps >= 1000 && q.depositBps <= 3000 && q.depositUsd > 0, JSON.stringify(q));
  return `deposit ${q.depositBps / 100}% = $${q.depositUsd}`;
});

// ---------------------------------------------------------------- CORS
await check("CORS allows the site, refuses other origins", async () => {
  const ok = await fetch(`${API}/cards`, { headers: { origin: ORIGIN } });
  assert(ok.headers.get("access-control-allow-origin") === ORIGIN, "site origin not allowed");
  const bad = await fetch(`${API}/cards`, { headers: { origin: "https://evil.example" } });
  assert(!bad.headers.get("access-control-allow-origin"), "foreign origin allowed");
});

// ---------------------------------------------------------------- auth
await check("unsigned write is refused", async () => {
  const r = await fetch(`${API}/listings`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert(r.status === 401 || r.status === 400, `status ${r.status}`);
  return `status ${r.status}`;
});
await check("non-admin cannot read shipping addresses (vault back office)", async () => {
  const id = `0x${"ab".repeat(32)}`;
  const r = await signed(buyer, "GET", `/vault/shipments/order/${id}`);
  assert(r.status === 401 || r.status === 403, `status ${r.status}`);
  return `status ${r.status}`;
});

// ---------------------------------------------------------------- signed off-chain flow: list → offer → counter → cancel
let listingId = "";
await check("seller creates an escrow listing (signed, no gas)", async () => {
  const cert = String(90_000_000 + (Date.now() % 1_000_000));
  const r = await signed(seller, "POST", "/listings", {
    type: "escrow", grader: "PSA", certNumber: cert, cardKey, priceUsd: Math.round(fair), acceptsSwap: true, floorUsd: Math.round(fair * 0.97),
  });
  await expectOk(r);
  listingId = (await json<{ id: string }>(r)).id;
  const listed = await json<{ id: string }[]>(await fetch(`${API}/listings?cardKey=${cardKey}`));
  assert(listed.some((l) => l.id === listingId), "not visible in the market");
  return listingId;
});
let offerId = "";
await check("buyer makes an offer below the ask", async () => {
  const r = await signed(buyer, "POST", "/offers", { listingId, priceUsd: Math.round(fair * 0.9) });
  await expectOk(r);
  offerId = (await json<{ id: string }>(r)).id;
});
await check("offer at or above the ask is refused", async () => {
  const r = await signed(buyer, "POST", "/offers", { listingId, priceUsd: Math.round(fair) + 1 });
  assert(r.status === 400, `status ${r.status}`);
});
await check("buyer cannot respond to their own offer", async () => {
  const r = await signed(buyer, "POST", `/offers/${offerId}/respond`, { action: "accept", listingId });
  assert(r.status === 403, `status ${r.status}`);
});
await check("seller counters the offer", async () => {
  const r = await signed(seller, "POST", `/offers/${offerId}/respond`, { action: "counter", counterUsd: Math.round(fair * 0.95), listingId });
  await expectOk(r);
  const o = await json<{ status: string }>(r);
  assert(o.status === "countered", o.status);
});
await check("buyer cannot cancel the seller's listing", async () => {
  const r = await signed(buyer, "DELETE", `/listings/${encodeURIComponent(listingId)}`);
  assert(r.status === 403, `status ${r.status}`);
});
await check("seller cancels the listing; it leaves the market", async () => {
  const r = await signed(seller, "DELETE", `/listings/${encodeURIComponent(listingId)}`);
  assert(r.ok, `status ${r.status}`);
  const listed = await json<{ id: string }[]>(await fetch(`${API}/listings?cardKey=${cardKey}`));
  assert(!listed.some((l) => l.id === listingId), "still listed");
});

// ---------------------------------------------------------------- web pages
await check("web pages load (/, /market, /swap, /sell, /orders, /assets, card page)", async () => {
  for (const p of ["/", "/market", "/swap", "/sell", "/orders", "/assets", `/cards/${cardKey}`]) {
    const r = await fetch(`${WEB}${p}`);
    assert(r.ok, `${p} → ${r.status}`);
  }
});

// ---------------------------------------------------------------- oracle and workers
await check("oracle prices on chain are fresh (< 13 h)", async () => {
  const d = requireDeployment(133);
  const pub = createPublicClient({ chain: hskTestnet, transport: http(process.env.RPC_URL ?? "https://testnet.hsk.xyz") });
  const now = Math.floor(Date.now() / 1000);
  let stale = 0;
  for (const c of DEMO_CARDS) {
    const p = (await pub.readContract({ address: d.oracle, abi: cardPriceOracleAbi, functionName: "getPrice", args: [c.cardKey] })) as { updatedAt: bigint };
    if (now - Number(p.updatedAt) > 13 * 3600) stale++;
  }
  assert(stale === 0, `${stale} stale prices`);
  return `${DEMO_CARDS.length} cards`;
});

console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `: ${failures.join("; ")}` : ""}`);
process.exit(failures.length ? 1 : 0);
