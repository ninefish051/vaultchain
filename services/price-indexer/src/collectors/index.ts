import { demo } from "./demo";
import { ebayBrowse } from "./ebayBrowse";
import { priceCharting } from "./priceCharting";
import { priceChartingWeb } from "./priceChartingWeb";
import type { Collector } from "./types";

/**
 * Real sources. eBay search pages are not scraped (robots.txt disallows them, and eBay and
 * Carousell both answer automated browsers with 403 / a bot check).
 */
export const REAL_COLLECTORS: Collector[] = [priceChartingWeb, ebayBrowse, priceCharting];
export { demo, priceChartingWeb };
export type { Collector, TrackedCard } from "./types";
