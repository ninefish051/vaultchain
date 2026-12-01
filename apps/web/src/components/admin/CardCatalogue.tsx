"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { canonicalCardString, GRADERS } from "@vaultchain/shared";
import { api, ApiError, type AdminCardInput, type CardSummary } from "@/lib/api";
import { gradeLabel, usd } from "@/lib/format";
import { Badge } from "@/components/ui";
import { CardImage } from "@/components/CardTile";
import { DataTable } from "@/components/DataTable";
import { Modal } from "@/components/Modal";
import { useAdmin } from "./AdminContext";

type Form = {
  name: string;
  setName: string;
  set: string;
  number: string;
  language: string;
  variant: string;
  grader: string;
  grade: string;
  year: string;
  imageUrl: string;
  searchQuery: string;
  priceChartingUrl: string;
  referencePriceUsd: string;
};

const EMPTY: Form = { name: "", setName: "", set: "", number: "", language: "EN", variant: "", grader: "PSA", grade: "10", year: "", imageUrl: "", searchQuery: "", priceChartingUrl: "", referencePriceUsd: "" };
const VARIANTS = ["", "holo", "1st", "shadowless", "reverse", "alt-art", "sir", "promo"];

/** pokemontcg.io image for a set id and collector number, e.g. base1 + 4/102. */
const tcgImage = (set: string, number: string) =>
  set.trim() && number.trim() ? `https://images.pokemontcg.io/${set.trim()}/${number.trim().split("/")[0]}_hires.png` : "";

const errText = (e: unknown) =>
  e instanceof ApiError && e.status === 403
    ? "This wallet is not a vault operator or operations admin."
    : e instanceof Error
      ? e.message.split("\n")[0]!
      : String(e);

/**
 * Card types the marketplace can list. Adding one makes it listable straight away; an opening
 * price (vault appraisal) gives it a fair value until market sources pick it up, and the oracle
 * publisher puts that on-chain within a few minutes so orders can be opened.
 */
