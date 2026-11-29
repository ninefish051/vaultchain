"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { ago, short, usd } from "@/lib/format";
import { Badge, Empty } from "@/components/ui";
import { useAdmin, useAdminData } from "./AdminContext";

// ------------------------------------------------------------------ shared pieces

const PAGE_SIZE = 20;
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "—");
const has = (q: string, ...fields: (string | number | undefined)[]) =>
  !q || fields.some((f) => f !== undefined && String(f).toLowerCase().includes(q.toLowerCase()));
const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-xs">{children}</span>;

export const tone = (status: string): "gold" | "neutral" | "up" | "down" | "blue" => {
  if (["Completed", "BoughtOut", "recorded", "active", "accepted"].includes(status)) return "up";
  if (["Disputed", "BuyerDefault", "SellerDefault", "Defaulted", "failed", "cancelled", "rejected"].includes(status)) return "down";
  if (["Inspecting", "AwaitingDelivery", "PaymentWindow", "reserved", "finalized", "countered"].includes(status)) return "gold";
  if (["Signed", "Locked", "created", "open"].includes(status)) return "blue";
  return "neutral";
};

function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold">{title}</h1>
      {sub && <p className="mt-1 text-sm text-neutral-500">{sub}</p>}
    </div>
  );
}

/** Search box + status select, the way list pages in admin frameworks do it. */
function useFilters<T>(rows: T[], statusOf: (r: T) => string, text: (r: T) => (string | number | undefined)[]) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const statuses = useMemo(() => [...new Set(rows.map(statusOf))].sort(), [rows, statusOf]);
  const filtered = rows.filter((r) => (!status || statusOf(r) === status) && has(q, ...text(r)));
  const bar = (placeholder: string, label = "statuses") => (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <input className="input max-w-xs" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
        <option value="">All {label}</option>
        {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {(q || status) && <button className="text-sm text-neutral-400 hover:text-white" onClick={() => { setQ(""); setStatus(""); }}>Reset</button>}
      <span className="ml-auto text-xs text-neutral-500">{filtered.length} of {rows.length}</span>
    </div>
  );
  return { filtered, bar };
}

