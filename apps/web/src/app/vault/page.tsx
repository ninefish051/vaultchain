import { redirect } from "next/navigation";

/** Vault operations live in the back office (/admin, Vault tab). Kept so the old entry keeps working. */
export default function VaultRedirect() {
  redirect("/admin?tab=vault");
}
