"use client";

import { keccak256, toBytes, type Address, type Hex } from "viem";
import {
  DEMO_CARDS,
  DEMO_LISTINGS,
  demoPriceHistory,
  demoSales,
  demoSnapshot,
  orderDepositUsd,
  depositBpsFor,
  suggestTopUp,
  swapDepositUsd,
  type CardType,
  type Listing,
  type Offer,
  type OrderDto,
  type PricePointSeries,
  type PriceSnapshot,
  type SaleRecord,
  type SwapDto,
  type SwapOfferDto,
  type VaultAsset,
} from "@vaultchain/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL ?? "http://localhost:4100";

export type CardSummary = CardType & { price?: PriceSnapshot; listingCount: number; lowestAskUsd?: number; searchQuery?: string; priceChartingUrl?: string };
/** Display fields of a card type; editable after creation. */
export type AdminCardDisplay = { name: string; setName: string; imageUrl: string; year?: number; searchQuery?: string; priceChartingUrl?: string; referencePriceUsd?: number };
/** A new card type. set/number/language/variant/grader/grade make up its cardKey and cannot change later. */
export type AdminCardInput = AdminCardDisplay & { set: string; number: string; language: string; variant: string; grader: string; grade: string };
export type ListingView = Listing & { card: CardType; price?: PriceSnapshot };
export type CardDetail = { card: CardType; price?: PriceSnapshot; history: PricePointSeries[]; sales: SaleRecord[]; listings: ListingView[] };
export interface Proposal {
  id: string;
  kind: "order" | "swap";
  proposer: Address;
  counterparty: Address;
  terms: Record<string, unknown>;
  proposerSig: Hex;
  status: "open" | "accepted" | "cancelled";
  createdAt: string;
}
export interface OrderQuote {
  fairValueUsd: number;
  volatilityBps: number;
  depositBps: number;
  depositUsd: number;
  deviationPct: number;
  warnings: string[];
}
export interface SwapQuote {
  fairValueA: number;
  fairValueB: number;
  topUpUsd: number;
  topUpFrom: 0 | 1 | 2;
  depositUsd: number;
  depositBps: number;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** True once a request failed to reach the API: the app then serves the built-in demo catalogue. */
export let usingDemoData = false;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // no-store: orders, assets and listings change with every transaction; never serve them from the HTTP cache.
  const r = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!r.ok) {
    let msg = r.statusText;
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg;
    } catch {
      /* not json */
    }
    throw new ApiError(r.status, msg);
  }
  return (await r.json()) as T;
}

/** GET with a demo fallback when the API is unreachable (network error, not HTTP errors). */
async function read<T>(path: string, demo: () => T): Promise<T> {
  try {
    return await request<T>(path);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    usingDemoData = true;
    return demo();
  }
}

// ------------------------------------------------------------------ demo fallbacks

const cardByKey = new Map(DEMO_CARDS.map((c) => [c.cardKey, c]));
const demoListings = (): ListingView[] =>
  DEMO_LISTINGS.map((l) => ({ ...l, card: cardByKey.get(l.cardKey)!, price: demoSnapshot(l.cardKey) }));
const demoCards = (): CardSummary[] =>
  DEMO_CARDS.map((c) => {
    const ls = DEMO_LISTINGS.filter((l) => l.cardKey === c.cardKey);
    return { ...c, price: demoSnapshot(c.cardKey), listingCount: ls.length, lowestAskUsd: ls.length ? Math.min(...ls.map((l) => l.priceUsd)) : undefined };
  });

// ------------------------------------------------------------------ signed writes

export type SignMessage = (args: { message: string }) => Promise<Hex>;

export function signedRequestMessage(method: string, path: string, timestamp: string, body: string | undefined) {
  const bodyHash = body ? keccak256(toBytes(body)) : "0x0";
  return `VaultChain API\n${method.toUpperCase()} ${path}\n${timestamp}\n${bodyHash}`;
}

