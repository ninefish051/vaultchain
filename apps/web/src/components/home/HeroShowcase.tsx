"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Layers } from "lucide-react";
import type { CardSummary } from "@/lib/api";
import { STAGE_FADE } from "./stage";
import { gradeLabel, usd } from "@/lib/format";

// WebGL stand (three.js) in its own chunk, fetched after the page is up; the 2D stand below shows until it is ready
const HeroStage3D = dynamic(() => import("./HeroStage3D"), { ssr: false });

/**
 * Homepage display stand: up to three real cards from the catalogue on the black-and-gold backdrop.
 * The centre card is shown in full with its real name, grade and reference price (only when one exists);
 * the side cards sit smaller, rotated and further back. Gentle float and pointer tilt, both off for
 * prefers-reduced-motion. Shows skeletons while loading and a plain placeholder when an image fails,
 * so the stand keeps its size in every state.
 */
export function HeroShowcase({ cards, loading }: { cards?: CardSummary[]; loading: boolean }) {
  const picks = useMemo(() => {
    const seen = new Set<string>();
    return [...(cards ?? [])]
      .filter((c) => c.imageUrl)
      .sort((a, b) => (b.price?.fairValueUsd ?? 0) - (a.price?.fairValueUsd ?? 0))
      .filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)))
      .slice(0, 3);
  }, [cards]);

  // order on the stand: [left, centre, right]; the most valuable card takes the centre
  const [main, second, third] = picks;
  const router = useRouter();
  const showSkeleton = loading && picks.length === 0;
  const [gl, setGl] = useState<"pending" | "ready" | "failed">("pending");
  // 3D order is [centre, left, right]
  const images = useMemo(() => [main, second, third].filter(Boolean).map((c) => c!.imageUrl), [main, second, third]);

  return (
    <div className="mx-auto w-full max-w-[560px]">
    <div className="relative aspect-square w-full select-none sm:aspect-[5/4]">
      {images.length > 0 && gl !== "failed" && (
        <div className={`absolute inset-0 transition-opacity duration-700 ${gl === "ready" ? "opacity-100" : "opacity-0"}`}>
          <HeroStage3D images={images} onReady={() => setGl("ready")} onFail={() => setGl("failed")} onPick={(i) => { const c = [main, second, third].filter(Boolean)[i]; if (c) router.push(`/cards/${c.cardKey}`); }} />
        </div>
      )}

      {/* 2D stand: a still render of the same 3D stand, with the cards placed where the 3D ones will appear,
          so the switch to WebGL is a seamless cross-fade. Also what devices without WebGL keep. */}
      <div className={`absolute inset-0 transition-opacity duration-700 ${gl === "ready" ? "pointer-events-none opacity-0" : "opacity-100"}`} aria-hidden={gl === "ready"}>
        <picture>
          <source media="(min-width: 640px)" srcSet="/images/hero-stand-wide.webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/hero-stand-square.webp" alt="" aria-hidden className={`absolute inset-0 h-full w-full ${STAGE_FADE}`} />
        </picture>
        {showSkeleton && (
          <>
            <Slot pos="left" skeleton />
            <Slot pos="right" skeleton />
            <Slot pos="center" skeleton />
          </>
        )}
        {second && <Slot pos="left" card={second} />}
        {third && <Slot pos="right" card={third} />}
        {main && <Slot pos="center" card={main} />}
        {!loading && picks.length === 0 && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-sm text-neutral-400">
            <Layers className="h-6 w-6 text-gold/70" />
            Cards appear here once the catalogue loads.
          </div>
        )}
      </div>
    </div>
    {main ? <Caption card={main} /> : showSkeleton ? <div className="mx-auto mt-2 h-5 w-48 animate-pulse rounded bg-ink-700" /> : null}
    </div>
  );
}

/*
 * Card boxes measured from the 3D scene (camera projection of each card at rest), as % of the stage:
 * phones (square stage, centre card only) and sm+ (5:4 stage, three cards). Rotations match the 3D slots.
 */
const POS = {
  center: { cls: "left-1/2 top-[41.2%] w-[39.8%] sm:top-[42.1%] sm:w-[28.6%] z-10", tf: "" },
  left: { cls: "hidden sm:block left-[23.6%] top-[47.1%] w-[21.9%] z-0", tf: " perspective(900px) rotateY(20.6deg) rotate(-5.7deg)" },
  right: { cls: "hidden sm:block left-[76.4%] top-[47.1%] w-[21.9%] z-0", tf: " perspective(900px) rotateY(-20.6deg) rotate(5.7deg)" },
} as const;

function Slot({ pos, card, skeleton }: { pos: keyof typeof POS; card?: CardSummary; skeleton?: boolean }) {
  const [failed, setFailed] = useState(false);
  const isMain = pos === "center";
  return (
    <div className={`absolute ${POS[pos].cls}`} style={{ transform: `translate(-50%, -50%)${POS[pos].tf}` }}>
      {/* contact shadow on the stand */}
      <span aria-hidden className="absolute -bottom-[9%] left-[6%] right-[6%] h-[8%] rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.75),transparent_70%)]" />
      <div className={`relative aspect-[63/88] overflow-hidden rounded-[6px] ${isMain ? "shadow-[0_24px_40px_-18px_rgba(0,0,0,0.9)]" : "brightness-[0.85]"}`}>
        {skeleton ? (
          <div className="h-full w-full animate-pulse bg-gradient-to-b from-ink-700 to-ink-800" />
        ) : failed || !card ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-ink-700 to-ink-800 p-3 text-center text-xs text-neutral-400">
            <Layers className="h-5 w-5 text-gold/60" />
            {card?.name}
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.imageUrl} alt={isMain ? `${card.name}, ${gradeLabel(card)}` : ""} className="h-full w-full object-contain" onError={() => setFailed(true)} />
        )}
      </div>
    </div>
  );
}

/** One line under the stand naming the centre card, so nothing sits on top of the stand itself. */
function Caption({ card }: { card: CardSummary }) {
  return (
    <div className="mx-auto mt-2 flex max-w-full items-center justify-center gap-2.5 text-sm">
      <span className="min-w-0 truncate font-semibold text-white">{card.name}</span>
      <span className="shrink-0 rounded border border-gold/40 px-1.5 py-px text-xs font-semibold text-gold">{gradeLabel(card)}</span>
      {card.price?.fairValueUsd ? (
        <span className="shrink-0 whitespace-nowrap text-neutral-400">
          Ref. <b className="font-semibold tabular-nums text-white">{usd(card.price.fairValueUsd)}</b>
        </span>
      ) : null}
    </div>
  );
}
