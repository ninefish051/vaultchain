"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { ago, short, usd } from "@/lib/format";
import { Badge } from "@/components/ui";
import { DataTable, type Filter } from "@/components/DataTable";
import { Modal } from "@/components/Modal";
import { useAdmin, useAdminData } from "./AdminContext";

// ------------------------------------------------------------------ shared pieces

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "—");
const time = (iso?: string) => (iso ? new Date(iso).getTime() : 0);
const byStatus = <T extends { status: string }>(label = "statuses"): Filter<T>[] => [{ key: "status", label, value: (r) => r.status }];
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
  return (
    <>
      <PageTitle title="Orders" sub="Escrow sales, newest first (latest 200). Deadlines in red have passed." />
      <DataTable
        rows={data.orders}
        rowKey={(o) => o.orderId}
        search={{ placeholder: "Search order id, wallet, slab…", text: (o) => [o.orderId, o.buyer, o.seller, o.slabId] }}
        filters={byStatus()}
        empty="No orders"
        columns={[
          { key: "id", title: "Order", render: (o) => <Link href={`/orders/${o.orderId}`} className="font-mono text-xs text-gold hover:underline">{short(o.orderId, 6)}</Link> },
          { key: "status", title: "Status", render: (o) => <Badge tone={tone(o.status)}>{o.status}</Badge> },
          { key: "price", title: "Price", align: "right", render: (o) => usd(o.priceUsd), sort: (a, b) => a.priceUsd - b.priceUsd },
          { key: "deposit", title: "Deposit", align: "right", render: (o) => usd(o.depositUsd), sort: (a, b) => a.depositUsd - b.depositUsd },
          { key: "buyer", title: "Buyer", render: (o) => <Mono>{short(o.buyer)}</Mono> },
          { key: "seller", title: "Seller", render: (o) => <Mono>{short(o.seller)}</Mono> },
          { key: "delivery", title: "Delivery", render: (o) => (o.fulfillment === "ShipToBuyer" ? "Ship" : "Vault") },
          { key: "deadline", title: "Deadline", sort: (a, b) => time(a.deadline) - time(b.deadline), render: (o) => <span className={overdue.has(o.orderId) ? "text-down" : ""}>{when(o.deadline)}</span> },
          { key: "changed", title: "Last change", render: (o) => (o.events.at(-1) ? ago(o.events.at(-1)!.at) : "—") },
        ]}
      />
    </>
  );
}

export function SwapsSection() {
  const data = useAdminData();
  const overdue = new Set(data.alerts.overdueSwaps);
  return (
    <>
      <PageTitle title="Swaps" sub="Card-for-card swaps, newest first (latest 200)." />
      <DataTable
        rows={data.swaps}
        rowKey={(s) => s.swapId}
        search={{ placeholder: "Search swap id, wallet…", text: (s) => [s.swapId, s.partyA, s.partyB] }}
        filters={byStatus()}
        empty="No swaps"
        columns={[
          { key: "id", title: "Swap", render: (s) => <Link href={`/swaps/${s.swapId}`} className="font-mono text-xs text-gold hover:underline">{short(s.swapId, 6)}</Link> },
          { key: "status", title: "Status", render: (s) => <Badge tone={tone(s.status)}>{s.status}</Badge> },
          { key: "legs", title: "Legs A / B", render: (s) => `${s.legState[0]} / ${s.legState[1]}` },
          { key: "deposit", title: "Deposit", align: "right", render: (s) => usd(s.depositUsd), sort: (a, b) => a.depositUsd - b.depositUsd },
          { key: "topup", title: "Top-up", align: "right", render: (s) => (s.topUpUsd ? `${usd(s.topUpUsd)} from ${s.topUpFrom === 1 ? "A" : "B"}` : "—"), sort: (a, b) => a.topUpUsd - b.topUpUsd },
          { key: "a", title: "Party A", render: (s) => <Mono>{short(s.partyA)}</Mono> },
          { key: "b", title: "Party B", render: (s) => <Mono>{short(s.partyB)}</Mono> },
          { key: "deadline", title: "Deadline", sort: (a, b) => time(a.deadline) - time(b.deadline), render: (s) => <span className={overdue.has(s.swapId) ? "text-down" : ""}>{when(s.deadline)}</span> },
        ]}
      />
    </>
  );
}

