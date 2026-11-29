import Link from "next/link";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

/** Unknown URLs render outside the route groups, so this page brings its own storefront chrome. */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="container-page flex-1 py-24 text-center">
        <div className="text-5xl font-bold text-gold">404</div>
        <p className="mt-3 text-neutral-400">This page does not exist.</p>
        <Link href="/" className="btn-gold mt-6 inline-flex">Back to VaultChain</Link>
      </main>
      <Footer />
    </div>
  );
}
