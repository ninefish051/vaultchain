"use client";

import { VaultOps } from "@/components/admin/VaultOps";

export default function VaultPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Vault operations</h1>
      <VaultOps />
    </>
  );
}
