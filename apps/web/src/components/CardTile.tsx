import Link from "next/link";
import { ArrowLeftRight, ShieldAlert, ShieldCheck, Zap } from "lucide-react";
import type { CardSummary, ListingView } from "@/lib/api";
import { cardTitle, gradeLabel, usd } from "@/lib/format";
import { Badge, Change } from "./ui";
import { FairChip } from "./shop";

export function CardImage({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-b from-ink-700 to-ink-800 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src || "/logo.svg"} alt={alt} loading="lazy" className="h-full w-full object-contain p-2 drop-shadow-[0_8px_24px_rgba(0,0,0,0.6)] sm:p-3" />
    </div>
  );
}

export function CardTypeTile({ c }: { c: CardSummary }) {
  return (
    <Link href={`/cards/${c.cardKey}`} className="panel tile-lift group flex flex-col p-2 sm:p-3">
      <CardImage src={c.imageUrl} alt={c.name} className="aspect-[3/4]" />
      <div className="mt-3 flex items-center gap-1.5">
        <Badge tone="gold">{gradeLabel(c)}</Badge>
        {c.listingCount > 0 && <Badge>{c.listingCount} listed</Badge>}
      </div>
      <div className="mt-2 line-clamp-2 text-sm font-medium leading-snug group-hover:text-gold">{cardTitle(c)}</div>
      <div className="mt-auto flex items-end justify-between pt-3">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-neutral-500">Fair value</div>
          <div className="font-semibold">{usd(c.price?.fairValueUsd)}</div>
        </div>
        <Change value={c.price?.change24hPct} className="text-sm font-medium" />
      </div>
      {c.lowestAskUsd !== undefined && <div className="mt-1 text-xs text-neutral-400">From {usd(c.lowestAskUsd)}</div>}
    </Link>
  );
}

export function ListingTile({ l }: { l: ListingView }) {
  const unverified = l.type === "escrow" && l.verified === false;
  return (
    <Link href={`/listings/${encodeURIComponent(l.id)}`} className="panel tile-lift group flex flex-col p-2 sm:p-3">
      <CardImage src={l.images[0] ?? l.card.imageUrl} alt={l.card.name} className="aspect-[3/4]" />
      {/* one line of facts: grade · how it trades · swappable */}
      <div className="mt-3 flex items-center gap-1.5 overflow-hidden whitespace-nowrap">
        <Badge tone="gold">{gradeLabel(l.card)}</Badge>
        {/* on phone-width tiles the trade type is icon-only (word in the tooltip) so the row never clips */}
        {l.type === "vault" ? (
          <span title="Instant: already in the vault" className="inline-flex">
            <Badge tone="up">
              <Zap className="h-3 w-3" /> <span className="sr-only sm:not-sr-only">Instant</span>
            </Badge>
          </span>
        ) : (
          <span title="Escrow: deposit, shipping and vault inspection" className="inline-flex">
            <Badge tone="blue">
              <ShieldCheck className="h-3 w-3" /> <span className="sr-only sm:not-sr-only">Escrow</span>
            </Badge>
          </span>
        )}
        {l.acceptsSwap && (
          <span className="ml-auto inline-flex shrink-0 items-center text-neutral-400" title="Open to card-for-card swaps">
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span className="sr-only">Swappable</span>
          </span>
        )}
      </div>
      <div className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5 group-hover:text-gold">{cardTitle(l.card)}</div>
      {/* the verification warning keeps its own line so it never hides or squeezes other facts */}
      <div className="mt-1 h-4 text-[11px] leading-4">
        {unverified && (
          <span className="inline-flex items-center gap-1 font-medium text-down" title="The certificate has not been checked against the grader yet">
            <ShieldAlert className="h-3 w-3" /> Cert not verified
          </span>
        )}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
        <div className="text-base font-semibold tabular-nums sm:text-lg">{usd(l.priceUsd)}</div>
        <FairChip price={l.priceUsd} fair={l.price?.fairValueUsd} compact />
      </div>
    </Link>
  );
}