async function signed<T>(method: "GET" | "POST" | "DELETE", path: string, body: unknown, address: Address, sign: SignMessage): Promise<T> {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = await sign({ message: signedRequestMessage(method, path, ts, raw) });
  return request<T>(path, { method, body: raw, headers: { "x-vc-address": address, "x-vc-timestamp": ts, "x-vc-signature": signature } });
}

// ------------------------------------------------------------------ endpoints

export interface ShippingAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode: string;
  country: string;
}
export type ShippingTarget = "order" | "swap" | "redeem";
export type OfferWithListing = Offer & { listing?: ListingView };

export const api = {
  config: () =>
    read<{ chainId: number | null; vaultShippingAddress: string; vaultShippingConfigured?: boolean }>("/config", () => ({ chainId: null, vaultShippingAddress: "VaultChain Vault (demo)", vaultShippingConfigured: false })),
  offersFor: (q: { buyer?: Address; seller?: Address }) =>
    read<OfferWithListing[]>(`/offers?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`, () => []),
  shippingStatus: (target: ShippingTarget, targetId: string, wallet: Address) =>
    read<{ submitted: boolean }>(`/shipping/status?target=${target}&targetId=${targetId}&wallet=${wallet}`, () => ({ submitted: false })),
  saveShipping: (body: { target: ShippingTarget; targetId: string; address: ShippingAddress }, a: Address, s: SignMessage) =>
    signed<{ ok: true }>("POST", "/shipping", body, a, s),
  vaultShipments: (target: ShippingTarget, targetId: string, a: Address, s: SignMessage) =>
    signed<{ wallet: Address; createdAt: string; address: ShippingAddress }[]>("GET", `/vault/shipments/${target}/${targetId}`, undefined, a, s),
  cards: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    return read<CardSummary[]>(`/cards?${qs}`, () => {
      const q = params.q?.toLowerCase();
      return demoCards()
        .filter((c) => !q || `${c.name} ${c.setName} ${c.grader} ${c.grade}`.toLowerCase().includes(q))
        .filter((c) => !params.grader || c.grader === params.grader)
        .sort((a, b) => (b.price?.fairValueUsd ?? 0) - (a.price?.fairValueUsd ?? 0));
    });
  },
  card: (cardKey: string) =>
    read<CardDetail>(`/cards/${cardKey}`, () => ({
      card: cardByKey.get(cardKey as Hex)!,
      price: demoSnapshot(cardKey as Hex),
      history: demoPriceHistory(cardKey as Hex),
      sales: demoSales(cardKey as Hex),
      listings: demoListings().filter((l) => l.cardKey === cardKey),
    })),
  listings: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    return read<ListingView[]>(`/listings?${qs}`, () =>
      demoListings()
        .filter((l) => !params.type || l.type === params.type)
        .filter((l) => params.acceptsSwap !== "true" || l.acceptsSwap)
        .filter((l) => !params.seller || l.seller.toLowerCase() === params.seller.toLowerCase()),
    );
  },
  listing: (id: string) =>
    read<ListingView & { offers: Offer[] }>(`/listings/${encodeURIComponent(id)}`, () => ({ ...demoListings().find((l) => l.id === id)!, offers: [] })),
  quoteOrder: async (cardKey: Hex, priceUsd: number): Promise<OrderQuote> => {
    try {
      return await request<OrderQuote>("/quote/order", { method: "POST", body: JSON.stringify({ cardKey, priceUsd }) });
    } catch (e) {
      if (e instanceof ApiError) throw e;
      const s = demoSnapshot(cardKey)!;
      return {
        fairValueUsd: s.fairValueUsd,
        volatilityBps: s.volatilityBps,
        depositBps: depositBpsFor(s.volatilityBps),
        depositUsd: orderDepositUsd(priceUsd, s.volatilityBps),
        deviationPct: Math.round(((priceUsd - s.fairValueUsd) / s.fairValueUsd) * 10_000) / 100,
        warnings: [],
      };
    }
  },
  quoteSwap: async (cardKeyA: Hex, cardKeyB: Hex): Promise<SwapQuote> => {
    try {
      return await request<SwapQuote>("/quote/swap", { method: "POST", body: JSON.stringify({ cardKeyA, cardKeyB }) });
    } catch (e) {
      if (e instanceof ApiError) throw e;
      const a = demoSnapshot(cardKeyA)!;
      const b = demoSnapshot(cardKeyB)!;
      return {
        fairValueA: a.fairValueUsd,
        fairValueB: b.fairValueUsd,
        ...suggestTopUp(a.fairValueUsd, b.fairValueUsd),
        depositUsd: swapDepositUsd(a.fairValueUsd, b.fairValueUsd, a.volatilityBps, b.volatilityBps),
        depositBps: depositBpsFor(Math.max(a.volatilityBps, b.volatilityBps)),
      };
    }
  },
  swapOffers: () => read<SwapOfferDto[]>("/swap-offers", () => []),
  proposals: (address: Address) => read<Proposal[]>(`/proposals?address=${address}`, () => []),
  orders: (address: Address) => read<OrderDto[]>(`/orders?address=${address}`, () => []),
  order: (id: string) => request<OrderDto>(`/orders/${id}`),
  swaps: (address: Address) => read<SwapDto[]>(`/swaps?address=${address}`, () => []),
  swap: (id: string) => request<SwapDto>(`/swaps/${id}`),
  assets: (owner: Address) =>
    read<VaultAsset[]>(`/assets?owner=${owner}`, () =>
      DEMO_LISTINGS.filter((l) => l.type === "vault" && l.seller.toLowerCase() === owner.toLowerCase()).map((l) => ({
        tokenId: l.tokenId!,
        slabId: l.slabId,
        cardKey: l.cardKey,
        owner,
        custody: "InVault" as const,
        certNumber: l.certNumber,
        grader: cardByKey.get(l.cardKey)!.grader,
      })),
    ),
  psa: (cert: string) => request<Record<string, string | number | undefined>>(`/psa/${cert}`),
  vaultQueue: () =>
    request<{ redemptions?: VaultAsset[]; inspectOrders: (OrderDto & { cardName?: string; cardGrade?: string; certNumber?: string; grader?: string })[]; inspectSwaps: SwapDto[]; deliveries: (OrderDto | SwapDto)[]; disputes: (OrderDto | SwapDto)[]; returns: OrderDto[] }>("/vault/queue"),
  hspStatus: (id: string) => request<{ status: string; recordTx?: string; lastError?: string }>(`/hsp/${id}`),

  // writes (wallet-signed)
  createListing: (body: unknown, a: Address, s: SignMessage) => signed<Listing>("POST", "/listings", body, a, s),
  cancelListing: (id: string, a: Address, s: SignMessage) => signed<{ ok: true }>("DELETE", `/listings/${encodeURIComponent(id)}`, undefined, a, s),
  createOffer: (body: { listingId: string; priceUsd: number; viaAgent?: boolean }, a: Address, s: SignMessage) => signed<Offer>("POST", "/offers", body, a, s),
  respondOffer: (id: string, body: { listingId: string; action: "accept" | "reject" | "counter"; counterUsd?: number }, a: Address, s: SignMessage) =>
    signed<Offer>("POST", `/offers/${id}/respond`, body, a, s),
  createProposal: (
    body: { kind: "order" | "swap"; counterparty: Address; terms: Record<string, unknown>; proposerSig: Hex; slabs?: { grader: string; certNumber: string; cardKey: Hex }[] },
    a: Address,
    s: SignMessage,
  ) =>
    signed<Proposal>("POST", "/proposals", body, a, s),
  setProposalStatus: (id: string, status: "accepted" | "cancelled", a: Address, s: SignMessage) =>
    signed<Proposal>("POST", `/proposals/${id}/status`, { status }, a, s),
  // operations back office (OPS_ADMINS only; every call is signed, each signature works once)
  adminOverview: (a: Address, s: SignMessage) => signed<AdminOverview>("GET", "/admin/overview", undefined, a, s),
  adminRemoveListing: (id: string, reason: string, a: Address, s: SignMessage) =>
    signed<{ ok: true }>("POST", `/admin/listings/${encodeURIComponent(id)}/remove`, { reason }, a, s),
  // card catalogue (OPS_ADMINS or VAULT_ADMINS)
  adminAddCard: (body: AdminCardInput, a: Address, s: SignMessage) =>
    signed<{ card: CardType; price?: PriceSnapshot }>("POST", "/admin/cards", body, a, s),
  adminEditCard: (cardKey: Hex, body: AdminCardDisplay, a: Address, s: SignMessage) =>
    signed<{ card: CardType; price?: PriceSnapshot }>("POST", `/admin/cards/${cardKey}`, body, a, s),
  registerSlab: (body: unknown, a: Address, s: SignMessage) => signed<{ slabId: Hex; tokenId: string; metadataHash: Hex }>("POST", "/vault/slabs", body, a, s),

  // HSP (agent payments)
  hspCheckout: (body: { target: "order" | "swap"; id: Hex; payer: Address }, s: SignMessage) =>
    signed<{ flowId: string; paymentRequestId: string; payTo: Address; amountUsd: string; prepared: HspPrepared }>("POST", "/hsp/checkout", body, body.payer, s),
  hspSubmit: (body: { paymentRequestId: string; signature: Hex; payment_payload: unknown; payment_mandate_contents: unknown; cart_hash: string }) =>
    request<{ ok: true }>("/hsp/submit", { method: "POST", body: JSON.stringify(body) }),
};

