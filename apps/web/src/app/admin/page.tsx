"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { useAccount, useSignMessage } from "wagmi";
import { api, ApiError, type AdminOverview } from "@/lib/api";
import { ago, short, usd } from "@/lib/format";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { VaultOps } from "@/components/admin/VaultOps";

/** Data is dropped from memory after this long without a refresh. */
const AUTO_LOCK_MS = 10 * 60_000;

const TABS = ["Overview", "Orders", "Swaps", "Listings", "Offers", "HSP payments", "Vault", "Audit log"] as const;
type Tab = (typeof TABS)[number];
/** Tabs that need OPS_ADMINS and an unlock signature. The Vault tab only needs a vault operator wallet. */
const needsUnlock = (t: Tab) => t !== "Vault";
const tabFromUrl = (v: string | null): Tab | undefined => TABS.find((t) => t.toLowerCase().replace(/ /g, "-") === v?.toLowerCase());

const tone = (status: string): "gold" | "neutral" | "up" | "down" | "blue" => {
  if (["Completed", "BoughtOut", "recorded", "active", "accepted"].includes(status)) return "up";
  if (["Disputed", "BuyerDefault", "SellerDefault", "Defaulted", "failed", "cancelled", "rejected"].includes(status)) return "down";
  if (["Inspecting", "AwaitingDelivery", "PaymentWindow", "reserved", "finalized", "countered"].includes(status)) return "gold";
  if (["Signed", "Locked", "created", "open"].includes(status)) return "blue";
  return "neutral";
};

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "—");

/**
 * Back office: platform operations and vault operations in one place. Not linked from the header.
 * - Data tabs: only wallets in the API's OPS_ADMINS list. Every load and action is a fresh wallet
 *   signature (valid 60 s, single use) and is written to the audit log.
 * - Vault tab: vault operators (VAULT_ADMINS + on-chain VAULT_ROLE / ARBITER_ROLE); no unlock needed.
 * Entry: the "Vault operations" link on the Me page goes to /vault, which redirects to ?tab=vault. Not in the header.
 */
