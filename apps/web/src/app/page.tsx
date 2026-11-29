"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, BadgeCheck, Lock, Minus, ScanSearch, ShieldCheck, Store, TrendingDown, TrendingUp, Vault } from "lucide-react";
import { api, type CardSummary } from "@/lib/api";
import { gradeLabel, pct, usd } from "@/lib/format";
import { ListingTile } from "@/components/CardTile";
import { HeroShowcase } from "@/components/home/HeroShowcase";

const GUARANTEES = [
  { icon: Lock, title: "Both sides lock a deposit", body: "Nobody walks away when prices move" },
  { icon: ScanSearch, title: "The vault checks the slab", body: "Result signed on-chain" },
  { icon: Vault, title: "Keep it or ship it", body: "Get an NFT, or have it delivered" },
  { icon: ArrowLeftRight, title: "Swap card for card", body: "Top up the difference in USDC" },
];

/** A change counts as a move only when it does not round to 0.00%. */
const moved = (v?: number) => v !== undefined && Math.abs(v) >= 0.005;

export default function Home() {
  const cards = useQuery({ queryKey: ["cards", "home"], queryFn: () => api.cards({ sort: "change_desc" }) });
  const listings = useQuery({ queryKey: ["listings", "home"], queryFn: () => api.listings() });

  const all = cards.data ?? [];
  const gainers = all.filter((c) => (c.price?.change24hPct ?? 0) >= 0.005).sort((a, b) => b.price!.change24hPct - a.price!.change24hPct).slice(0, 5);
  const decliners = all.filter((c) => (c.price?.change24hPct ?? 0) <= -0.005).sort((a, b) => a.price!.change24hPct - b.price!.change24hPct).slice(0, 5);
  const valuable = [...all].filter((c) => c.price?.fairValueUsd).sort((a, b) => b.price!.fairValueUsd - a.price!.fairValueUsd).slice(0, 6);
  const forSale = listings.data ?? [];

  return (
    <div>
      {/* ------------------------------------------------------------------ banner */}
      <section className="relative overflow-hidden border-b border-ink-600 bg-ink-900">
        <div aria-hidden className="pointer-events-none absolute -left-40 top-0 h-[420px] w-[420px] rounded-full bg-gold/[0.06] blur-3xl" />
        <div className="container-page relative grid items-center gap-6 py-10 sm:py-14 lg:grid-cols-[55fr_45fr] lg:gap-4 lg:py-16">
          <div className="max-w-xl">
            <span className="chip border-gold/40 bg-gold/10 text-gold">On-chain escrow · HashKey Chain</span>
            <h1 className="mt-5 text-[2rem] font-bold leading-[1.1] tracking-tight [text-wrap:balance] sm:text-5xl lg:text-[3.4rem]">
              Graded cards, traded <span className="text-gold">without refund&nbsp;games.</span>
            </h1>
            <p className="mt-5 max-w-md text-base text-neutral-300">PSA, BGS and CGC slabs with escrow, vault inspection and on-chain fair prices.</p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-neutral-300">
              <li className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-gold" /> Escrow protected</li>
              <li className="inline-flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-gold" /> Graded slabs only</li>
              <li className="inline-flex items-center gap-1.5"><TrendingUp className="h-4 w-4 text-gold" /> Live fair value</li>
            </ul>
            <div className="mt-8 grid grid-cols-1 gap-3 sm:flex">
              <Link href="/market" className="btn-gold px-5 py-3">
                <Store className="h-4 w-4" /> Shop the market
              </Link>
              <Link href="/swap" className="btn-ghost px-5 py-3">
                <ArrowLeftRight className="h-4 w-4" /> Swap a card
              </Link>
            </div>
          </div>
          <div className="min-w-0 pb-6 lg:pb-0">
            <HeroShowcase cards={cards.data} loading={cards.isLoading} />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ guarantees strip */}
      <section className="border-b border-ink-600 bg-ink-800/60">
        <ul className="container-page grid grid-cols-2 gap-x-4 gap-y-4 py-5 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-ink-600">
          {GUARANTEES.map((g) => (
            <li key={g.title} className="flex min-w-0 items-start gap-3 lg:px-6 lg:first:pl-0 lg:last:pr-0">
              <g.icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-snug">{g.title}</div>
                <div className="mt-0.5 text-xs leading-snug text-neutral-400">{g.body}</div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="container-page">
        {/* ------------------------------------------------------------------ just listed */}
        <HomeSection
          title="Just listed"
          sub={listings.isSuccess ? `${forSale.length} ${forSale.length === 1 ? "card" : "cards"} for sale` : undefined}
          action={<SeeAll href="/market?view=listings">All listings</SeeAll>}
        >
          {listings.isLoading ? (
            <TileSkeletons />
          ) : listings.isError ? (
            <Notice>Listings could not be loaded. Try again in a moment.</Notice>
          ) : forSale.length === 0 ? (
            <Notice>
              Nothing for sale right now. <Link href="/sell" className="text-gold underline">List a card</Link>
            </Notice>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
              {forSale.slice(0, 10).map((l) => (
                <ListingTile key={l.id} l={l} />
              ))}
            </div>
          )}
        </HomeSection>

        {/* ------------------------------------------------------------------ movers */}
        <HomeSection title="Movers today" sub="24-hour change in fair value" action={<SeeAll href="/market">All cards</SeeAll>}>
          {cards.isLoading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-ink-800/60" />
          ) : cards.isError ? (
            <Notice>Prices could not be loaded. Try again in a moment.</Notice>
          ) : gainers.length === 0 && decliners.length === 0 ? (
            <Notice icon={<Minus className="h-4 w-4 text-neutral-500" />}>
              No fair value moved in the last 24 hours. Prices are refreshed as new sales come in; see <a href="#most-valuable" className="text-gold underline">the most valuable cards</a> below.
            </Notice>
          ) : (
            <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
              <MoverList title="Top gainers" icon={<TrendingUp className="h-4 w-4 text-up" />} rows={gainers} empty="No card gained value in the last 24 hours." />
              <MoverList title="Top decliners" icon={<TrendingDown className="h-4 w-4 text-down" />} rows={decliners} empty="No card lost value in the last 24 hours." />
            </div>
          )}
        </HomeSection>

        {/* ------------------------------------------------------------------ most valuable */}
        <HomeSection id="most-valuable" title="Most valuable" sub="Ranked by fair value" action={<SeeAll href="/market">All cards</SeeAll>}>
          {cards.isLoading ? (
            <div className="h-56 animate-pulse rounded-2xl bg-ink-800/60" />
          ) : valuable.length === 0 ? (
            <Notice>No prices yet.</Notice>
          ) : (
            <ol className="grid gap-x-10 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-3">
              {valuable.map((c, i) => (
                <li key={c.cardKey} className="border-b border-ink-700/70">
                  <Link href={`/cards/${c.cardKey}`} className="group flex items-center gap-4 py-3">
                    <span className={`w-6 shrink-0 text-right text-lg font-bold tabular-nums ${i < 3 ? "text-gold" : "text-neutral-500"}`}>{i + 1}</span>
                    <Thumb src={c.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium group-hover:text-gold">{c.name}</div>
                      <div className="truncate text-xs text-neutral-500">
                        {c.setName} · {gradeLabel(c)}
                        {c.listingCount > 0 && <span className="text-neutral-400"> · {c.listingCount} for sale</span>}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm font-semibold tabular-nums">{usd(c.price?.fairValueUsd)}</div>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </HomeSection>
      </div>
    </div>
  );
}

function HomeSection({ id, title, sub, action, children }: { id?: string; title: string; sub?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-20 sm:mt-14">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
          {sub && <p className="mt-1 text-sm text-neutral-500">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-gold hover:text-gold-300">
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function Notice({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-dashed border-ink-600 px-5 py-6 text-sm text-neutral-400">
      {icon}
      <div>{children}</div>
    </div>
  );
}

function Thumb({ src }: { src: string }) {
  return (
    <span className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-800">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" className="h-full w-full object-contain" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
    </span>
  );
}

function MoverList({ title, icon, rows, empty }: { title: string; icon: ReactNode; rows: CardSummary[]; empty: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
        {icon} {title}
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-ink-700/70 py-4 text-sm text-neutral-500">{empty}</p>
      ) : (
        <ul>
          {rows.map((c) => {
            const ch = c.price!.change24hPct;
            return (
              <li key={c.cardKey} className="border-t border-ink-700/70">
                <Link href={`/cards/${c.cardKey}`} className="group flex items-center gap-3 py-2.5">
                  <Thumb src={c.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm group-hover:text-gold">{c.name}</div>
                    <div className="truncate text-xs text-neutral-500">
                      {c.setName} · {gradeLabel(c)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm tabular-nums">
                    <div className="font-medium">{usd(c.price?.fairValueUsd)}</div>
                    <div className={moved(ch) ? (ch > 0 ? "text-up" : "text-down") : "text-neutral-400"}>{pct(ch)}</div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TileSkeletons() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="panel p-2 sm:p-3">
          <div className="aspect-[3/4] animate-pulse rounded-xl bg-ink-700" />
          <div className="mt-3 h-4 w-2/3 animate-pulse rounded bg-ink-700" />
          <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-ink-700" />
        </div>
      ))}
    </div>
  );
}
