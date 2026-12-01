"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, darkTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider, useConfig } from "wagmi";
import { reconnect } from "wagmi/actions";
import { DEFAULT_CHAIN_ID, wagmiConfig } from "@/lib/wagmi";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }));
  return (
    // wagmi's own reconnect-on-load tries every connector in turn and waits on each. WalletConnect's
    // provider can hang there (relay "Connection interrupted while trying to subscribe"), which leaves
    // the app "reconnecting" forever: the header shows Connect and wallet buttons stay disabled while
    // the address is already known. Reconnect only the connector used last instead.
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <ReconnectLastWallet />
      <QueryClientProvider client={queryClient}>
        {/* initialChain: connecting asks the wallet for the testnet instead of whatever chain it was last on. */}
        <RainbowKitProvider
          initialChain={DEFAULT_CHAIN_ID}
          theme={darkTheme({ accentColor: "#E8B84A", accentColorForeground: "#0B0B0C", borderRadius: "medium" })}
        >
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

function ReconnectLastWallet() {
  const config = useConfig();
  useEffect(() => {
    let cancelled = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      const recent = await config.storage?.getItem("recentConnectorId");
      if (!recent) return;
      // Wait for wagmi to rehydrate and register EIP-6963 wallets (e.g. "io.metamask"); that runs in
      // WagmiProvider's own mount effect, after this child effect.
      for (let i = 0; i < 30 && !cancelled; i++) {
        await sleep(100);
        const connector = config.connectors.find((c) => c.id === recent);
        if (connector) {
          await reconnect(config, { connectors: [connector] });
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [config]);
  return null;
}
