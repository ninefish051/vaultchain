const bool = (v: string | undefined, d = false) => (v === undefined ? d : ["1", "true", "yes"].includes(v.toLowerCase()));

export const config = {
  intervalMinutes: Number(process.env.INDEXER_INTERVAL_MINUTES ?? 60),
  ebay: {
    clientId: process.env.EBAY_CLIENT_ID,
    clientSecret: process.env.EBAY_CLIENT_SECRET,
    marketplace: process.env.EBAY_MARKETPLACE ?? "EBAY_US",
  },
  priceChartingToken: process.env.PRICECHARTING_TOKEN,
  /** PriceCharting product pages: completed sales per grade. Public pages allowed by robots.txt; low frequency. */
  priceChartingWeb: {
    enabled: bool(process.env.ENABLE_PRICECHARTING_WEB, true),
    hours: Number(process.env.PRICECHARTING_WEB_HOURS ?? 12),
    delayMs: Number(process.env.PRICECHARTING_WEB_DELAY_MS ?? 5000),
    userAgent: process.env.PRICE_BOT_USER_AGENT ?? "VaultChainPriceBot/0.1 (+https://vaultchain.asia)",
  },
  /** Seed synthetic samples for cards with no real data (demo / hackathon). */
  demoFallback: bool(process.env.DEMO_FALLBACK, true),
};