/** Table with paging. Rows are already filtered. */
function Table<T>({ head, rows, render, rowKey, empty }: { head: string[]; rows: T[]; render: (r: T) => ReactNode[]; rowKey: (r: T) => string; empty: string }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const p = Math.min(page, pages);
  if (!rows.length) return <Empty title={empty} />;
  const slice = rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink-700/50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {slice.map((r) => (
              <tr key={rowKey(r)} className="border-t border-ink-700 align-top hover:bg-ink-700/30">
                {render(r).map((c, j) => <td key={j} className="whitespace-nowrap px-4 py-2.5">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-1 border-t border-ink-700 px-4 py-2.5 text-sm">
          <button className="rounded px-2 py-1 text-neutral-400 hover:text-white disabled:opacity-30" disabled={p === 1} onClick={() => setPage(p - 1)}>‹</button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} onClick={() => setPage(n)} className={`min-w-8 rounded px-2 py-1 ${n === p ? "border border-gold text-gold" : "text-neutral-400 hover:text-white"}`}>{n}</button>
          ))}
          <button className="rounded px-2 py-1 text-neutral-400 hover:text-white disabled:opacity-30" disabled={p === pages} onClick={() => setPage(p + 1)}>›</button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ pages

export function OverviewSection() {
  const data = useAdminData();
  const s = data.stats;
  const a = data.alerts;
  const tiles: [string, ReactNode, string?][] = [
    ["Orders", s.orders, `${s.openOrders} open`],
    ["Swaps", s.swaps, `${s.openSwaps} open`],
    ["Completed volume", usd(s.completedVolumeUsd), "orders completed or bought out"],
    ["Deposits locked", usd(s.lockedDepositsUsd), "both sides, open trades"],
    ["Listings", s.activeListings, `${s.reservedListings} reserved`],
    ["Open offers", s.openOffers],
    ["Default rate", `${s.defaultRatePct}%`, "of settled trades"],
    ["HSP payments", s.hspPending, `pending · ${s.hspFailed} failed`],
  ];
  const alerts: [string, number, string][] = [
    ["Open orders past their deadline", a.overdueOrders.length, "/admin/orders"],
    ["Open swaps past their deadline", a.overdueSwaps.length, "/admin/swaps"],
    ["Disputes waiting for the arbiter", a.disputes.length, "/admin/vault"],
    ["HSP payments that failed", a.failedPayments.length, "/admin/payments"],
  ];
  return (
    <>
      <PageTitle title="Overview" sub={`Data from ${when(data.generatedAt)}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, v, sub]) => (
          <div key={label} className="panel p-4">
            <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div>
            {sub && <div className="mt-0.5 text-xs text-neutral-500">{sub}</div>}
          </div>
        ))}
      </div>
      <div className="panel mt-6 p-5">
        <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-gold" /> Needs attention</div>
        {alerts.map(([label, n, href]) => (
          <Link key={label} href={href} className="mt-3 flex items-center justify-between border-t border-ink-700 pt-3 text-sm hover:text-white">
            <span>{label}</span>
            <Badge tone={n ? "down" : "up"}>{n}</Badge>
          </Link>
        ))}
      </div>
    </>
  );
}

export function OrdersSection() {
  const data = useAdminData();
  const overdue = new Set(data.alerts.overdueOrders);
  const { filtered, bar } = useFilters(data.orders, (o) => o.status, (o) => [o.orderId, o.buyer, o.seller, o.slabId]);
  return (
    <>
      <PageTitle title="Orders" sub="Escrow sales, newest first (latest 200). Deadlines in red have passed." />
      {bar("Search order id, wallet, slab…")}
      <Table
        head={["Order", "Status", "Price", "Deposit", "Buyer", "Seller", "Delivery", "Deadline", "Last change"]}
        rows={filtered}
        rowKey={(o) => o.orderId}
        empty="No orders"
        render={(o) => [
          <Link key="id" href={`/orders/${o.orderId}`} className="font-mono text-xs text-gold hover:underline">{short(o.orderId, 6)}</Link>,
          <Badge key="s" tone={tone(o.status)}>{o.status}</Badge>,
          usd(o.priceUsd),
          usd(o.depositUsd),
          <Mono key="b">{short(o.buyer)}</Mono>,
          <Mono key="se">{short(o.seller)}</Mono>,
          o.fulfillment === "ShipToBuyer" ? "Ship" : "Vault",
          <span key="d" className={overdue.has(o.orderId) ? "text-down" : ""}>{when(o.deadline)}</span>,
          o.events.at(-1) ? ago(o.events.at(-1)!.at) : "—",
        ]}
      />
    </>
  );
}

export function SwapsSection() {
  const data = useAdminData();
  const overdue = new Set(data.alerts.overdueSwaps);
  const { filtered, bar } = useFilters(data.swaps, (s) => s.status, (s) => [s.swapId, s.partyA, s.partyB]);
  return (
    <>
      <PageTitle title="Swaps" sub="Card-for-card swaps, newest first (latest 200)." />
      {bar("Search swap id, wallet…")}
      <Table
        head={["Swap", "Status", "Legs A / B", "Deposit", "Top-up", "Party A", "Party B", "Deadline"]}
        rows={filtered}
        rowKey={(s) => s.swapId}
        empty="No swaps"
        render={(s) => [
          <Link key="id" href={`/swaps/${s.swapId}`} className="font-mono text-xs text-gold hover:underline">{short(s.swapId, 6)}</Link>,
          <Badge key="s" tone={tone(s.status)}>{s.status}</Badge>,
          `${s.legState[0]} / ${s.legState[1]}`,
          usd(s.depositUsd),
          s.topUpUsd ? `${usd(s.topUpUsd)} from ${s.topUpFrom === 1 ? "A" : "B"}` : "—",
          <Mono key="a">{short(s.partyA)}</Mono>,
          <Mono key="b">{short(s.partyB)}</Mono>,
          <span key="d" className={overdue.has(s.swapId) ? "text-down" : ""}>{when(s.deadline)}</span>,
        ]}
      />
    </>
  );
}

export function ListingsSection() {
  const data = useAdminData();
  const { address, sign, load } = useAdmin();
  const [removing, setRemoving] = useState<string>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const { filtered, bar } = useFilters(data.listings, (l) => l.status, (l) => [l.id, l.seller, l.certNumber, l.card?.name]);

  async function remove(id: string) {
    if (!address) return;
    setBusy(true);
    setErr(undefined);
    try {
      await api.adminRemoveListing(id, reason, address, sign);
      setRemoving(undefined);
      setReason("");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle title="Listings" sub="All listings including sold and taken down (latest 300). Take-downs need a reason and are logged." />
      {bar("Search listing id, seller, cert, card…")}
      {err && <div className="mb-3 text-sm text-down">{err}</div>}
      <Table
        head={["Listing", "Status", "Card", "Cert", "Type", "Price", "Fair value", "Seller", "Created", ""]}
        rows={filtered}
        rowKey={(l) => l.id}
        empty="No listings"
        render={(l) => {
          const fair = l.price?.fairValueUsd;
          const off = fair ? Math.round(((l.priceUsd - fair) / fair) * 100) : undefined;
          return [
            <Link key="id" href={`/listings/${encodeURIComponent(l.id)}`} className="font-mono text-xs text-gold hover:underline">{l.id}</Link>,
            <Badge key="s" tone={tone(l.status)}>{l.status}</Badge>,
            l.card?.name ?? "—",
            <span key="c"><Mono>{l.certNumber}</Mono>{l.type === "escrow" && !l.verified && <> <Badge tone="down">unverified</Badge></>}</span>,
            l.type,
            usd(l.priceUsd),
            <span key="f">{usd(fair)}{off !== undefined && Math.abs(off) >= 30 && <span className="ml-1 text-down">({off > 0 ? "+" : ""}{off}%)</span>}</span>,
            <Mono key="se">{short(l.seller)}</Mono>,
            ago(l.createdAt),
            l.status !== "active" ? null : removing === l.id ? (
              <div key="r" className="flex min-w-[320px] gap-2">
                <input className="input py-1.5" autoFocus placeholder="Reason (logged)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="btn-danger py-1.5" disabled={busy || reason.trim().length < 4} onClick={() => remove(l.id)}>{busy ? "Signing…" : "Remove"}</button>
                <button className="btn-ghost py-1.5" onClick={() => setRemoving(undefined)}>Cancel</button>
              </div>
            ) : (
              <button key="r" className="btn-ghost py-1.5" onClick={() => { setRemoving(l.id); setReason(""); }}>Take down</button>
            ),
          ];
        }}
      />
    </>
  );
}

export function OffersSection() {
  const data = useAdminData();
  const { filtered, bar } = useFilters(data.offers, (o) => o.status, (o) => [o.id, o.listingId, o.buyer, o.seller, o.cardName]);
  return (
    <>
      <PageTitle title="Offers" sub="Price offers on listings (latest 100)." />
      {bar("Search offer, listing, wallet, card…")}
      <Table
        head={["Offer", "Status", "Card", "Offer", "Counter", "Buyer", "Seller", "Created"]}
        rows={filtered}
        rowKey={(o) => o.id}
        empty="No offers"
        render={(o) => [
          <Mono key="id">{o.id}</Mono>,
          <Badge key="s" tone={tone(o.status)}>{o.status}</Badge>,
          o.cardName ?? "—",
          usd(o.priceUsd),
          o.counterUsd ? usd(o.counterUsd) : "—",
          <Mono key="b">{short(o.buyer)}</Mono>,
          <Mono key="se">{short(o.seller)}</Mono>,
          ago(o.createdAt),
        ]}
      />
    </>
  );
}

export function PaymentsSection() {
  const data = useAdminData();
  const { filtered, bar } = useFilters(data.payments, (p) => p.status, (p) => [p.paymentRequestId, p.targetId, p.payer]);
  return (
    <>
      <PageTitle title="HSP payments" sub="Payments through HashKey Settlement Platform and whether the keeper recorded them on-chain (latest 200)." />
      {bar("Search payment, order/swap id, payer…")}
      <Table
        head={["Payment request", "Status", "For", "Amount", "Payer", "Record tx", "Last error", "Updated"]}
        rows={filtered}
        rowKey={(p) => p.paymentRequestId}
        empty="No HSP payments"
        render={(p) => [
          <Mono key="id">{p.paymentRequestId}</Mono>,
          <Badge key="s" tone={tone(p.status)}>{p.status}</Badge>,
          <Link key="t" href={`/${p.target === "order" ? "orders" : "swaps"}/${p.targetId}`} className="font-mono text-xs text-gold hover:underline">{p.target} {short(p.targetId, 6)}</Link>,
          usd(p.amountUsd, true),
          <Mono key="p">{short(p.payer)}</Mono>,
          p.recordTx ? <Mono key="tx">{short(p.recordTx, 6)}</Mono> : "—",
          <span key="e" className="text-down">{p.lastError ?? ""}</span>,
          ago(p.updatedAt),
        ]}
      />
    </>
  );
}

export function AuditSection() {
  const data = useAdminData();
  const { filtered, bar } = useFilters(data.audit, (a) => a.action, (a) => [a.admin, a.target, a.ip, JSON.stringify(a.detail)]);
  return (
    <>
      <PageTitle title="Audit log" sub="Every back-office data load and action (latest 100)." />
      {bar("Search wallet, target, IP, reason…", "actions")}
      <Table
        head={["Time", "Admin", "Action", "Target", "Detail", "IP"]}
        rows={filtered}
        rowKey={(a) => a.id}
        empty="No admin activity yet"
        render={(a) => [
          when(a.createdAt),
          <Mono key="a">{short(a.admin)}</Mono>,
          a.action,
          a.target ? <Mono key="t">{a.target}</Mono> : "—",
          <span key="d" className="text-xs text-neutral-400">{Object.keys(a.detail).length ? JSON.stringify(a.detail) : ""}</span>,
          a.ip ?? "—",
        ]}
      />
    </>
  );
}
