/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  transpilePackages: ["@vaultchain/shared"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.pokemontcg.io" }],
  },
  webpack: (config, { isServer }) => {
    // @coinbase/cdp-sdk (pulled in by the Base Account connector) lazily imports optional x402
    // packages we never call; stub them out so the bundle resolves.
    config.resolve.alias = {
      ...config.resolve.alias,
      // Optional deps of wagmi connectors. Stubbed rather than marked external: the Cloudflare
      // Worker bundle (OpenNext) cannot resolve an external require at deploy time.
      "pino-pretty": false,
      lokijs: false,
      encoding: false,
      "@x402/core/client": false,
      "@x402/evm": false,
      "@x402/svm/exact/client": false,
      "@react-native-async-storage/async-storage": false, // MetaMask SDK, React Native only
    };
    if (isServer) {
      // Wallet SDKs run only in the browser: wagmi connectors load them with a dynamic import()
      // when the user connects, never during server rendering. Leaving them out of the server
      // build keeps the Cloudflare Worker under the free plan's 3 MB (gzip) limit; they were
      // ~half of it. The browser bundles are unchanged.
      config.resolve.alias = {
        ...config.resolve.alias,
        "@metamask/sdk": false,
        "@coinbase/wallet-sdk": false,
        "cbw-sdk": false,
        "@base-org/account": false,
        "@walletconnect/ethereum-provider": false,
        "@safe-global/safe-apps-provider": false,
        "@safe-global/safe-apps-sdk": false,
        porto: false,
      };
    }
    return config;
  },
};

export default nextConfig;
