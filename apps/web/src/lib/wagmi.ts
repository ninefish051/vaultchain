import { getDefaultConfig, type Wallet, type WalletDetailsParams } from "@rainbow-me/rainbowkit";
import { coinbaseWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { sepolia } from "viem/chains";
import { createConnector } from "wagmi";
import { injected } from "wagmi/connectors";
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

const hasMetaMaskExtension = () =>
  typeof window !== "undefined" && Boolean((window as { ethereum?: { isMetaMask?: boolean } }).ethereum?.isMetaMask);

/**
 * RainbowKit's metaMaskWallet routes through the MetaMask SDK connector even when the browser
 * extension is installed. That connector's auto-reconnect hangs after a page load (wagmi stays in
 * "reconnecting": the header shows Connect while useAccount still has the address) and a fresh
 * connect can land on another chain. With the extension present, use the injected EIP-1193
 * provider instead; keep RainbowKit's wallet (SDK / WalletConnect) for mobile and no-extension.
 */
const metaMaskInjectedFirst = (params: Parameters<typeof metaMaskWallet>[0]): Wallet => {
  const wallet = metaMaskWallet(params);
  if (!hasMetaMaskExtension()) return wallet;
  return {
    ...wallet,
    createConnector: (walletDetails: WalletDetailsParams) =>
      createConnector((config) => ({ ...injected({ target: "metaMask", shimDisconnect: true })(config), ...walletDetails })),
  };
};

export const DEFAULT_CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? hskTestnet.id);

export const wagmiConfig = getDefaultConfig({
  appName: "VaultChain",
  // `||`, not `??`: CI passes an empty string when the repo variable is not set.
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "vaultchain-dev",
  chains,
  wallets: [{ groupName: "Popular", wallets: [metaMaskInjectedFirst, coinbaseWallet, rainbowWallet, walletConnectWallet] }],
  ssr: true,
});
