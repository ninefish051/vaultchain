import { describe, expect, it } from "vitest";
import { vaultShippingAddress } from "../src/routes";

describe("vaultShippingAddress", () => {
  it("turns literal \\n from env files into line breaks", () => {
    const v = vaultShippingAddress("VaultChain Vault\\nAttn: Intake\\n1 Example Road\\nSingapore 123456");
    expect(v.address).toBe("VaultChain Vault\nAttn: Intake\n1 Example Road\nSingapore 123456");
    expect(v.configured).toBe(true);
  });

  it("reports a template with placeholders as not configured", () => {
    const v = vaultShippingAddress("VaultChain Vault\\nAttn: Intake\\n<street>\\n<city> <postal code>\\nSingapore");
    expect(v.configured).toBe(false);
  });

  it("falls back to the demo address when unset", () => {
    expect(vaultShippingAddress(undefined).configured).toBe(false);
    expect(vaultShippingAddress("  ").configured).toBe(false);
  });
});
