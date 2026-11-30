"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Lock, PackageX, Receipt, ScanSearch, ShieldCheck, Truck, Zap } from "lucide-react";
import type { Abi } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { vaultCardNFTAbi, vaultSwapAbi, toUsd6, type CardType, type SwapOfferDto, type VaultAsset } from "@vaultchain/shared";
import { InfoTip, Perk } from "@/components/shop";
import { api } from "@/lib/api";
import { ListingTile } from "@/components/CardTile";
import { Empty, PageHeader, Section, Spinner, TxStatus } from "@/components/ui";
import { ensureAllowance, useDeployment, useTx } from "@/lib/contracts";
import { gradeLabel, short, usd } from "@/lib/format";

/** The caller's vault NFT that can fill this offer, if any (the specific slab, or any slab of the wanted card). */
function matchingAsset(o: SwapOfferDto, assets: VaultAsset[] | undefined): VaultAsset | undefined {
  const mine = (assets ?? []).filter((a) => a.custody === "InVault");
  if (o.wantSlabId) {
    const tokenId = BigInt(o.wantSlabId).toString();
    return mine.find((a) => a.tokenId === tokenId);
  }
  return mine.find((a) => a.cardKey.toLowerCase() === o.wantCardKey?.toLowerCase());
}

function VaultOfferRow({ o, cards, assets, wantedCardKey }: { o: SwapOfferDto; cards: CardType[]; assets: VaultAsset[] | undefined; wantedCardKey?: string }) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { deployment } = useDeployment();
  const tx = useTx();
  const [done, setDone] = useState(false);
  const name = (k?: string) => {
    const c = cards.find((x) => x.cardKey.toLowerCase() === k?.toLowerCase());
    return c ? `${c.name} ${gradeLabel(c)}` : "a card";
  };
  const isMaker = address?.toLowerCase() === o.maker.toLowerCase();
  const mine = isMaker ? undefined : matchingAsset(o, assets);
  const iPay = o.topUpUsd > 0 && !o.makerPaysTopUp;

  async function accept() {
    if (!deployment || !address || !publicClient || !mine) return;
    const hash = await tx.run(async (write) => {
      const approved = await publicClient.readContract({ address: deployment.nft, abi: vaultCardNFTAbi, functionName: "isApprovedForAll", args: [address, deployment.vaultSwap] });
      if (!approved) await write({ address: deployment.nft, abi: vaultCardNFTAbi as Abi, functionName: "setApprovalForAll", args: [deployment.vaultSwap, true], label: "Approve NFT for swaps" });
      // Both sides pay the flat per-side fee; the taker also pays the top-up when the maker asked for one.
      const fee = (await publicClient.readContract({ address: deployment.vaultSwap, abi: vaultSwapAbi as Abi, functionName: "feeUsd" })) as bigint;
      await ensureAllowance(write, publicClient, deployment.usdc, address, deployment.vaultSwap, fee + (iPay ? toUsd6(o.topUpUsd) : 0n));
      return write({ address: deployment.vaultSwap, abi: vaultSwapAbi as Abi, functionName: "acceptOffer", args: [BigInt(o.id), BigInt(mine.tokenId)], label: "Swapping" });
    });
    if (hash) setDone(true);
  }

  return (
    <div className="px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          #{o.id} by {short(o.maker)} · gives {name(o.giveCardKey)} · wants {o.wantSlabId ? name(o.wantCardKey ?? wantedCardKey) : `any ${name(o.wantCardKey)}`}
        </span>
        <span className="flex items-center gap-3">
          <span className="text-neutral-400">
            {o.topUpUsd > 0 ? `${o.makerPaysTopUp ? "maker adds" : "taker adds"} ${usd(o.topUpUsd)}` : "even swap"}
          </span>
          {isMaker ? (
            <span className="text-xs text-neutral-500">your offer</span>
          ) : done ? (
            <Link href="/assets" className="text-gold underline">Swapped · see my cards</Link>
          ) : mine ? (
            <button className="btn-gold py-1.5" disabled={tx.state.status === "pending"} onClick={accept}>
              Accept{iPay ? ` · pay ${usd(o.topUpUsd)}` : ""}
            </button>
          ) : null}
        </span>
      </div>
      <TxStatus state={tx.state} />
    </div>
  );
}

export default function SwapHall() {
  const listings = useQuery({ queryKey: ["listings", "swap"], queryFn: () => api.listings({ acceptsSwap: "true" }) });
  const offers = useQuery({ queryKey: ["swap-offers"], queryFn: () => api.swapOffers() });
  const cards = useQuery({ queryKey: ["cards", "all"], queryFn: () => api.cards() });
  const { address } = useAccount();
  const assets = useQuery({ queryKey: ["assets", address], queryFn: () => api.assets(address!), enabled: !!address });

  return (
    <div className="container-page">
      <PageHeader
        title="Swap"
        sub="Trade card for card. Top up the difference in USDC."
      />

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="panel p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold"><Zap className="h-5 w-5" /></span>
          <div className="mt-3 font-semibold">Both cards in the vault</div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            <Perk icon={Zap}>Instant swap</Perk>
            <Perk icon={PackageX}>No shipping</Perk>
            <Perk icon={Receipt}>$5 fee per side</Perk>
          </div>
        </div>
        <div className="panel p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold"><ShieldCheck className="h-5 w-5" /></span>
          <div className="mt-3 flex items-center gap-1.5 font-semibold">
            One or both cards still physical
            <InfoTip>Whoever fails to ship compensates the other side from their deposit.</InfoTip>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            <Perk icon={Lock}>Both lock a deposit</Perk>
            <Perk icon={Truck}>Ship to the vault</Perk>
            <Perk icon={ScanSearch}>Checked, then swapped</Perk>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <Link href="/swap/new" className="btn-gold">
          <ArrowLeftRight className="h-4 w-4" /> Propose a swap
        </Link>
      </div>

      {(offers.data?.length ?? 0) > 0 && (
        <Section title="Open vault swap offers">
          <div className="panel divide-y divide-ink-700">
            {offers.data!.map((o) => (
              <VaultOfferRow
                key={o.id}
                o={o}
                cards={cards.data ?? []}
                assets={assets.data}
                // Offers for one specific slab carry only its id; the card type comes from that slab's listing.
                wantedCardKey={listings.data?.find((l) => l.slabId.toLowerCase() === o.wantSlabId?.toLowerCase())?.cardKey}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Cards open to swaps">
        {listings.isLoading ? (
          <Spinner />
        ) : (listings.data ?? []).length === 0 ? (
          <Empty title="No cards are marked open to swaps yet" />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {listings.data!.map((l) => (
              <ListingTile key={l.id} l={l} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
