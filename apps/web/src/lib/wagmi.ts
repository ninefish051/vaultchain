import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { coinbaseWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { sepolia } from "viem/chains";
import { anvil, hskMainnet, hskTestnet } from "@vaultchain/shared";

const chains =
  process.env.NEXT_PUBLIC_ENABLE_LOCAL_CHAIN === "true"
    ? ([hskTestnet, hskMainnet, sepolia, anvil] as const)
    : ([hskTestnet, hskMainnet, sepolia] as const);

// Coinbase's Smart Wallet (keys.coinbase.com, shown as "Base" in RainbowKit's default list)
// only works on chains Coinbase supports and rejects HashKey Chain (133 / 177) with
// "wallet_switchEthereumChain unsupported". Pin Coinbase to the extension / mobile app,
// which can add custom networks.
coinbaseWallet.preference = "eoaOnly";

export const wagmiConfig = getDefaultConfig({
  appName: "VaultChain",
  // `||`, not `??`: CI passes an empty string when the repo variable is not set.
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "vaultchain-dev",
  chains,
  wallets: [{ groupName: "Popular", wallets: [metaMaskWallet, coinbaseWallet, rainbowWallet, walletConnectWallet] }],
  ssr: true,
});

export const DEFAULT_CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? hskTestnet.id);
