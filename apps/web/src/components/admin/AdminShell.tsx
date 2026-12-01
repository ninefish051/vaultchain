"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  ArrowLeft,
  ArrowLeftRight,
  CreditCard,
  HandCoins,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  ReceiptText,
  RefreshCw,
  ScrollText,
  Tag,
  Warehouse,
  X,
} from "lucide-react";
import { useAccount } from "wagmi";
import { short } from "@/lib/format";
import { AdminProvider, useAdmin } from "./AdminContext";

type Item = { href: string; label: string; icon: typeof LayoutDashboard; locked: boolean };

/** Sidebar menu. `locked` items need OPS_ADMINS and an unlock signature; Vault operations does not. */
const MENU: { group: string; items: Item[] }[] = [
  {
    group: "Platform",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard, locked: true },
      { href: "/admin/orders", label: "Orders", icon: ReceiptText, locked: true },
      { href: "/admin/swaps", label: "Swaps", icon: ArrowLeftRight, locked: true },
      { href: "/admin/listings", label: "Listings", icon: Tag, locked: true },
      { href: "/admin/offers", label: "Offers", icon: HandCoins, locked: true },
      { href: "/admin/payments", label: "HSP payments", icon: CreditCard, locked: true },
    ],
  },
  {
    group: "Vault",
    items: [
      { href: "/admin/vault", label: "Vault operations", icon: Warehouse, locked: false },
      { href: "/admin/cards", label: "Card catalogue", icon: Layers, locked: false },
    ],
  },
  { group: "System", items: [{ href: "/admin/audit", label: "Audit log", icon: ScrollText, locked: true }] },
];
const ITEMS = MENU.flatMap((g) => g.items);
/** Old links used /admin?tab=vault etc. */
const OLD_TABS: Record<string, string> = { orders: "orders", swaps: "swaps", listings: "listings", offers: "offers", "hsp-payments": "payments", vault: "vault", "audit-log": "audit" };
const current = (path: string) => ITEMS.find((i) => i.href === path) ?? ITEMS.filter((i) => path.startsWith(i.href + "/"))[0] ?? ITEMS[0]!;

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <AdminProvider>
      <Shell>{children}</Shell>
    </AdminProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const item = current(path);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab")?.toLowerCase();
    if (path === "/admin" && t && OLD_TABS[t]) router.replace(`/admin/${OLD_TABS[t]}`);
  }, [path, router]);

  return (
    <div className="min-h-screen bg-ink-900 md:pl-60">
      {/* sidebar: fixed on desktop, drawer on phones */}
      {open && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-ink-600 bg-ink-800 transition-transform md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-ink-600 px-5">
          <img src="/logo.svg" alt="" className="h-7 w-7" />
          <span className="font-bold tracking-tight">
            Vault<span className="text-gold">Chain</span>
          </span>
          <span className="rounded border border-ink-500 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Admin</span>
          <button className="ml-auto text-neutral-400 md:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
        <SideMenu path={path} />
        <Link href="/" className="flex items-center gap-2 border-t border-ink-600 px-5 py-3.5 text-sm text-neutral-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Storefront
        </Link>
      </aside>

      {/* top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink-600 bg-ink-900/90 px-4 backdrop-blur md:px-6">
        <button className="text-neutral-300 md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
        <nav className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm" aria-label="Breadcrumb">
          <span className="hidden text-neutral-500 sm:inline">Back office</span>
          <span className="hidden text-neutral-600 sm:inline">/</span>
          <span className="font-medium text-neutral-100">{item.label}</span>
        </nav>
        <TopActions />
      </header>

      <main className="p-4 md:p-6">
        <Content locked={item.locked}>{children}</Content>
      </main>
    </div>
  );
}

function SideMenu({ path }: { path: string }) {
  const { data } = useAdmin();
  const alerts = data
    ? {
        "/admin": data.alerts.overdueOrders.length + data.alerts.overdueSwaps.length + data.alerts.disputes.length + data.alerts.failedPayments.length,
        "/admin/payments": data.alerts.failedPayments.length,
        "/admin/vault": data.alerts.disputes.length,
      }
    : ({} as Record<string, number>);
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      {MENU.map((g) => (
        <div key={g.group} className="mb-5">
          <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">{g.group}</div>
          {g.items.map((i) => {
            const active = current(path).href === i.href;
            const n = (alerts as Record<string, number>)[i.href] ?? 0;
            return (
              <Link
                key={i.href}
                href={i.href}
                className={`mb-0.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
                  active ? "bg-gold/10 font-medium text-gold" : "text-neutral-300 hover:bg-ink-700 hover:text-white"
                }`}
              >
                <i.icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{i.label}</span>
                {i.locked && !data && <Lock className="h-3 w-3 text-neutral-600" />}
                {n > 0 && <span className="rounded-full bg-down/20 px-1.5 text-[11px] font-semibold text-down">{n}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function TopActions() {
  const { data, loading, load, lock, error } = useAdmin();
  return (
    <div className="ml-auto flex items-center gap-2">
      {data && (
        <>
          <span className="hidden whitespace-nowrap text-xs text-neutral-500 xl:inline">Data from {new Date(data.generatedAt).toLocaleTimeString()}</span>
          {error && <span className="hidden max-w-xs truncate text-xs text-down xl:inline">{error}</span>}
          <button className="btn-ghost px-2.5 py-1.5 text-xs" disabled={loading} onClick={load} title="Refresh (needs a new signature)">
            <RefreshCw className={`h-3.5 w-3.5 sm:mr-1.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={lock} title="Clear data from this page">
            <Lock className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">Lock</span>
          </button>
        </>
      )}
      <ConnectButton label="Connect" chainStatus="icon" showBalance={false} accountStatus={{ smallScreen: "avatar", largeScreen: "address" }} />
    </div>
  );
}

/** Connect screen, lock screen, or the page itself. */
function Content({ locked, children }: { locked: boolean; children: ReactNode }) {
  const { isConnected } = useAccount();
  const { address, data, loading, error, load } = useAdmin();

  if (!isConnected || !address) {
    return (
      <Card title="Staff only">
        <p className="muted mt-2">Connect an operations admin or vault operator wallet.</p>
        <div className="mt-4"><ConnectButton /></div>
      </Card>
    );
  }
  if (locked && !data) {
    return (
      <Card title={<><Lock className="h-4 w-4 text-gold" /> Locked</>}>
        <p className="muted mt-2">
          Platform data is for wallets in OPS_ADMINS. Sign a one-time message with {short(address)} to load it. Nothing is sent on-chain and no gas is
          used. Data clears after 10 minutes or when you switch wallets, and every load is recorded in the audit log.
        </p>
        <button className="btn-gold mt-4" disabled={loading} onClick={load}>{loading ? "Waiting for signature…" : "Sign and unlock"}</button>
        {error && <div className="mt-3 text-sm text-down">{error}</div>}
        <p className="mt-4 text-xs text-neutral-500">
          Vault operators: <Link href="/admin/vault" className="text-gold hover:underline">Vault operations</Link> and <Link href="/admin/cards" className="text-gold hover:underline">Card catalogue</Link> do not need unlocking.
        </p>
      </Card>
    );
  }
  return <>{children}</>;
}

function Card({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="panel max-w-xl p-6">
      <div className="flex items-center gap-2 font-semibold">{title}</div>
      {children}
    </div>
  );
}
