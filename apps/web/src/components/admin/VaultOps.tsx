"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { keccak256, toBytes, type Abi, type Hex } from "viem";
import { useAccount, useSignMessage } from "wagmi";
import { DEMO_CARDS, GRADERS, swapEscrowAbi, vaultCardNFTAbi, vaultEscrowAbi, type Grader } from "@vaultchain/shared";
import { api } from "@/lib/api";
import { errorMessage, useDeployment, useTx } from "@/lib/contracts";
import { gradeLabel, short, usd } from "@/lib/format";
import { Badge, Empty, Spinner, TxStatus } from "@/components/ui";
import { Select } from "@/components/Select";

/**
 * Vault tab of the back office (/admin): intake (register + mint), inspection, delivery, returns, disputes.
 * Needs VAULT_ADMINS for the API calls and VAULT_ROLE / ARBITER_ROLE on-chain; does not need OPS_ADMINS.
 */
export function VaultOps() {
  const { address } = useAccount();
  const { deployment } = useDeployment();
  const { signMessageAsync } = useSignMessage();
  const tx = useTx();
  const queue = useQuery({ queryKey: ["vault-queue"], queryFn: () => api.vaultQueue(), refetchInterval: 30_000 });
  const cards = useQuery({ queryKey: ["cards", "all"], queryFn: () => api.cards() });

  const [grader, setGrader] = useState<Grader>("PSA");
  const [cert, setCert] = useState("");
  const [cardKey, setCardKey] = useState<Hex | "">("");
  const [owner, setOwner] = useState("");
  const [location, setLocation] = useState("");
  const [report, setReport] = useState("");
  const [award, setAward] = useState(0);
  const [msg, setMsg] = useState<string>();
  const [addresses, setAddresses] = useState<Record<string, string>>({});

  // Messages and fetched addresses belong to the wallet that produced them; clear them on switch.
  useEffect(() => {
    setMsg(undefined);
    setAddresses({});
    tx.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  async function showAddress(target: "order" | "swap" | "redeem", id: string) {
    if (!address) return;
    try {
      const rows = await api.vaultShipments(target, id, address, signMessageAsync);
      const text = rows.length
        ? rows.map((r) => [r.address.name, r.address.phone, r.address.line1, r.address.line2, `${r.address.city} ${r.address.region ?? ""} ${r.address.postalCode}`, r.address.country].filter(Boolean).join(", ")).join(" | ")
        : "No address submitted yet";
      setAddresses((m) => ({ ...m, [id]: text }));
    } catch (e) {
      setAddresses((m) => ({ ...m, [id]: errorMessage(e) }));
    }
  }

  if (!deployment) return <Empty title="Connect the vault operator wallet on a network where VaultChain is deployed" />;
  const d = deployment;

  async function intake() {
    if (!address || !cardKey) return;
    setMsg(undefined);
    try {
      const reg = await api.registerSlab({ grader, certNumber: cert, cardKey, location }, address, signMessageAsync);
      await tx.run((w) =>
        w({ address: d.nft, abi: vaultCardNFTAbi as Abi, functionName: "mint", args: [owner || address, reg.slabId, cardKey, reg.metadataHash], label: "Minting vault NFT" }),
      );
    } catch (e) {
      setMsg(errorMessage(e));
    }
  }

  const reportHash = () => keccak256(toBytes(report || `inspection:${Date.now()}`));
  const inspectOrder = (id: Hex, passed: boolean) =>
    tx.run((w) => w({ address: d.escrow, abi: vaultEscrowAbi as Abi, functionName: "submitInspection", args: [id, passed, reportHash()], label: passed ? "Passing inspection" : "Failing inspection" })).then(() => queue.refetch());
  const inspectLeg = (id: Hex, side: number, passed: boolean) =>
    tx.run((w) => w({ address: d.swapEscrow, abi: swapEscrowAbi as Abi, functionName: "submitInspection", args: [id, side, passed, reportHash()], label: "Recording swap inspection" })).then(() => queue.refetch());

  return (
    <div>
      <p className="muted">Vault operators: wallets in VAULT_ADMINS holding VAULT_ROLE (and ARBITER_ROLE for disputes). Reports and photos are hashed on-chain.</p>
      <TxStatus state={tx.state} />
      {msg && <div className="mt-2 text-sm text-down">{msg}</div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="panel p-5">
          <div className="font-semibold">Intake: register and mint a slab</div>
          <div className="mt-3 grid gap-3">
            <Select aria-label="Card type" value={cardKey} onChange={(v) => setCardKey(v as Hex)} placeholder="Card type" options={(cards.data ?? DEMO_CARDS).map((c) => ({ value: c.cardKey, label: `${c.name} · ${gradeLabel(c)}`, sub: `${c.setName} #${c.number}`, image: c.imageUrl }))} />
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <Select aria-label="Grader" value={grader} onChange={(v) => setGrader(v as Grader)} options={GRADERS.map((g) => ({ value: g, label: g }))} />
              <input className="input" placeholder="Certificate number" value={cert} onChange={(e) => setCert(e.target.value)} />
            </div>
            <input className="input font-mono" placeholder="Owner wallet (default: you)" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <input className="input" placeholder="Shelf / location" value={location} onChange={(e) => setLocation(e.target.value)} />
            <button className="btn-gold" disabled={!cardKey || cert.length < 6} onClick={intake}>Register &amp; mint NFT</button>
          </div>
        </div>

        <div className="panel p-5">
          <div className="font-semibold">Inspection report</div>
          <p className="muted mt-1">Paste the report link (photos, video, notes on IPFS/S3). Its hash is recorded with each decision.</p>
          <input className="input mt-3" placeholder="ipfs://… or https://…" value={report} onChange={(e) => setReport(e.target.value)} />
          <div className="mt-4 font-semibold">Arbiter award</div>
          <input className="input mt-2" type="number" min={0} value={award} onChange={(e) => setAward(Number(e.target.value))} />
          <p className="mt-1 text-xs text-neutral-500">Paid to the buyer (orders) or the innocent side (swaps) from the deposit of the party at fault.</p>
        </div>
      </div>

      {queue.isLoading ? (
        <Spinner />
      ) : queue.error ? (
        <div className="mt-8"><Empty title="Queue unavailable">The API needs a database and indexer to list pending work.</Empty></div>
      ) : (
        <div className="mt-8 grid gap-6">
          <div className="panel p-5">
            <div className="font-semibold">Redemptions ({queue.data!.redemptions?.length ?? 0})</div>
            <p className="mt-1 text-xs text-neutral-500">Owners asked for the physical slab. Ship it to their address, then mark it handed over (this burns the NFT).</p>
            {(queue.data!.redemptions ?? []).map((a) => {
              const c = (cards.data ?? DEMO_CARDS).find((x) => x.cardKey === a.cardKey);
              return (
                <div key={a.tokenId} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-700 pt-3 text-sm">
                  <span>
                    {c ? `${c.name} · ${gradeLabel(c)}` : short(a.cardKey)} · cert {a.certNumber || "—"} · owner <span className="font-mono">{short(a.owner)}</span>
                  </span>
                  <span className="flex gap-2">
                    <button className="btn-ghost py-1.5" onClick={() => showAddress("redeem", a.tokenId)}>View address</button>
                    <button
                      className="btn-gold py-1.5"
                      onClick={() => tx.run((w) => w({ address: d.nft, abi: vaultCardNFTAbi as Abi, functionName: "completeRedeem", args: [BigInt(a.tokenId)], label: "Completing redemption" }))}
                    >
                      Handed over
                    </button>
                    <button
                      className="btn-danger py-1.5"
                      onClick={() => tx.run((w) => w({ address: d.nft, abi: vaultCardNFTAbi as Abi, functionName: "cancelRedeem", args: [BigInt(a.tokenId)], label: "Cancelling redemption" }))}
                    >
                      Cancel
                    </button>
                  </span>
                  {addresses[a.tokenId] && <div className="basis-full text-xs text-neutral-300">{addresses[a.tokenId]}</div>}
                </div>
              );
            })}
          </div>

          <div className="panel p-5">
            <div className="font-semibold">Orders to inspect ({queue.data!.inspectOrders.length})</div>
            {queue.data!.inspectOrders.map((o) => (
              <div key={o.orderId} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-700 pt-3 text-sm">
                <span>
                  <span className="font-semibold text-white">{o.cardName ?? "Unknown card"}</span>
                  {o.cardGrade && <span className="text-neutral-300"> · {o.cardGrade}</span>}
                  <span className="text-gold"> · cert {o.certNumber ?? "?"}</span>
                  <span className="block font-mono text-xs text-neutral-500">{short(o.orderId, 8)} · {usd(o.priceUsd)} · seller {short(o.seller)}</span>
                </span>
                <span className="flex gap-2">
                  <button className="btn-gold py-1.5" onClick={() => inspectOrder(o.orderId, true)}>Pass</button>
                  <button className="btn-danger py-1.5" onClick={() => inspectOrder(o.orderId, false)}>Fail</button>
                </span>
              </div>
            ))}
          </div>

          <div className="panel p-5">
            <div className="font-semibold">Swaps to inspect ({queue.data!.inspectSwaps.length})</div>
            {queue.data!.inspectSwaps.map((s) => (
              <div key={s.swapId} className="mt-3 border-t border-ink-700 pt-3 text-sm">
                <div className="font-mono">{short(s.swapId, 8)}</div>
                {[0, 1].map((side) => (
                  <div key={side} className="mt-2 flex items-center justify-between gap-2">
                    <span>Side {side === 0 ? "A" : "B"} <Badge>{s.legState[side]}</Badge></span>
                    {s.legState[side] === "Shipped" && (
                      <span className="flex gap-2">
                        <button className="btn-gold py-1.5" onClick={() => inspectLeg(s.swapId, side, true)}>Pass</button>
                        <button className="btn-danger py-1.5" onClick={() => inspectLeg(s.swapId, side, false)}>Fail</button>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="panel p-5">
            <div className="font-semibold">Outbound deliveries ({queue.data!.deliveries.length})</div>
            {queue.data!.deliveries.map((x) => {
              const isOrder = "orderId" in x;
              const id = isOrder ? x.orderId : x.swapId;
              return (
                <div key={id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-700 pt-3 text-sm">
                  <span className="font-mono">{isOrder ? "order" : "swap"} {short(id, 8)}</span>
                  <button className="btn-ghost py-1.5" onClick={() => showAddress(isOrder ? "order" : "swap", id)}>View address</button>
                  {addresses[id] && <div className="basis-full text-xs text-neutral-300">{addresses[id]}</div>}
                  <button
                    className="btn-ghost py-1.5"
                    onClick={() => tx.run((w) => w({ address: isOrder ? d.escrow : d.swapEscrow, abi: (isOrder ? vaultEscrowAbi : swapEscrowAbi) as Abi, functionName: "confirmDelivered", args: [id], label: "Confirming delivery" }))}
                  >
                    Confirm delivered
                  </button>
                </div>
              );
            })}
          </div>

          <div className="panel p-5">
            <div className="font-semibold">Disputes ({queue.data!.disputes.length})</div>
            {queue.data!.disputes.map((x) => {
              const isOrder = "orderId" in x;
              const id = isOrder ? x.orderId : x.swapId;
              const award6 = BigInt(Math.round(award * 100)) * 10_000n;
              return (
                <div key={id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-700 pt-3 text-sm">
                  <span className="font-mono">{isOrder ? "order" : "swap"} {short(id, 8)}</span>
                  {isOrder ? (
                    <button className="btn-ghost py-1.5" onClick={() => tx.run((w) => w({ address: d.escrow, abi: vaultEscrowAbi as Abi, functionName: "resolveDispute", args: [id, award6], label: "Resolving" }))}>
                      Refund · award {usd(award)} to buyer
                    </button>
                  ) : (
                    <span className="flex gap-2">
                      {[0, 1, 2].map((f) => (
                        <button key={f} className="btn-ghost py-1.5" onClick={() => tx.run((w) => w({ address: d.swapEscrow, abi: swapEscrowAbi as Abi, functionName: "resolveDispute", args: [id, f, f === 0 ? 0n : award6], label: "Resolving" }))}>
                          {f === 0 ? "No fault" : `Side ${f === 1 ? "A" : "B"} at fault`}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="panel p-5">
            <div className="font-semibold">Buyer defaults: return to seller ({queue.data!.returns.length})</div>
            {queue.data!.returns.map((o) => (
              <div key={o.orderId} className="mt-3 flex items-center justify-between border-t border-ink-700 pt-3 text-sm">
                <span className="font-mono">{short(o.orderId, 8)} · {usd(o.priceUsd)}</span>
                <button className="btn-ghost py-1.5" onClick={() => tx.run((w) => w({ address: d.escrow, abi: vaultEscrowAbi as Abi, functionName: "markReturned", args: [o.orderId], label: "Marking returned" }))}>
                  Mark returned
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
