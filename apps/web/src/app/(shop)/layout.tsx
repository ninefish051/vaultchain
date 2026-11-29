import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileTabBar } from "@/components/MobileTabBar";

/** Storefront chrome. The footer stays at the bottom of the window on short pages. */
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      {/* phones: leave room for the bottom tab bar (+ page action bar) */}
      <main className="flex-1 pb-44 md:pb-24">{children}</main>
      <Footer />
      <MobileTabBar />
    </div>
  );
}
