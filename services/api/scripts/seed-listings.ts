/**
 * TESTNET ONLY — fills the market with realistic demo listings so the storefront is not empty.
 * Sellers are the e2e test wallets (Secrets Manager vaultchain/e2e); remove these listings before launch.
 *
 *   AWS_PROFILE=vaultchain pnpm --filter @vaultchain/api seed:listings            # 8 escrow + 3 vault listings
 *   ESCROW=12 VAULT=0 AWS_PROFILE=vaultchain pnpm --filter @vaultchain/api seed:listings
 *
 * Escrow listings are signed API requests (no gas). Vault listings cost a little testnet gas: the test vault
 * operator registers and mints the slab NFT to the seller, the seller lists it on VaultMarket.
 */
import { execFileSync } from "node:child_process";
import { createPublicClient, createWalletClient, http, keccak256, toBytes, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hskTestnet, requireDeployment, slabIdOf, toUsd6, vaultCardNFTAbi, vaultMarketAbi } from "@vaultchain/shared";

const API = process.env.API_URL ?? "https://api.vaultchain.asia";
const ESCROW = Number(process.env.ESCROW ?? 8);
const VAULT = Number(process.env.VAULT ?? 3);
const CHAIN_ID = 133;

const secret = JSON.parse(
  execFileSync("aws", ["secretsmanager", "get-secret-value", "--secret-id", "vaultchain/e2e", "--region", process.env.AWS_REGION ?? "ap-southeast-2",
    "--query", "SecretString", "--output", "text"], { encoding: "utf8" }),
) as Record<string, Hex>;
const seller = privateKeyToAccount(secret.SELLER_KEY!);
const buyer = privateKeyToAccount(secret.BUYER_KEY!); // second seller, so the market shows more than one shop
const vault = privateKeyToAccount(secret.VAULT_KEY!);
type Account = typeof seller;

const health = (await (await fetch(`${API}/health`)).json()) as { chain: number };
if (health.chain !== CHAIN_ID) throw new Error(`refusing to seed: API is on chain ${health.chain}, not testnet ${CHAIN_ID}`);

const transport = http(process.env.RPC_URL ?? "https://testnet.hsk.xyz", { retryCount: 5, timeout: 30_000 });
const pub = createPublicClient({ chain: hskTestnet, transport });
const d = requireDeployment(CHAIN_ID);

async function send(a: Account, address: Address, abi: Abi, functionName: string, args: unknown[]) {
  const { request } = await pub.simulateContract({ account: a, address, abi, functionName, args });
  const hash = await createWalletClient({ account: a, chain: hskTestnet, transport }).writeContract(request);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new Error(`${functionName} reverted (${hash})`);
}

async function signed(a: Account, method: "POST", path: string, body: unknown) {
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = await a.signMessage({ message: `VaultChain API\n${method} ${path}\n${ts}\n${keccak256(toBytes(raw))}` });
  const r = await fetch(`${API}${path}`, {
    method,
    body: raw,
    headers: { "content-type": "application/json", "x-vc-address": a.address, "x-vc-timestamp": ts, "x-vc-signature": signature },
  });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json() as Promise<Record<string, unknown>>;
}

type Card = { cardKey: Hex; name: string; grader: "PSA" | "BGS" | "CGC"; grade: string; imageUrl: string; price?: { fairValueUsd: number } };
const cards = ((await (await fetch(`${API}/cards`)).json()) as Card[]).filter((c) => c.price?.fairValueUsd);
const listed = new Set(((await (await fetch(`${API}/listings`)).json()) as { cardKey: Hex }[]).map((l) => l.cardKey));
const pool = cards.filter((c) => !listed.has(c.cardKey));

// deterministic but varied: prices between 6% under and 6% over fair, every other listing open to swaps
const factors = [0.95, 1.02, 0.97, 1.05, 0.99, 0.94, 1.03, 0.98, 1.06, 0.96, 1.01, 1.04];
const wants = ["Any PSA 10 of similar value", "Charizard or Blastoise, grade 9+", "Alt-art PSA 10", "Open to offers + top-up"];
const certBase = 70_100_000 + (Date.now() % 100_000) * 10;
let n = 0;

console.log(`Seeding ${ESCROW} escrow + ${VAULT} vault listings on ${API} (${pool.length} unlisted card types)`);

for (const c of pool.slice(0, ESCROW)) {
  const price = Math.round(c.price!.fairValueUsd * factors[n % factors.length]!);
  const who = n % 3 === 2 ? buyer : seller;
  const swap = n % 2 === 0;
  const l = await signed(who, "POST", "/listings", {
    type: "escrow",
    grader: c.grader,
    certNumber: String(certBase + n),
    cardKey: c.cardKey,
    priceUsd: price,
    acceptsSwap: swap,
    swapWants: swap ? wants[n % wants.length] : undefined,
    floorUsd: Math.round(price * 0.95),
  });
  console.log(`  ✓ escrow ${c.name} ${c.grader} ${c.grade} · $${price} · ${l.id}`);
  n++;
}

const vaultCards = pool.slice(ESCROW, ESCROW + VAULT);
if (vaultCards.length) {
  const approved = await pub.readContract({ address: d.nft, abi: vaultCardNFTAbi, functionName: "isApprovedForAll", args: [seller.address, d.market] });
  if (!approved) await send(seller, d.nft, vaultCardNFTAbi as Abi, "setApprovalForAll", [d.market, true]);
}
for (const c of vaultCards) {
  const cert = String(certBase + n);
  const price = Math.round(c.price!.fairValueUsd * factors[n % factors.length]!);
  const reg = (await signed(vault, "POST", "/vault/slabs", { grader: c.grader, certNumber: cert, cardKey: c.cardKey, location: "Vault A" })) as { slabId: Hex; metadataHash: Hex };
  await send(vault, d.nft, vaultCardNFTAbi as Abi, "mint", [seller.address, reg.slabId, c.cardKey, reg.metadataHash]);
  await send(seller, d.market, vaultMarketAbi as Abi, "list", [BigInt(slabIdOf(c.grader, cert)), toUsd6(price)]);
  const l = await signed(seller, "POST", "/listings", {
    type: "vault", grader: c.grader, certNumber: cert, cardKey: c.cardKey, priceUsd: price, acceptsSwap: n % 2 === 0, swapWants: n % 2 === 0 ? wants[n % wants.length] : undefined,
  });
  console.log(`  ✓ vault  ${c.name} ${c.grader} ${c.grade} · $${price} · ${l.id}`);
  n++;
}

console.log(`\nDone: ${n} listings.`);