export function ListingsSection() {
  const data = useAdminData();
  const { address, sign, load } = useAdmin();
  type L = (typeof data.listings)[number];
  const [removing, setRemoving] = useState<L>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const openRemove = (l: L) => {
    setRemoving(l);
    setReason("");
    setErr(undefined);
  };
  async function remove() {
    if (!address || !removing) return;
    setBusy(true);
    setErr(undefined);
    try {
      await api.adminRemoveListing(removing.id, reason.trim(), address, sign);
      setRemoving(undefined);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  }

  const off = (l: (typeof data.listings)[number]) => (l.price?.fairValueUsd ? Math.round(((l.priceUsd - l.price.fairValueUsd) / l.price.fairValueUsd) * 100) : undefined);
  return (
    <>
      <PageTitle title="Listings" sub="All listings including sold and taken down (latest 300). Take-downs need a reason and are logged." />
      <DataTable
        rows={data.listings}
        rowKey={(l) => l.id}
        search={{ placeholder: "Search listing id, seller, cert, card…", text: (l) => [l.id, l.seller, l.certNumber, l.card?.name] }}
        filters={[...byStatus<(typeof data.listings)[number]>(), { key: "type", label: "types", value: (l) => l.type }]}
        empty="No listings"
        columns={[
          { key: "id", title: "Listing", render: (l) => <Link href={`/listings/${encodeURIComponent(l.id)}`} className="font-mono text-xs text-gold hover:underline">{l.id}</Link> },
          { key: "status", title: "Status", render: (l) => <Badge tone={tone(l.status)}>{l.status}</Badge> },
          { key: "card", title: "Card", render: (l) => l.card?.name ?? "—", sort: (a, b) => (a.card?.name ?? "").localeCompare(b.card?.name ?? "") },
          { key: "cert", title: "Cert", render: (l) => <span><Mono>{l.certNumber}</Mono>{l.type === "escrow" && !l.verified && <> <Badge tone="down">unverified</Badge></>}</span> },
          { key: "type", title: "Type", render: (l) => l.type },
          { key: "price", title: "Price", align: "right", render: (l) => usd(l.priceUsd), sort: (a, b) => a.priceUsd - b.priceUsd },
          {
            key: "fair", title: "Fair value", align: "right",
            sort: (a, b) => (off(a) ?? 0) - (off(b) ?? 0),
            render: (l) => { const o = off(l); return <span>{usd(l.price?.fairValueUsd)}{o !== undefined && Math.abs(o) >= 30 && <span className="ml-1 text-down">({o > 0 ? "+" : ""}{o}%)</span>}</span>; },
          },
          { key: "seller", title: "Seller", render: (l) => <Mono>{short(l.seller)}</Mono> },
          { key: "created", title: "Created", render: (l) => ago(l.createdAt), sort: (a, b) => time(a.createdAt) - time(b.createdAt) },
          {
            key: "actions", title: "Actions", align: "right", fixed: "right",
            render: (l) => (l.status === "active" ? <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => openRemove(l)}>Take down</button> : <span className="text-xs text-neutral-600">—</span>),
          },
        ]}
      />
      <Modal
        open={!!removing}
        title="Take down listing"
        busy={busy}
        onClose={() => setRemoving(undefined)}
        footer={
          <>
            <button className="btn-ghost py-2" disabled={busy} onClick={() => setRemoving(undefined)}>Cancel</button>
            <button className="btn-danger py-2" disabled={busy || reason.trim().length < 4} onClick={remove}>{busy ? "Waiting for signature…" : "Take down"}</button>
          </>
        }
      >
        {removing && (
          <>
            <div className="rounded-xl border border-ink-600 bg-ink-900 px-3.5 py-3 text-sm">
              <div className="font-medium">{removing.card?.name ?? "Card"} · <Mono>{removing.certNumber}</Mono></div>
              <div className="mt-1 text-xs text-neutral-500">{removing.id} · {usd(removing.priceUsd)} · seller {short(removing.seller)}</div>
            </div>
            <label className="mt-4 block text-sm text-neutral-300" htmlFor="takedown-reason">Reason (required, recorded in the audit log)</label>
            <textarea
              id="takedown-reason"
              className="input mt-1.5 min-h-24 resize-y"
              placeholder="e.g. Cert number does not match the card"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="mt-2 text-xs text-neutral-500">The listing leaves the market immediately. Your wallet signs this action.</p>
            {err && <div className="mt-3 text-sm text-down">{err}</div>}
          </>
        )}
      </Modal>
    </>
  );
}

