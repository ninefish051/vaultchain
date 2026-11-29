import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";

export const metadata: Metadata = { title: "Back office", robots: { index: false, follow: false } };

/** Back office: its own sidebar layout, none of the storefront header, footer or tab bar. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
