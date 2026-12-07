import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ProductCard } from "@/components/product/ProductCard";
import { FadeIn } from "@/components/ui/FadeIn";
import { useCatalog } from "@/context/CatalogContext";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { getCategoryImage } from "@/lib/data";
import { titleCase } from "@/lib/format";

const VISIBLE_DESKTOP = 5;
const AUTO_SCROLL_PX = 1.1;
const AUTO_FRAME_MS = 16;

/** Compact category browser — pick a collection, preview a few styles. */
export function ShopByCategoryTabs() {
  const { products } = useCatalog();
  const { categories } = useHomeProducts();
  const reduced = usePrefersReducedMotion();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  const availableCategories = useMemo(
    () =>
      categories.filter((category) => {
        if (category.productCount <= 0) return false;
        return products.some((item) => item.category.key === category.key);
      }),
    [categories, products],
  );

  const active =
    availableCategories.find((c) => c.key === activeKey) ?? availableCategories[0] ?? null;

  const items = useMemo(() => {
    if (!active) return [];
    return products.filter((item) => item.category.key === active.key);
  }, [active, products]);

  const shouldAutoScroll = !reduced && items.length > VISIBLE_DESKTOP;

  useEffect(() => {
    if (!shouldAutoScroll || paused) return;
    const rail = railRef.current;
    if (!rail) return;

    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const elapsed = now - last;
      last = now;
      if (elapsed > 0) {
        const max = rail.scrollWidth - rail.clientWidth;
        if (max > 4) {
          const next = rail.scrollLeft + AUTO_SCROLL_PX * (elapsed / AUTO_FRAME_MS);
          rail.scrollLeft = next >= max - 1 ? 0 : next;
        }
      }
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [shouldAutoScroll, paused, active?.key, items.length]);

  useEffect(() => {
    const rail = railRef.current;
    if (rail) rail.scrollLeft = 0;
  }, [active?.key]);

  if (!active || availableCategories.length === 0) return null;

  return (
    <section className="border-y border-outline/40 bg-white px-margin-mobile py-12 md:px-margin-desktop md:py-16">
      <div className="mx-auto max-w-container-max">
        <FadeIn className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-lg">
            <p className="label-caps text-brand">Shop by style</p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
              Find your category
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Tap a collection to preview its latest styles.
            </p>
          </div>
          <Link
            to={`/${active.key}`}
            className="label-caps group inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-brand px-5 py-3 text-[11px] text-white transition hover:bg-brand/90"
          >
            Shop all {active.name}
            <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </Link>
        </FadeIn>

        <div
          role="tablist"
          aria-label="Collections"
          className="hide-scrollbar -mx-margin-mobile mt-7 flex gap-3 overflow-x-auto px-margin-mobile pb-1 md:mx-0 md:gap-4 md:px-0"
        >
          {availableCategories.map((category, index) => {
            const selected = category.key === active.key;
            const cover = getCategoryImage(category.key || category.name, index);

            return (
              <button
                key={category.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveKey(category.key)}
                className={`group relative h-[5.75rem] w-[13.5rem] shrink-0 overflow-visible text-left transition duration-300 sm:h-[6.5rem] sm:w-[15.5rem] ${
                  selected ? "scale-[1.02]" : "hover:-translate-y-0.5"
                }`}
              >
                <img
                  src={cover}
                  alt={titleCase(category.name)}
                  loading="lazy"
                  className={`h-full w-full object-contain object-center drop-shadow-sm transition duration-500 group-hover:scale-[1.03] ${
                    selected ? "drop-shadow-md" : ""
                  }`}
                />
                <span className="sr-only">
                  {titleCase(category.name)}, {category.productCount} styles
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={active.key}
            role="tabpanel"
            className="mt-6"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            {items.length > 0 ? (
              <div
                ref={railRef}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onPointerDown={() => setPaused(true)}
                onPointerUp={() => setPaused(false)}
                className="hide-scrollbar -mx-margin-mobile flex gap-3 overflow-x-auto px-margin-mobile pb-1 md:mx-0 md:gap-4 md:px-0"
              >
                {items.map((product) => (
                  <div
                    key={product.id}
                    className="w-[46%] shrink-0 sm:w-[30%] md:w-[23%] lg:w-[18.5%]"
                  >
                    <ProductCard
                      product={product}
                      eyebrow={active.name}
                      variant="catalog"
                      nameOverlay
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-ink/15 bg-canvas-warm/50 px-6 py-12 text-center">
                <p className="font-display text-xl text-ink">No products in this collection yet</p>
                <p className="mt-2 text-sm text-ink-muted">
                  Published styles for {active.name} will appear here once they are live.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