export type AdminListing = ListingView & { status: "active" | "reserved" | "sold" | "cancelled" };
export interface AdminOverview {
  generatedAt: string;
  stats: {
    orders: number;
    openOrders: number;
    swaps: number;
    openSwaps: number;
    completedVolumeUsd: number;
    lockedDepositsUsd: number;
    activeListings: number;
    reservedListings: number;
    openOffers: number;
    defaultRatePct: number;
    hspFailed: number;
    hspPending: number;
  };
  alerts: { overdueOrders: Hex[]; overdueSwaps: Hex[]; disputes: Hex[]; failedPayments: string[] };
  orders: OrderDto[];
  swaps: SwapDto[];
  listings: AdminListing[];
  offers: (Offer & { cardName?: string; seller?: Address })[];
  payments: {
    paymentRequestId: string;
    target: "order" | "swap";
    targetId: string;
    payer: Address;
    amountUsd: number;
    status: string;
    recordTx?: string;
    lastError?: string;
    createdAt: string;
    updatedAt: string;
  }[];
  audit: { id: string; admin: Address; action: string; target?: string; detail: Record<string, unknown>; ip?: string; createdAt: string }[];
}

export interface HspPrepared {
  eip712: { domain: Record<string, unknown>; types: Record<string, { name: string; type: string }[]>; primaryType: string; message: Record<string, unknown> };
  payment_payload: unknown;
  payment_mandate_contents: unknown;
  cart_hash: string;
  token_total_raw?: string;
}

// ------------------------------------------------------------------ agent

export interface AgentAction {
  type: "order" | "swap" | "hsp_payment";
  [k: string]: unknown;
}

export async function agentChat(body: {
  messages: { role: "user" | "assistant"; content: string }[];
  userAddress?: string;
  limits?: { maxPerOrderUsd?: number; totalBudgetUsd?: number; spentUsd?: number };
}): Promise<{ reply: string; actions: AgentAction[] }> {
  const r = await fetch(`${AGENT_URL}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as { reply?: string; actions?: AgentAction[]; error?: string };
  if (!r.ok) throw new ApiError(r.status, j.error ?? "Agent error");
  return { reply: j.reply ?? "", actions: j.actions ?? [] };
}
