import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ProductCard } from "@/components/product/ProductCard";
import { ShopHeading } from "@/components/home/ShopHeading";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

/** Tabbed product browser — pick a category pill, see its styles instantly. */
export function ShopByCategoryTabs() {
  const { categories, productsByCategory } = useHomeProducts();
  const reduced = usePrefersReducedMotion();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  if (categories.length === 0) return null;

  const active = categories.find((c) => c.key === activeKey) ?? categories[0];
  const items = productsByCategory[active.key] ?? [];

  return (
    <section className="bg-canvas-warm px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto max-w-container-max">
        <ShopHeading
          eyebrow="Shop by style"
          title="Find your category"
          subtitle="Tap a collection to preview its latest styles."
          href={`/${active.key}`}
          linkLabel={`Shop all ${active.name}`}
        />

        <div
          role="tablist"
          aria-label="Collections"
          className="hide-scrollbar -mx-margin-mobile mt-8 flex gap-2.5 overflow-x-auto px-margin-mobile pb-1 md:mx-0 md:px-0"
        >
          {categories.map((category) => {
            const selected = category.key === active.key;
            return (
              <button
                key={category.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveKey(category.key)}
                className={`shrink-0 rounded-full border px-5 py-2.5 text-[13px] font-medium transition-all ${
                  selected
                    ? "border-ink bg-ink text-white shadow-md"
                    : "border-outline bg-white text-ink-muted hover:border-ink hover:text-ink"
                }`}
              >
                {category.name}
                <span className={`ml-2 text-[11px] ${selected ? "text-white/60" : "text-ink-faint"}`}>
                  {category.productCount}
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={active.key}
            role="tabpanel"
            className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10"
            initial={reduced ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            {items.map((product) => (
              <ProductCard key={product.id} product={product} eyebrow={active.name} />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
