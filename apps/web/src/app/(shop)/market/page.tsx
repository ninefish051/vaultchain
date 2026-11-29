"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Search, SlidersHorizontal } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { api } from "@/lib/api";
import { CardTypeTile, ListingTile } from "@/components/CardTile";
import { Empty, PageHeader, Spinner } from "@/components/ui";
import { Select } from "@/components/Select";

const SORTS = [
  { v: "price_desc", l: "Price: high to low" },
  { v: "price_asc", l: "Price: low to high" },
  { v: "change_desc", l: "Biggest gainers" },
  { v: "change_asc", l: "Biggest decliners" },
  { v: "name", l: "Name" },
];

function Market() {
  const params = useSearchParams();
  const [view, setView] = useState<"listings" | "cards">(params.get("view") === "cards" ? "cards" : "listings");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [grader, setGrader] = useState("");
  const [grade, setGrade] = useState("");
  const [type, setType] = useState("");
  const [swapOnly, setSwapOnly] = useState(false);
  const [sort, setSort] = useState("price_desc");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [grader, grade, type, swapOnly ? "swap" : ""].filter(Boolean).length;

  const cards = useQuery({ queryKey: ["cards", q, grader, grade, sort], queryFn: () => api.cards({ q, grader, grade, sort }) });
  const listings = useQuery({
    queryKey: ["listings", type, swapOnly],
    queryFn: () => api.listings({ type: type || undefined, acceptsSwap: swapOnly ? "true" : undefined }),
  });

  const text = q.trim().toLowerCase();
  const shownListings = (listings.data ?? [])
    .filter((l) => !text || `${l.card.name} ${l.card.setName} ${l.card.grader} ${l.card.grade}`.toLowerCase().includes(text))
    .filter((l) => (!grader || l.card.grader === grader) && (!grade || l.card.grade === grade))
    .sort((a, b) =>
      sort === "price_asc" ? a.priceUsd - b.priceUsd : sort === "name" ? a.card.name.localeCompare(b.card.name) : b.priceUsd - a.priceUsd,
    );

  return (
    <div className="container-page">
      <PageHeader title="Market" sub="Instant buys from the vault, or escrow-protected buys from sellers." />

      {/* the same filter controls render inline on desktop and in a bottom sheet on phones */}
      {(() => {
        const controls = (
          <>
            <Select className="lg:w-36" aria-label="Grader" value={grader} onChange={setGrader} options={[{ value: "", label: "All graders" }, ...["PSA", "BGS", "CGC"].map((g) => ({ value: g, label: g }))]} />
            <Select className="lg:w-32" aria-label="Grade" value={grade} onChange={setGrade} options={[{ value: "", label: "Any grade" }, ...["10", "9.5", "9", "8"].map((g) => ({ value: g, label: `Grade ${g}` }))]} />
            {view === "listings" && (
              <>
                <Select className="lg:w-40" aria-label="Listing type" value={type} onChange={setType} options={[{ value: "", label: "Vault + escrow" }, { value: "vault", label: "Vault only" }, { value: "escrow", label: "Escrow only" }]} />
                <button
                  type="button"
                  aria-pressed={swapOnly}
                  onClick={() => setSwapOnly(!swapOnly)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
                    swapOnly ? "border-gold bg-gold/10 text-gold" : "border-ink-500 bg-ink-900 text-neutral-300 hover:bg-ink-800"
                  }`}
                >
                  <ArrowLeftRight className="h-4 w-4" /> Swappable
                </button>
              </>
            )}
            <Select className="lg:w-48" aria-label="Sort" value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s.v, label: s.l }))} />
          </>
        );
        return (
          <>
            <div className="mt-6 flex gap-2 lg:panel lg:items-center lg:gap-3 lg:p-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-neutral-500" />
                <input className="input pl-9" placeholder="Search Charizard, Base Set, PSA 10…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <button className="btn-ghost shrink-0 lg:hidden" onClick={() => setFiltersOpen(true)} aria-label="Filters">
                <SlidersHorizontal className="h-4 w-4" />
                {activeFilters > 0 && <span className="rounded-full bg-gold px-1.5 text-[10px] text-ink-900">{activeFilters}</span>}
              </button>
              <div className="hidden gap-3 lg:flex lg:items-center">{controls}</div>
            </div>
            <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filter & sort">
              <div className="grid gap-3">{controls}</div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  className="btn-ghost"
                  onClick={() => {
                    setGrader("");
                    setGrade("");
                    setType("");
                    setSwapOnly(false);
                  }}
                >
                  Reset
                </button>
                <button className="btn-gold" onClick={() => setFiltersOpen(false)}>
                  Show results
                </button>
              </div>
            </Sheet>
          </>
        );
      })()}

      <div className="mt-6 flex gap-2">
        {(["listings", "cards"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-sm ${view === v ? "bg-gold text-ink-900" : "bg-ink-700 text-neutral-300"}`}>
            {v === "listings" ? `For sale (${shownListings.length})` : `Card prices (${cards.data?.length ?? 0})`}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {view === "listings" ? (
          listings.isLoading ? (
            <Spinner />
          ) : shownListings.length === 0 ? (
            <Empty title="No listings match">Try another grade or turn off filters.</Empty>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {shownListings.map((l) => (
                <ListingTile key={l.id} l={l} />
              ))}
            </div>
          )
        ) : cards.isLoading ? (
          <Spinner />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {(cards.data ?? []).map((c) => (
              <CardTypeTile key={c.cardKey} c={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function MarketPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Market />
    </Suspense>
  );
}
