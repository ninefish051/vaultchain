import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_CARDS } from "@vaultchain/shared";
import { parseProduct, productMatches } from "../src/collectors/priceChartingWeb";

const charizard10 = DEMO_CARDS.find((c) => c.name === "Charizard" && c.setName === "Base Set" && c.grade === "10")!;
const charizard9 = DEMO_CARDS.find((c) => c.name === "Charizard" && c.setName === "Base Set" && c.grade === "9")!;
const page = readFileSync(new URL("./fixtures/pc-charizard-4.html", import.meta.url), "utf8");
const url = "https://www.pricecharting.com/game/pokemon-base-set/charizard-4";

describe("PriceCharting product page", () => {
  it("keeps PSA 10 sales and the PSA 10 value", () => {
    const s = parseProduct(charizard10, page, url, new Date("2026-12-01T00:00:00Z"));
    const sold = s.filter((x) => x.kind === "sold");
    expect(sold.length).toBeGreaterThan(0);
    for (const x of sold) {
      expect(x.title).toMatch(/PSA/);
      expect(x.priceUsd).toBeGreaterThan(1000);
    }
    expect(s.find((x) => x.kind === "reference")?.priceUsd).toBe(32600);
  });

  it("does not take PSA 10 sales for a PSA 9 card", () => {
    expect(parseProduct(charizard9, page, url).filter((x) => x.kind === "sold")).toHaveLength(0);
  });
});

describe("product matching", () => {
  it("needs the set, the number and no unwanted [variant]", () => {
    expect(productMatches(charizard10, "Charizard #4", "Pokemon Base Set")).toBe(true);
    expect(productMatches(charizard10, "Charizard #4", "Pokemon 30th Celebration")).toBe(false);
    expect(productMatches(charizard10, "Charizard [1st Edition] #4", "Pokemon Base Set")).toBe(false);
    expect(productMatches(charizard10, "Charizard #44", "Pokemon Base Set")).toBe(false);
  });
});

describe("sanity bound", () => {
  it("drops a sale far from PriceCharting's own value", () => {
    const html = `<tr id="goldin-x1"><td class="date">2026-11-30</td><td class="title">1999 Pokemon Base Set Holo #4 Charizard - PSA GEM MT 10 [Goldin]</td><td class="numeric"><span class="js-price">$250,000.00</span></td></tr>
<tr id="ebay-2"><td class="date">2026-11-29</td><td class="title">Charizard #4 Base Set PSA 10</td><td class="numeric"><span class="js-price">$31,000.00</span></td></tr>
<td>PSA 10</td><td class="price js-price">$32,600.00</td>`;
    const s = parseProduct(charizard10, html, url, new Date("2026-12-01T00:00:00Z"));
    expect(s.map((x) => x.priceUsd).sort((a, b) => a - b)).toEqual([31000, 32600]);
  });
});
