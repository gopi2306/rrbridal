import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { useAccess } from "@/context/AccessContext";
import { useCatalog } from "@/context/CatalogContext";
import { getProductGallery } from "@/lib/images";
import { getRelatedProducts } from "@/lib/data";
import { productPath } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { ProductPrice } from "@/components/ui/ProductPrice";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { formatMinOrderLabel, isProductOrderable } from "@/lib/quantity";
import type { Product } from "@/types";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Full-screen sticky piece-of-the-week: page scroll advances related products while the card stays fixed. */
export function SpotlightPiece() {
  const { spotlight, premium } = useHomeProducts();
  const { products } = useCatalog();
  const { pricesVisible } = useAccess();
  const reduced = usePrefersReducedMotion();

  const pool = useMemo(() => {
    if (!spotlight) return [] as Product[];
    const related = getRelatedProducts(spotlight, 8, products);
    const extras = premium.filter((item) => item.id !== spotlight.id);
    const seen = new Set<string>([spotlight.id]);
    const list = [spotlight];
    for (const item of [...related, ...extras]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      list.push(item);
      if (list.length >= 8) break;
    }
    return list;
  }, [spotlight, premium, products]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lockScrollSync = useRef(false);
  const reducedRef = useRef(reduced);
  const activeIndexRef = useRef(activeIndex);

  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    setImageIndex(0);
  }, [activeIndex]);

  const active = pool[activeIndex] ?? pool[0];

  const scrollRailTo = (productId: string) => {
    const node = itemRefs.current.get(productId);
    node?.scrollIntoView({
      behavior: reducedRef.current ? "auto" : "smooth",
      inline: "center",
      block: "nearest",
    });
  };

  const updateScrollEdges = () => {
    const root = railRef.current;
    if (!root) return;
    setCanPrev(root.scrollLeft > 4);
    setCanNext(root.scrollLeft + root.clientWidth < root.scrollWidth - 4);
  };

  // Map page scroll through this section onto the active related product.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || pool.length < 1) return;

    const onScroll = () => {
      if (lockScrollSync.current) return;
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, section.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / travel));
      const nextIndex = Math.min(pool.length - 1, Math.round(progress * (pool.length - 1)));
      if (nextIndex === activeIndexRef.current) return;
      setActiveIndex(nextIndex);
      const next = pool[nextIndex];
      if (!next) return;
      const node = itemRefs.current.get(next.id);
      node?.scrollIntoView({
        behavior: reducedRef.current ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pool]);

  useEffect(() => {
    const root = railRef.current;
    if (!root) return;
    updateScrollEdges();
    root.addEventListener("scroll", updateScrollEdges, { passive: true });
    window.addEventListener("resize", updateScrollEdges);
    return () => {
      root.removeEventListener("scroll", updateScrollEdges);
      window.removeEventListener("resize", updateScrollEdges);
    };
  }, [pool]);

  if (!active) return null;

  const gallery = getProductGallery(active);
  const hero = gallery[Math.min(imageIndex, gallery.length - 1)] ?? gallery[0];
  const available = isProductOrderable(active);
  // One viewport for the pinned card, plus a short scroll step per extra product.
  const scrollSteps = Math.max(1, 1 + (pool.length - 1) * 0.65);

  const jumpToIndex = (index: number) => {
    const nextIndex = Math.min(pool.length - 1, Math.max(0, index));
    const next = pool[nextIndex];
    if (!next) return;
    setActiveIndex(nextIndex);
    scrollRailTo(next.id);

    const section = sectionRef.current;
    if (!section || pool.length < 2) return;
    lockScrollSync.current = true;
    const travel = Math.max(1, section.offsetHeight - window.innerHeight);
    const top = section.offsetTop + (nextIndex / (pool.length - 1)) * travel;
    window.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
    window.setTimeout(() => {
      lockScrollSync.current = false;
    }, reduced ? 50 : 450);
  };

  return (
    <section
      ref={sectionRef}
      className="relative"
      style={{ height: `${scrollSteps * 100}vh` }}
    >
      <div className="sticky top-[var(--header-height,4.25rem)] z-[1] flex h-[calc(100dvh-var(--header-height,4.25rem))] items-stretch px-margin-mobile py-3 md:px-margin-desktop md:py-4">
        <motion.div
          className="mx-auto grid h-full w-full max-w-container-max overflow-hidden rounded-[1.25rem] bg-canvas-warm sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
          initial={reduced ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <div className="relative isolate min-h-0 bg-white sm:border-r sm:border-outline/60">
            <div
              className="group/zoom relative h-full min-h-[240px] cursor-zoom-in overflow-hidden"
              onMouseMove={(event) => {
                if (reduced) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const x = ((event.clientX - rect.left) / rect.width) * 100;
                const y = ((event.clientY - rect.top) / rect.height) * 100;
                event.currentTarget.style.setProperty("--zoom-x", `${x}%`);
                event.currentTarget.style.setProperty("--zoom-y", `${y}%`);
              }}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${active.id}-${hero}`}
                  className="absolute inset-0"
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={reduced ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  <img
                    src={hero}
                    alt={active.name}
                    loading="lazy"
                    draggable={false}
                    className="h-full w-full object-cover object-top transition-transform duration-300 ease-out will-change-transform group-hover/zoom:scale-[1.75]"
                    style={{ transformOrigin: "var(--zoom-x, 50%) var(--zoom-y, 50%)" }}
                  />
                </motion.div>
              </AnimatePresence>

              {gallery.length > 1 && (
                <div className="absolute bottom-3 right-3 z-[2] flex flex-col gap-1.5">
                  {gallery.slice(0, 4).map((src, index) => (
                    <button
                      key={`${src}-${index}`}
                      type="button"
                      onClick={() => setImageIndex(index)}
                      aria-label={`Show image ${index + 1}`}
                      aria-current={imageIndex === index}
                      className={`h-12 w-9 overflow-hidden rounded-md bg-white shadow-sm ring-1 transition ${
                        imageIndex === index ? "ring-2 ring-ink" : "ring-ink/15 opacity-90 hover:opacity-100"
                      }`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
                    </button>
                  ))}
                </div>
              )}

              <span className="label-caps absolute left-3 top-3 z-[3] rounded-full bg-white px-2.5 py-1 text-[9px] text-ink shadow-sm ring-1 ring-ink/10">
                Piece of the week
              </span>
              {!available && (
                <span className="label-caps absolute right-3 top-3 z-[3] rounded-full bg-ink px-2.5 py-1 text-[9px] text-white">
                  Sold out
                </span>
              )}
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-col px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex flex-1 flex-col justify-center gap-2.5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active.id}
                  className="space-y-2.5"
                  initial={reduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  <p className="label-caps text-[10px] text-brand">{active.category.name}</p>
                  <h2 className="font-accent text-[clamp(1.35rem,2.4vw,2rem)] font-medium italic leading-[1.15] tracking-tight text-ink line-clamp-2">
                    {titleCase(active.name)}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                    {active.sku && (
                      <p>
                        <span className="label-caps mr-1.5 text-[9px] text-ink-faint">SKU</span>
                        {active.sku}
                      </p>
                    )}
                    <p className="label-caps text-[9px] text-ink-faint">{formatMinOrderLabel(active)}</p>
                  </div>
                  <ProductPrice item={active} visible={pricesVisible} size="md" />
                </motion.div>
              </AnimatePresence>

              <div className="flex flex-wrap gap-2 pt-0.5">
                <Link
                  to={productPath(active)}
                  className="label-caps inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-[10px] text-white transition-colors hover:bg-brand"
                >
                  View this piece
                  <span aria-hidden>→</span>
                </Link>
                <Link
                  to={`/${active.category.key}`}
                  className="label-caps inline-flex items-center rounded-full border border-outline bg-white px-4 py-2.5 text-[10px] text-ink transition-colors hover:border-brand hover:text-brand"
                >
                  More in {active.category.name}
                </Link>
              </div>
            </div>

            {pool.length > 1 && (
              <div className="mt-4 border-t border-outline/70 pt-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <p className="label-caps text-[9px] text-ink-faint">More related</p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] tabular-nums text-ink-faint">
                      {activeIndex + 1}/{pool.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpToIndex(activeIndex - 1)}
                      disabled={activeIndex === 0}
                      aria-label="Previous related product"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-ink shadow-sm ring-1 ring-ink/10 transition enabled:hover:bg-ink enabled:hover:text-white disabled:opacity-35"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToIndex(activeIndex + 1)}
                      disabled={activeIndex >= pool.length - 1}
                      aria-label="Next related product"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-ink shadow-sm ring-1 ring-ink/10 transition enabled:hover:bg-ink enabled:hover:text-white disabled:opacity-35"
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <div
                    className={`pointer-events-none absolute inset-y-0 left-0 z-[1] w-8 bg-gradient-to-r from-canvas-warm to-transparent transition-opacity ${
                      canPrev ? "opacity-100" : "opacity-0"
                    }`}
                    aria-hidden
                  />
                  <div
                    className={`pointer-events-none absolute inset-y-0 right-0 z-[1] w-8 bg-gradient-to-l from-canvas-warm to-transparent transition-opacity ${
                      canNext ? "opacity-100" : "opacity-0"
                    }`}
                    aria-hidden
                  />

                  <div
                    ref={railRef}
                    className="hide-scrollbar flex gap-2.5 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-1"
                  >
                    {pool.map((item, index) => {
                      const thumb = getProductGallery(item)[0];
                      const selected = item.id === active.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-product-id={item.id}
                          ref={(node) => {
                            if (node) itemRefs.current.set(item.id, node);
                            else itemRefs.current.delete(item.id);
                          }}
                          onClick={() => jumpToIndex(index)}
                          className={`flex w-[104px] shrink-0 snap-center flex-col gap-1 rounded-lg p-1 text-left transition ${
                            selected
                              ? "bg-white shadow-sm ring-1 ring-ink/15"
                              : "bg-transparent hover:bg-white/70"
                          }`}
                        >
                          <span className="aspect-[3/4] w-full overflow-hidden rounded-md">
                            <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                          </span>
                          <span className="line-clamp-2 px-0.5 text-[9px] font-medium leading-snug text-ink">
                            {titleCase(item.name)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-center gap-1.5">
                  {pool.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={`Go to related product ${index + 1}`}
                      onClick={() => jumpToIndex(index)}
                      className={`h-1.5 rounded-full transition-all ${
                        item.id === active.id ? "w-4 bg-brand" : "w-1.5 bg-ink/20 hover:bg-ink/40"
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
