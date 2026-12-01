import type { FastifyRequest } from "fastify";
import { keccak256, recoverMessageAddress, toBytes, type Address, type Hex } from "viem";

/**
 * Wallet-signed requests for writes. The client signs (personal_sign):
 *
 *   VaultChain API
 *   <METHOD> <path>
 *   <unix seconds>
 *   <keccak256 of the raw JSON body, or 0x0 for none>
 *
 * and sends x-vc-address, x-vc-timestamp, x-vc-signature. Valid for 5 minutes.
 * apps/web builds the same string in lib/api.ts (signedRequestMessage).
 */
export function signedRequestMessage(method: string, path: string, timestamp: string, body: string | undefined) {
  const bodyHash = body ? keccak256(toBytes(body)) : "0x0";
  return `VaultChain API\n${method.toUpperCase()} ${path}\n${timestamp}\n${bodyHash}`;
}

export class AuthError extends Error {
  statusCode = 401;
}

export async function requireSigner(req: FastifyRequest): Promise<Address> {
  const address = req.headers["x-vc-address"] as string | undefined;
  const timestamp = req.headers["x-vc-timestamp"] as string | undefined;
  const signature = req.headers["x-vc-signature"] as Hex | undefined;
  if (!address || !timestamp || !signature) throw new AuthError("Missing wallet signature headers");
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) throw new AuthError("Signature expired");
  const path = req.url.split("?")[0]!;
  const raw = (req as FastifyRequest & { rawBody?: string }).rawBody || undefined;
  const recovered = await recoverMessageAddress({ message: signedRequestMessage(req.method, path, timestamp, raw), signature });
  if (recovered.toLowerCase() !== address.toLowerCase()) throw new AuthError("Signature does not match address");
  return recovered;
}

const vaultAdmins = () =>
  (process.env.VAULT_ADMINS ?? "")
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);

export async function requireVaultAdmin(req: FastifyRequest): Promise<Address> {
  const a = await requireSigner(req);
  if (!vaultAdmins().includes(a.toLowerCase())) {
    const e = new AuthError("Not a vault operator");
    e.statusCode = 403;
    throw e;
  }
  return a;
}

// ------------------------------------------------------------------ operations admins (highest off-chain privilege)

const opsAdmins = () =>
  (process.env.OPS_ADMINS ?? "")
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);

/** Signatures already used for /admin requests, kept until they expire (one-time use). */
const usedAdminSigs = new Map<string, number>();
const ADMIN_SIG_TTL = 60;

/**
 * Operations back office. Stricter than the vault operator check:
 * - its own allowlist, OPS_ADMINS (vault operators are not included; empty = /admin is closed to everyone);
 * - every request is signed, reads included;
 * - signatures are valid for 60 seconds instead of 5 minutes, and each one works once.
 */
export async function requireOpsAdmin(req: FastifyRequest): Promise<Address> {
  const admins = opsAdmins();
  if (!admins.length) {
    const e = new AuthError("Operations back office is not enabled");
    e.statusCode = 403;
    throw e;
  }
  const timestamp = req.headers["x-vc-timestamp"] as string | undefined;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > ADMIN_SIG_TTL) throw new AuthError("Signature expired");
  const a = await requireSigner(req);
  if (!admins.includes(a.toLowerCase())) {
    const e = new AuthError("Not an operations admin");
    e.statusCode = 403;
    throw e;
  }
  const sig = String(req.headers["x-vc-signature"]).toLowerCase();
  const now = Date.now() / 1000;
  for (const [k, exp] of usedAdminSigs) if (exp < now) usedAdminSigs.delete(k);
  if (usedAdminSigs.has(sig)) throw new AuthError("Signature already used");
  usedAdminSigs.set(sig, now + ADMIN_SIG_TTL * 2);
  return a;
}

/**
 * Card catalogue edits: operations admins (with their stricter one-time signatures) or vault
 * operators, who meet new card types first at intake.
 */
export async function requireCatalogueAdmin(req: FastifyRequest): Promise<Address> {
  const claimed = String(req.headers["x-vc-address"] ?? "").toLowerCase();
  if (claimed && opsAdmins().includes(claimed)) return requireOpsAdmin(req);
  return requireVaultAdmin(req);
}
