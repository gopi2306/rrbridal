import { useCallback, useEffect, useRef, useState } from "react";
import { ProductCard } from "@/components/product/ProductCard";
import { FadeIn } from "@/components/ui/FadeIn";
import { ShopHeading } from "@/components/home/ShopHeading";
import { useHomeProducts } from "@/components/home/useHomeProducts";

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={dir === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

/** Swipeable, scroll-snapping row of top reorders. */
export function BestsellersRail() {
  const { bestsellers } = useHomeProducts();
  const railRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const sync = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setEdge({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener("resize", sync, { passive: true });
    return () => window.removeEventListener("resize", sync);
  }, [sync, bestsellers.length]);

  const scrollBy = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  if (bestsellers.length === 0) return null;

  return (
    <section className="py-14 md:py-20">
      <div className="mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            <ShopHeading
              eyebrow="Reorder favourites"
              title="Bestsellers"
              subtitle="What boutique owners keep restocking."
            />
          </div>
          <div className="hidden shrink-0 gap-2 sm:flex">
            {(["left", "right"] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => scrollBy(dir === "left" ? -1 : 1)}
                disabled={dir === "left" ? edge.start : edge.end}
                aria-label={dir === "left" ? "Scroll left" : "Scroll right"}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white disabled:opacity-30"
              >
                <Arrow dir={dir} />
              </button>
            ))}
          </div>
        </div>

        <FadeIn className="mt-8 md:mt-10">
          <div
            ref={railRef}
            onScroll={sync}
            data-cursor="drag"
            className="hide-scrollbar -mx-margin-mobile flex snap-x snap-mandatory scroll-px-margin-mobile gap-4 overflow-x-auto scroll-smooth px-margin-mobile pb-2 md:-mx-margin-desktop md:scroll-px-margin-desktop md:gap-6 md:px-margin-desktop"
          >
            {bestsellers.map((product, i) => (
              <div
                key={product.id}
                className="w-[62%] shrink-0 snap-start sm:w-[38%] md:w-[28%] lg:w-[22%] xl:w-[20%]"
              >
                <ProductCard product={product} badge={i < 3 ? `Top ${i + 1}` : undefined} />
              </div>
            ))}
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