export function CardCatalogue() {
  const { address, sign } = useAdmin();
  const qc = useQueryClient();
  const cards = useQuery({ queryKey: ["cards", "all"], queryFn: () => api.cards() });
  const [editing, setEditing] = useState<CardSummary | "new">();
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [done, setDone] = useState<string>();

  const isNew = editing === "new";
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function openNew() {
    setForm(EMPTY);
    setErr(undefined);
    setEditing("new");
  }
  function openEdit(c: CardSummary) {
    setForm({
      ...EMPTY,
      name: c.name,
      setName: c.setName,
      set: c.canonical.split("|")[1] ?? "",
      number: c.number,
      language: c.language,
      variant: c.variant,
      grader: c.grader,
      grade: c.grade,
      year: c.year ? String(c.year) : "",
      imageUrl: c.imageUrl,
      searchQuery: c.searchQuery ?? "",
      priceChartingUrl: c.priceChartingUrl ?? "",
    });
    setErr(undefined);
    setEditing(c);
  }

  // Canonical identity preview and duplicate check for new card types.
  const canonical = useMemo(() => {
    if (!isNew) return undefined;
    try {
      return canonicalCardString({ game: "pokemon", set: form.set, number: form.number, language: form.language, variant: form.variant, grader: form.grader as (typeof GRADERS)[number], grade: form.grade });
    } catch {
      return undefined;
    }
  }, [isNew, form.set, form.number, form.language, form.variant, form.grader, form.grade]);
  const duplicate = canonical ? cards.data?.find((c) => c.canonical === canonical) : undefined;

  const price = form.referencePriceUsd.trim() ? Number(form.referencePriceUsd) : undefined;
  const invalid =
    !form.name.trim() ||
    !form.setName.trim() ||
    (isNew && (!form.set.trim() || !form.number.trim() || !canonical || !!duplicate)) ||
    (price !== undefined && !(price > 0)) ||
    (!!form.imageUrl.trim() && !form.imageUrl.trim().startsWith("https://")) ||
    (!!form.priceChartingUrl.trim() && !/^https:\/\/www\.pricecharting\.com\/game\/[^\s?#]+$/.test(form.priceChartingUrl.trim()));

  async function save() {
    if (!address || !editing) return;
    setBusy(true);
    setErr(undefined);
    const display = {
      name: form.name.trim(),
      setName: form.setName.trim(),
      imageUrl: form.imageUrl.trim(),
      year: form.year.trim() ? Number(form.year) : undefined,
      searchQuery: form.searchQuery.trim() || undefined,
      priceChartingUrl: form.priceChartingUrl.trim() || undefined,
      referencePriceUsd: price,
    };
    try {
      if (editing === "new") {
        const body: AdminCardInput = { ...display, set: form.set.trim(), number: form.number.trim(), language: form.language.trim() || "EN", variant: form.variant.trim(), grader: form.grader, grade: form.grade.trim() };
        const r = await api.adminAddCard(body, address, sign);
        setDone(`Added ${r.card.name} ${r.card.grader} ${r.card.grade}${r.price ? ` · fair value ${usd(r.price.fairValueUsd)}` : " · no price yet"}`);
      } else {
        const r = await api.adminEditCard(editing.cardKey, display, address, sign);
        setDone(`Saved ${r.card.name} ${r.card.grader} ${r.card.grade}${price ? ` · new fair value ${usd(r.price?.fairValueUsd)}` : ""}`);
      }
      setEditing(undefined);
      await qc.invalidateQueries({ queryKey: ["cards"] });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Card catalogue</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Card types sellers can list. A card type is one card at one grade (e.g. Charizard Base Set PSA 10). New types are listable at once;
          give them an opening price until market data comes in. Every change is recorded in the audit log.
        </p>
      </div>
      {done && <div className="mb-4 rounded-xl border border-up/40 bg-up/10 px-4 py-3 text-sm text-up">{done}</div>}
      <DataTable
        rows={cards.data ?? []}
        loading={cards.isLoading}
        rowKey={(c) => c.cardKey}
        search={{ placeholder: "Search name, set, number, grade…", text: (c) => [c.name, c.setName, c.number, c.canonical, gradeLabel(c)] }}
        filters={[{ key: "grader", label: "graders", value: (c) => c.grader }]}
        actions={
          <button className="btn-gold px-3 py-2 text-sm" onClick={openNew}>
            <Plus className="mr-1 h-4 w-4" /> Add card type
          </button>
        }
        notice={cards.error ? <div className="text-sm text-down">{errText(cards.error)}</div> : undefined}
        empty="No card types"
        defaultSort={{ key: "name", dir: "asc" }}
        columns={[
          {
            key: "name", title: "Card", sort: (a, b) => a.name.localeCompare(b.name),
            render: (c) => (
              <div className="flex items-center gap-3">
                <CardImage src={c.imageUrl} alt="" className="h-12 w-9 shrink-0 rounded-md [&_img]:p-0.5" />
                <div className="min-w-0">
                  <Link href={`/cards/${c.cardKey}`} className="font-medium hover:text-gold">{c.name}</Link>
                  <div className="text-xs text-neutral-500">{c.setName} · #{c.number}{c.variant ? ` · ${c.variant}` : ""}{c.year ? ` · ${c.year}` : ""}</div>
                </div>
              </div>
            ),
          },
          { key: "grade", title: "Grade", render: (c) => <Badge tone="gold">{gradeLabel(c)}</Badge>, sort: (a, b) => gradeLabel(a).localeCompare(gradeLabel(b)) },
          { key: "fair", title: "Fair value", align: "right", render: (c) => (c.price ? usd(c.price.fairValueUsd) : <span className="text-xs text-down">no price</span>), sort: (a, b) => (a.price?.fairValueUsd ?? 0) - (b.price?.fairValueUsd ?? 0) },
          { key: "onchain", title: "On-chain", render: (c) => (c.price?.onChain ? <Badge tone="up">published</Badge> : <Badge>pending</Badge>) },
          { key: "listed", title: "Listed", align: "right", render: (c) => c.listingCount, sort: (a, b) => a.listingCount - b.listingCount },
          { key: "id", title: "Identity", wrap: true, render: (c) => <span className="font-mono text-[11px] text-neutral-500">{c.canonical}</span> },
          { key: "actions", title: "Actions", align: "right", fixed: "right", render: (c) => <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => openEdit(c)}>Edit</button> },
        ]}
      />

      <Modal
        open={!!editing}
        title={isNew ? "Add card type" : "Edit card type"}
        busy={busy}
        width="max-w-2xl"
        onClose={() => setEditing(undefined)}
        footer={
          <>
            <button className="btn-ghost py-2" disabled={busy} onClick={() => setEditing(undefined)}>Cancel</button>
            <button className="btn-gold py-2" disabled={busy || invalid} onClick={save}>{busy ? "Waiting for signature…" : isNew ? "Add card type" : "Save"}</button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
          <CardImage src={form.imageUrl.trim() || tcgImage(form.set, form.number)} alt="" className="hidden aspect-[3/4] sm:block" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Card name" wide><input className="input" value={form.name} onChange={set("name")} placeholder="Charizard" /></Field>
            <Field label="Set name"><input className="input" value={form.setName} onChange={set("setName")} placeholder="Base Set" /></Field>
            <Field label="Year"><input className="input" inputMode="numeric" value={form.year} onChange={set("year")} placeholder="1999" /></Field>

            <div className="col-span-2 mt-1 text-xs text-neutral-500">
              {isNew ? "Identity: these six fields define the card type and cannot be changed later." : "Identity (fixed)"}
            </div>
            <Field label="Set id"><input className="input" value={form.set} onChange={set("set")} disabled={!isNew} placeholder="base1" /></Field>
            <Field label="Number"><input className="input" value={form.number} onChange={set("number")} disabled={!isNew} placeholder="4/102" /></Field>
            <Field label="Variant">
              <select className="input" value={form.variant} onChange={set("variant")} disabled={!isNew}>
                {[...new Set([...VARIANTS, form.variant])].map((v) => <option key={v} value={v}>{v || "none"}</option>)}
              </select>
            </Field>
            <Field label="Language"><input className="input" value={form.language} onChange={set("language")} disabled={!isNew} placeholder="EN" /></Field>
            <Field label="Grader">
              <select className="input" value={form.grader} onChange={set("grader")} disabled={!isNew}>
                {GRADERS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </Field>
            <Field label="Grade"><input className="input" inputMode="decimal" value={form.grade} onChange={set("grade")} disabled={!isNew} placeholder="10" /></Field>
            {isNew && (
              <div className="col-span-2 font-mono text-[11px] text-neutral-500">
                {canonical ?? "Grade must be 1–10"}
                {duplicate && <span className="ml-2 font-sans text-xs text-down">Already in the catalogue ({duplicate.name})</span>}
              </div>
            )}

            <Field label="Image URL (https)" wide>
              <input className="input" value={form.imageUrl} onChange={set("imageUrl")} placeholder={tcgImage(form.set, form.number) || "https://…"} />
              {!form.imageUrl && tcgImage(form.set, form.number) && (
                <button type="button" className="mt-1 text-xs text-gold hover:underline" onClick={() => setForm((f) => ({ ...f, imageUrl: tcgImage(f.set, f.number) }))}>
                  Use pokemontcg.io image
                </button>
              )}
            </Field>
            <Field label="PriceCharting page (optional)" wide>
              <input className="input" value={form.priceChartingUrl} onChange={set("priceChartingUrl")} placeholder="https://www.pricecharting.com/game/pokemon-base-set/charizard-4" />
              <p className="mt-1 text-xs text-neutral-500">Where real sold prices come from. Found automatically from the set and number; set it only if the match is wrong or missing.</p>
            </Field>
            <Field label={isNew ? "Opening price, USD (optional)" : "New appraisal, USD (optional)"} wide>
              <input className="input" inputMode="decimal" value={form.referencePriceUsd} onChange={set("referencePriceUsd")} placeholder={editing && editing !== "new" && editing.price ? String(editing.price.fairValueUsd) : "1200"} />
              <p className="mt-1 text-xs text-neutral-500">
                Recorded as a vault appraisal and blended with market data. Without any price the card can be listed but not bought until a price is
                published on-chain.
              </p>
            </Field>
          </div>
        </div>
        {err && <div className="mt-3 text-sm text-down">{err}</div>}
      </Modal>
    </>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block ${wide ? "col-span-2" : ""}`}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
