import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ProductCard } from "@/components/product/ProductCard";
import { ShopHeading } from "@/components/home/ShopHeading";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { Product } from "@/types";

function ProductSlide({
  product,
  badge,
  reduced,
}: {
  product: Product;
  badge?: string;
  reduced: boolean;
}) {
  return (
    <motion.div
      className="w-[11.5rem] shrink-0 sm:w-[13.5rem] md:w-[15rem] lg:w-[16.5rem] xl:w-[17.5rem]"
      whileHover={reduced ? undefined : { y: -10 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
    >
      <ProductCard
        product={product}
        variant="catalog"
        badge={badge}
        className="[&_h3]:text-sm [&_h3]:leading-snug"
      />
    </motion.div>
  );
}

function ProductRow({
  items,
  reduced,
  ariaHidden,
}: {
  items: Product[];
  reduced: boolean;
  ariaHidden?: boolean;
}) {
  return (
    <div
      className="flex shrink-0 gap-4 pr-4 sm:gap-5 sm:pr-5"
      aria-hidden={ariaHidden || undefined}
    >
      {items.map((product, i) => (
        <ProductSlide
          key={`${product.id}-${ariaHidden ? "dup" : "main"}`}
          product={product}
          badge={i < 4 ? "New" : undefined}
          reduced={reduced}
        />
      ))}
    </div>
  );
}

/** Single-row auto-scrolling new arrivals; contained to page body width. */
export function NewArrivalsGrid() {
  const { newArrivals } = useHomeProducts();
  const reduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  const items = useMemo(() => newArrivals, [newArrivals]);

  if (items.length === 0) return null;

  return (
    <section className="px-margin-mobile py-12 md:px-margin-desktop md:py-16">
      <div className="mx-auto max-w-container-max">
        <ShopHeading
          eyebrow="Just in"
          title="New arrivals"
          subtitle="Fresh styles added to the catalogue this week."
          href="/half-saree"
          linkLabel="Shop all"
        />

        <div
          className={`relative mt-7 overflow-hidden pb-4 pt-2 md:mt-9 ${
            reduced ? "overflow-x-auto hide-scrollbar" : ""
          }`}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <div
            className={`flex w-max ${reduced ? "" : "animate-new-arrivals-marquee"}`}
            style={reduced ? undefined : { animationPlayState: paused ? "paused" : "running" }}
          >
            <ProductRow items={items} reduced={reduced} />
            {!reduced && <ProductRow items={items} reduced={reduced} ariaHidden />}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes new-arrivals-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .animate-new-arrivals-marquee {
          animation: new-arrivals-marquee 40s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-new-arrivals-marquee {
            animation: none;
          }
        }
      `}</style>
    </section>
  );
}