export function OffersSection() {
  const data = useAdminData();
  return (
    <>
      <PageTitle title="Offers" sub="Price offers on listings (latest 100)." />
      <DataTable
        rows={data.offers}
        rowKey={(o) => o.id}
        search={{ placeholder: "Search offer, listing, wallet, card…", text: (o) => [o.id, o.listingId, o.buyer, o.seller, o.cardName] }}
        filters={byStatus()}
        empty="No offers"
        columns={[
          { key: "id", title: "Offer", render: (o) => <Mono>{o.id}</Mono> },
          { key: "status", title: "Status", render: (o) => <Badge tone={tone(o.status)}>{o.status}</Badge> },
          { key: "card", title: "Card", render: (o) => o.cardName ?? "—" },
          { key: "offer", title: "Offer", align: "right", render: (o) => usd(o.priceUsd), sort: (a, b) => a.priceUsd - b.priceUsd },
          { key: "counter", title: "Counter", align: "right", render: (o) => (o.counterUsd ? usd(o.counterUsd) : "—") },
          { key: "buyer", title: "Buyer", render: (o) => <Mono>{short(o.buyer)}</Mono> },
          { key: "seller", title: "Seller", render: (o) => <Mono>{short(o.seller)}</Mono> },
          { key: "created", title: "Created", render: (o) => ago(o.createdAt), sort: (a, b) => time(a.createdAt) - time(b.createdAt) },
        ]}
      />
    </>
  );
}

export function PaymentsSection() {
  const data = useAdminData();
  return (
    <>
      <PageTitle title="HSP payments" sub="Payments through HashKey Settlement Platform and whether the keeper recorded them on-chain (latest 200)." />
      <DataTable
        rows={data.payments}
        rowKey={(p) => p.paymentRequestId}
        search={{ placeholder: "Search payment, order/swap id, payer…", text: (p) => [p.paymentRequestId, p.targetId, p.payer] }}
        filters={[...byStatus<(typeof data.payments)[number]>(), { key: "target", label: "targets", value: (p) => p.target }]}
        empty="No HSP payments"
        columns={[
          { key: "id", title: "Payment request", render: (p) => <Mono>{p.paymentRequestId}</Mono> },
          { key: "status", title: "Status", render: (p) => <Badge tone={tone(p.status)}>{p.status}</Badge> },
          { key: "for", title: "For", render: (p) => <Link href={`/${p.target === "order" ? "orders" : "swaps"}/${p.targetId}`} className="font-mono text-xs text-gold hover:underline">{p.target} {short(p.targetId, 6)}</Link> },
          { key: "amount", title: "Amount", align: "right", render: (p) => usd(p.amountUsd, true), sort: (a, b) => a.amountUsd - b.amountUsd },
          { key: "payer", title: "Payer", render: (p) => <Mono>{short(p.payer)}</Mono> },
          { key: "tx", title: "Record tx", render: (p) => (p.recordTx ? <Mono>{short(p.recordTx, 6)}</Mono> : "—") },
          { key: "error", title: "Last error", wrap: true, render: (p) => <span className="text-down">{p.lastError ?? ""}</span> },
          { key: "updated", title: "Updated", render: (p) => ago(p.updatedAt), sort: (a, b) => time(a.updatedAt) - time(b.updatedAt) },
        ]}
      />
    </>
  );
}

export function AuditSection() {
  const data = useAdminData();
  return (
    <>
      <PageTitle title="Audit log" sub="Every back-office data load and action (latest 100)." />
      <DataTable
        rows={data.audit}
        rowKey={(a) => a.id}
        search={{ placeholder: "Search wallet, target, IP, reason…", text: (a) => [a.admin, a.target, a.ip, JSON.stringify(a.detail)] }}
        filters={[{ key: "action", label: "actions", value: (a) => a.action }]}
        empty="No admin activity yet"
        columns={[
          { key: "time", title: "Time", render: (a) => when(a.createdAt), sort: (x, y) => time(x.createdAt) - time(y.createdAt) },
          { key: "admin", title: "Admin", render: (a) => <Mono>{short(a.admin)}</Mono> },
          { key: "action", title: "Action", render: (a) => a.action },
          { key: "target", title: "Target", render: (a) => (a.target ? <Mono>{a.target}</Mono> : "—") },
          { key: "detail", title: "Detail", wrap: true, render: (a) => <span className="text-xs text-neutral-400">{Object.keys(a.detail).length ? JSON.stringify(a.detail) : ""}</span> },
          { key: "ip", title: "IP", render: (a) => a.ip ?? "—" },
        ]}
      />
    </>
  );
}
