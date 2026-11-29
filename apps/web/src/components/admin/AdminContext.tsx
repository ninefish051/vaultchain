"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Address } from "viem";
import { useAccount, useSignMessage } from "wagmi";
import { api, ApiError, type AdminOverview, type SignMessage } from "@/lib/api";

/** Data is dropped from memory after this long without a refresh. */
const AUTO_LOCK_MS = 10 * 60_000;

interface AdminState {
  address?: Address;
  sign: SignMessage;
  /** Platform data; undefined while locked. Only wallets in OPS_ADMINS can load it. */
  data?: AdminOverview;
  loading: boolean;
  error?: string;
  /** Signs a one-time message and loads everything (each signature works once, valid 60 s). */
  load: () => Promise<void>;
  lock: () => void;
}

const Ctx = createContext<AdminState | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [data, setData] = useState<AdminOverview>();
  const [loadedFor, setLoadedFor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const lock = useCallback(() => {
    setData(undefined);
    setLoadedFor(undefined);
    setError(undefined);
  }, []);

  // Drop the data when the wallet changes or disconnects, and after AUTO_LOCK_MS.
  useEffect(() => {
    if (loadedFor && loadedFor !== address) lock();
  }, [address, loadedFor, lock]);
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(lock, AUTO_LOCK_MS);
    return () => clearTimeout(t);
  }, [data, lock]);

  const load = useCallback(async () => {
    if (!address) return;
    setLoading(true);
    setError(undefined);
    try {
      setData(await api.adminOverview(address, signMessageAsync));
      setLoadedFor(address);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? "This wallet is not an operations admin. Vault operators can use Vault operations."
          : e instanceof Error
            ? e.message.split("\n")[0]
            : String(e),
      );
    } finally {
      setLoading(false);
    }
  }, [address, signMessageAsync]);

  return <Ctx.Provider value={{ address, sign: signMessageAsync, data, loading, error, load, lock }}>{children}</Ctx.Provider>;
}

export function useAdmin() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAdmin outside AdminProvider");
  return c;
}

/** For pages rendered only once unlocked (the shell shows the lock screen otherwise). */
export function useAdminData(): AdminOverview {
  const { data } = useAdmin();
  if (!data) throw new Error("admin data not loaded");
  return data;
}