export default function AdminPage() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [data, setData] = useState<AdminOverview>();
  const [loadedFor, setLoadedFor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string>();
  const [tab, setTabState] = useState<Tab>("Overview");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  // ?tab=vault etc. (read on mount; kept in sync when switching tabs)
  useEffect(() => {
    const t = tabFromUrl(new URLSearchParams(window.location.search).get("tab"));
    if (t) setTabState(t);
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    setStatus("");
    setQ("");
    window.history.replaceState(null, "", t === "Overview" ? "/admin" : `/admin?tab=${t.toLowerCase().replace(/ /g, "-")}`);
  };

  const lock = () => {
    setData(undefined);
    setLoadedFor(undefined);
  };

  // Drop the data when the wallet changes or disconnects, and after AUTO_LOCK_MS.
  useEffect(() => {
    if (loadedFor && loadedFor !== address) lock();
  }, [address, loadedFor]);
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(lock, AUTO_LOCK_MS);
    return () => clearTimeout(t);
  }, [data]);

  async function load() {
    if (!address) return;
    setLoading(true);
    setErr(undefined);
    try {
      setData(await api.adminOverview(address, signMessageAsync));
      setLoadedFor(address);
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 403 ? "This wallet is not an operations admin. Vault operators can use the Vault tab." : e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setLoading(false);
    }
  }

  if (!isConnected || !address) {
    return (
      <div className="container-page">
        <PageHeader title="Back office" sub="Staff only. Connect an operations admin or vault operator wallet." />
        <div className="mt-8"><ConnectButton /></div>
      </div>
    );
  }

  const locked = needsUnlock(tab) && !data;
  return (
    <div className="container-page">
      <PageHeader
        title="Back office"
        sub={data ? <>Signed in as {short(address)} · data from {when(data.generatedAt)}</> : <>Connected as {short(address)}</>}
      />
      {data && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn-ghost py-1.5" disabled={loading} onClick={load}><RefreshCw className="mr-1.5 inline h-4 w-4" />{loading ? "Signing…" : "Refresh"}</button>
          <button className="btn-ghost py-1.5" onClick={lock}><Lock className="mr-1.5 inline h-4 w-4" />Lock</button>
          {err && <span className="text-sm text-down">{err}</span>}
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-1 border-b border-ink-600">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px inline-flex items-center gap-1 border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-gold text-gold" : "border-transparent text-neutral-400 hover:text-white"}`}
          >
            {needsUnlock(t) && !data && <Lock className="h-3 w-3 opacity-60" />}
            {t}
          </button>
        ))}
      </div>

      {locked ? (
        <div className="panel mt-6 max-w-xl p-6">
          <div className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4 text-gold" /> Locked</div>
          <p className="muted mt-2">Platform data is for wallets in OPS_ADMINS. Sign a one-time message with {short(address)} to load it. Nothing is sent on-chain and no gas is used. Data clears after 10 minutes or when you switch wallets. Every load is recorded in the audit log.</p>
          <button className="btn-gold mt-4" disabled={loading} onClick={load}>{loading ? "Waiting for signature…" : "Sign and unlock"}</button>
          {err && <div className="mt-3 text-sm text-down">{err}</div>}
        </div>
      ) : (
        <>
          {data && tab !== "Overview" && tab !== "Vault" && (
            <div className="mt-4 flex flex-wrap gap-2">
              <input className="input max-w-sm" placeholder="Search id, wallet, card…" value={q} onChange={(e) => setQ(e.target.value)} />
              <StatusFilter tab={tab} data={data} value={status} onChange={setStatus} />
            </div>
          )}
          <div className="mt-4">
            {tab === "Vault" && <VaultOps />}
            {data && tab === "Overview" && <Overview data={data} go={setTab} />}
            {data && tab === "Orders" && <Orders data={data} q={q} status={status} />}
            {data && tab === "Swaps" && <Swaps data={data} q={q} status={status} />}
            {data && tab === "Listings" && <Listings data={data} q={q} status={status} onRemoved={load} address={address} sign={signMessageAsync} />}
            {data && tab === "Offers" && <Offers data={data} q={q} status={status} />}
            {data && tab === "HSP payments" && <Payments data={data} q={q} status={status} />}
            {data && tab === "Audit log" && <Audit data={data} q={q} status={status} />}
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ helpers

const has = (q: string, ...fields: (string | number | undefined)[]) => !q || fields.some((f) => f !== undefined && String(f).toLowerCase().includes(q.toLowerCase()));

function statusesFor(tab: Tab, d: AdminOverview): string[] {
  const list =
    tab === "Orders" ? d.orders.map((o) => o.status)
    : tab === "Swaps" ? d.swaps.map((s) => s.status)
    : tab === "Listings" ? d.listings.map((l) => l.status)
    : tab === "Offers" ? d.offers.map((o) => o.status)
    : tab === "HSP payments" ? d.payments.map((p) => p.status)
    : tab === "Audit log" ? d.audit.map((a) => a.action)
    : [];
  return [...new Set(list)].sort();
}

function StatusFilter({ tab, data, value, onChange }: { tab: Tab; data: AdminOverview; value: string; onChange: (v: string) => void }) {
  const opts = statusesFor(tab, data);
  return (
    <select className="input w-auto" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Status">
      <option value="">All {tab === "Audit log" ? "actions" : "statuses"}</option>
      {opts.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-neutral-500">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-ink-700 align-top">
              {r.map((c, j) => <td key={j} className="whitespace-nowrap px-4 py-2.5">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Mono = ({ children }: { children: React.ReactNode }) => <span className="font-mono text-xs">{children}</span>;

// ------------------------------------------------------------------ tabs

function Overview({ data, go }: { data: AdminOverview; go: (t: Tab) => void }) {
  const s = data.stats;
  const a = data.alerts;
  const tiles: [string, React.ReactNode, string?][] = [
    ["Orders", s.orders, `${s.openOrders} open`],
    ["Swaps", s.swaps, `${s.openSwaps} open`],
    ["Completed volume", usd(s.completedVolumeUsd), "orders completed or bought out"],
    ["Deposits locked", usd(s.lockedDepositsUsd), "both sides, open trades"],
    ["Listings", s.activeListings, `${s.reservedListings} reserved`],
    ["Open offers", s.openOffers],
    ["Default rate", `${s.defaultRatePct}%`, "of settled trades"],
    ["HSP payments", s.hspPending, `${s.hspFailed} failed`],
  ];
  const alerts: [string, number, Tab][] = [
    ["Open orders past their deadline", a.overdueOrders.length, "Orders"],
    ["Open swaps past their deadline", a.overdueSwaps.length, "Swaps"],
    ["Disputes waiting for the arbiter", a.disputes.length, "Vault"],
    ["HSP payments that failed", a.failedPayments.length, "HSP payments"],
  ];
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, v, sub]) => (
          <div key={label} className="panel p-4">
            <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div>
            {sub && <div className="mt-0.5 text-xs text-neutral-500">{sub}</div>}
          </div>
        ))}
      </div>
      <div className="panel p-5">
        <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-gold" /> Needs attention</div>
        {alerts.map(([label, n, t]) => (
          <button key={label} onClick={() => go(t)} className="mt-3 flex w-full items-center justify-between border-t border-ink-700 pt-3 text-left text-sm hover:text-white">
            <span>{label}</span>
            <Badge tone={n ? "down" : "up"}>{n}</Badge>
          </button>
        ))}
      </div>
    </div>
  );
}

function Orders({ data, q, status }: { data: AdminOverview; q: string; status: string }) {
  const overdue = new Set(data.alerts.overdueOrders);
  const rows = data.orders
    .filter((o) => (!status || o.status === status) && has(q, o.orderId, o.buyer, o.seller, o.slabId))
    .map((o) => [
      <Link key="id" href={`/orders/${o.orderId}`} className="font-mono text-xs text-gold hover:underline">{short(o.orderId, 6)}</Link>,
      <Badge key="s" tone={tone(o.status)}>{o.status}</Badge>,
      usd(o.priceUsd),
      usd(o.depositUsd),
      <Mono key="b">{short(o.buyer)}</Mono>,
      <Mono key="se">{short(o.seller)}</Mono>,
      o.fulfillment === "ShipToBuyer" ? "Ship" : "Vault",
      <span key="d" className={overdue.has(o.orderId) ? "text-down" : ""}>{when(o.deadline)}</span>,
      o.events.at(-1) ? ago(o.events.at(-1)!.at) : "—",
    ]);
  return <Table head={["Order", "Status", "Price", "Deposit", "Buyer", "Seller", "Delivery", "Deadline", "Last change"]} rows={rows} empty="No orders" />;
}

function Swaps({ data, q, status }: { data: AdminOverview; q: string; status: string }) {
  const overdue = new Set(data.alerts.overdueSwaps);
  const rows = data.swaps
    .filter((s) => (!status || s.status === status) && has(q, s.swapId, s.partyA, s.partyB))
    .map((s) => [
      <Link key="id" href={`/swaps/${s.swapId}`} className="font-mono text-xs text-gold hover:underline">{short(s.swapId, 6)}</Link>,
      <Badge key="s" tone={tone(s.status)}>{s.status}</Badge>,
      `${s.legState[0]} / ${s.legState[1]}`,
      usd(s.depositUsd),
      s.topUpUsd ? `${usd(s.topUpUsd)} from ${s.topUpFrom === 1 ? "A" : "B"}` : "—",
      <Mono key="a">{short(s.partyA)}</Mono>,
      <Mono key="b">{short(s.partyB)}</Mono>,
      <span key="d" className={overdue.has(s.swapId) ? "text-down" : ""}>{when(s.deadline)}</span>,
    ]);
  return <Table head={["Swap", "Status", "Legs A / B", "Deposit", "Top-up", "Party A", "Party B", "Deadline"]} rows={rows} empty="No swaps" />;
}

function Listings({ data, q, status, onRemoved, address, sign }: {
  data: AdminOverview; q: string; status: string; onRemoved: () => void;
  address: `0x${string}`; sign: Parameters<typeof api.adminRemoveListing>[3];
}) {
  const [removing, setRemoving] = useState<string>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  async function remove(id: string) {
    setBusy(true);
    setErr(undefined);
    try {
      await api.adminRemoveListing(id, reason, address, sign);
      setRemoving(undefined);
      setReason("");
      onRemoved();
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  }

  const list = data.listings.filter((l) => (!status || l.status === status) && has(q, l.id, l.seller, l.certNumber, l.card?.name));
  if (!list.length) return <Empty title="No listings" />;
  return (
    <div className="panel overflow-x-auto">
      {err && <div className="px-4 pt-3 text-sm text-down">{err}</div>}
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-neutral-500">
          <tr>{["Listing", "Status", "Card", "Cert", "Type", "Price", "Fair value", "Seller", "Created", ""].map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {list.map((l) => {
            const fair = l.price?.fairValueUsd;
            const off = fair ? Math.round(((l.priceUsd - fair) / fair) * 100) : undefined;
            return (
              <tr key={l.id} className="border-t border-ink-700 align-top">
                <td className="px-4 py-2.5"><Link href={`/listings/${encodeURIComponent(l.id)}`} className="font-mono text-xs text-gold hover:underline">{l.id}</Link></td>
                <td className="px-4 py-2.5"><Badge tone={tone(l.status)}>{l.status}</Badge></td>
                <td className="px-4 py-2.5">{l.card?.name ?? "—"}</td>
                <td className="px-4 py-2.5"><Mono>{l.certNumber}</Mono>{l.type === "escrow" && !l.verified && <> <Badge tone="down">unverified</Badge></>}</td>
                <td className="px-4 py-2.5">{l.type}</td>
                <td className="px-4 py-2.5">{usd(l.priceUsd)}</td>
                <td className="whitespace-nowrap px-4 py-2.5">{usd(fair)}{off !== undefined && Math.abs(off) >= 30 && <span className="ml-1 text-down">({off > 0 ? "+" : ""}{off}%)</span>}</td>
                <td className="px-4 py-2.5"><Mono>{short(l.seller)}</Mono></td>
                <td className="whitespace-nowrap px-4 py-2.5">{ago(l.createdAt)}</td>
                <td className="px-4 py-2.5">
                  {l.status === "active" && (removing === l.id ? (
                    <div className="flex min-w-[320px] gap-2">
                      <input className="input py-1.5" autoFocus placeholder="Reason (logged)" value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button className="btn-danger py-1.5" disabled={busy || reason.trim().length < 4} onClick={() => remove(l.id)}>{busy ? "Signing…" : "Remove"}</button>
                      <button className="btn-ghost py-1.5" onClick={() => setRemoving(undefined)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="btn-ghost py-1.5" onClick={() => { setRemoving(l.id); setReason(""); }}>Take down</button>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Offers({ data, q, status }: { data: AdminOverview; q: string; status: string }) {
  const rows = data.offers
    .filter((o) => (!status || o.status === status) && has(q, o.id, o.listingId, o.buyer, o.seller, o.cardName))
    .map((o) => [
      <Mono key="id">{o.id}</Mono>,
      <Badge key="s" tone={tone(o.status)}>{o.status}</Badge>,
      o.cardName ?? "—",
      usd(o.priceUsd),
      o.counterUsd ? usd(o.counterUsd) : "—",
      <Mono key="b">{short(o.buyer)}</Mono>,
      <Mono key="se">{short(o.seller)}</Mono>,
      ago(o.createdAt),
    ]);
  return <Table head={["Offer", "Status", "Card", "Offer", "Counter", "Buyer", "Seller", "Created"]} rows={rows} empty="No offers" />;
}

function Payments({ data, q, status }: { data: AdminOverview; q: string; status: string }) {
  const rows = data.payments
    .filter((p) => (!status || p.status === status) && has(q, p.paymentRequestId, p.targetId, p.payer))
    .map((p) => [
      <Mono key="id">{p.paymentRequestId}</Mono>,
      <Badge key="s" tone={tone(p.status)}>{p.status}</Badge>,
      <Link key="t" href={`/${p.target === "order" ? "orders" : "swaps"}/${p.targetId}`} className="font-mono text-xs text-gold hover:underline">{p.target} {short(p.targetId, 6)}</Link>,
      usd(p.amountUsd, true),
      <Mono key="p">{short(p.payer)}</Mono>,
      p.recordTx ? <Mono key="tx">{short(p.recordTx, 6)}</Mono> : "—",
      <span key="e" className="text-down">{p.lastError ?? ""}</span>,
      ago(p.updatedAt),
    ]);
  return <Table head={["Payment request", "Status", "For", "Amount", "Payer", "Record tx", "Last error", "Updated"]} rows={rows} empty="No HSP payments" />;
}

function Audit({ data, q, status }: { data: AdminOverview; q: string; status: string }) {
  const rows = useMemo(
    () =>
      data.audit
        .filter((a) => (!status || a.action === status) && has(q, a.admin, a.target, a.ip, JSON.stringify(a.detail)))
        .map((a) => [
          when(a.createdAt),
          <Mono key="a">{short(a.admin)}</Mono>,
          a.action,
          a.target ? <Mono key="t">{a.target}</Mono> : "—",
          <span key="d" className="text-xs text-neutral-400">{Object.keys(a.detail).length ? JSON.stringify(a.detail) : ""}</span>,
          a.ip ?? "—",
        ]),
    [data.audit, q, status],
  );
  return <Table head={["Time", "Admin", "Action", "Target", "Detail", "IP"]} rows={rows} empty="No admin activity yet" />;
}

