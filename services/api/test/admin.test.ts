import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { signedRequestMessage } from "../src/auth";
import { buildServer } from "../src/main";

delete process.env.DATABASE_URL; // demo store
process.env.CHAIN_ID = "999999"; // no chain
const ops = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const vaultOnly = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");
process.env.OPS_ADMINS = ops.address;
process.env.VAULT_ADMINS = vaultOnly.address;
const app = await buildServer();

async function sign(who: PrivateKeyAccount, method: "GET" | "POST", url: string, body?: unknown, ts = Math.floor(Date.now() / 1000)) {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const signature = await who.signMessage({ message: signedRequestMessage(method, url, String(ts), raw) });
  return {
    method,
    url,
    payload: raw,
    headers: { "content-type": "application/json", "x-vc-address": who.address, "x-vc-timestamp": String(ts), "x-vc-signature": signature },
  } as const;
}

beforeAll(async () => app.ready());
afterAll(async () => app.close());

describe("operations back office", () => {
  it("rejects unsigned requests and vault operators", async () => {
    expect((await app.inject("/admin/overview")).statusCode).toBe(401);
    expect((await app.inject(await sign(vaultOnly, "GET", "/admin/overview"))).statusCode).toBe(403);
  });

  it("rejects signatures older than 60 seconds", async () => {
    const old = await sign(ops, "GET", "/admin/overview", undefined, Math.floor(Date.now() / 1000) - 120);
    expect((await app.inject(old)).statusCode).toBe(401);
  });

  it("accepts each signature once and logs the view", async () => {
    const req = await sign(ops, "GET", "/admin/overview");
    const r = await app.inject(req);
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.stats.activeListings).toBeGreaterThan(0);
    expect(body.audit[0].action).toBe("view_overview");
    expect(body.audit[0].admin.toLowerCase()).toBe(ops.address.toLowerCase());
    expect((await app.inject(req)).statusCode).toBe(401); // replay
  });

  it("removes an active listing only with a reason, and logs it", async () => {
    expect((await app.inject(await sign(ops, "POST", "/admin/listings/demo-0/remove", { reason: "" }))).statusCode).toBe(400);
    expect((await app.inject(await sign(ops, "POST", "/admin/listings/demo-0/remove", { reason: "Cert does not match the card" }))).statusCode).toBe(200);
    expect((await app.inject("/listings/demo-0")).json().status).toBeUndefined();
    expect((await app.inject(await sign(ops, "POST", "/admin/listings/demo-0/remove", { reason: "again please" }))).statusCode).toBe(409);
    const o = (await app.inject(await sign(ops, "GET", "/admin/overview", undefined, Math.floor(Date.now() / 1000) - 5))).json(); // new timestamp = new signature
    expect(o.listings.find((l: { id: string }) => l.id === "demo-0").status).toBe("cancelled");
    expect(o.audit.some((a: { action: string; target?: string }) => a.action === "remove_listing" && a.target === "demo-0")).toBe(true);
  });

  it("is closed when OPS_ADMINS is empty", async () => {
    const saved = process.env.OPS_ADMINS;
    process.env.OPS_ADMINS = "";
    expect((await app.inject(await sign(ops, "GET", "/admin/overview"))).statusCode).toBe(403);
    process.env.OPS_ADMINS = saved;
  });
});

describe("card catalogue", () => {
  const newCard = {
    set: "sv8pt5",
    setName: "Prismatic Evolutions",
    number: "161/131",
    variant: "sir",
    grader: "PSA",
    grade: "10.0",
    name: "Umbreon ex (SIR)",
    imageUrl: "https://images.pokemontcg.io/sv8pt5/161_hires.png",
    year: 2025,
    referencePriceUsd: 1250,
  };
  const stranger = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba");

  it("lets vault operators add a card type with an opening price", async () => {
    expect((await app.inject(await sign(stranger, "POST", "/admin/cards", newCard))).statusCode).toBe(403);
    const r = await app.inject(await sign(vaultOnly, "POST", "/admin/cards", newCard));
    expect(r.statusCode).toBe(200);
    const { card, price } = r.json();
    expect(card.canonical).toBe("pokemon|sv8pt5|161/131|EN|sir|PSA|10");
    expect(price.fairValueUsd).toBe(1250);
    const listed = (await app.inject("/cards?q=Umbreon ex")).json();
    expect(listed.some((c: { cardKey: string }) => c.cardKey === card.cardKey)).toBe(true);
    // same identity again is refused
    expect((await app.inject(await sign(vaultOnly, "POST", "/admin/cards", newCard, Math.floor(Date.now() / 1000) - 3))).statusCode).toBe(409);
  });

  it("validates grades and edits display fields only", async () => {
    expect((await app.inject(await sign(ops, "POST", "/admin/cards", { ...newCard, grade: "11" }))).statusCode).toBe(400);
    const key = (await app.inject("/cards?q=Umbreon ex")).json()[0].cardKey;
    const r = await app.inject(await sign(ops, "POST", `/admin/cards/${key}`, { name: "Umbreon ex SIR", setName: "Prismatic Evolutions", imageUrl: "" }, Math.floor(Date.now() / 1000) - 7));
    expect(r.statusCode).toBe(200);
    expect(r.json().card.name).toBe("Umbreon ex SIR");
    expect(r.json().card.grade).toBe("10");
  });
});
