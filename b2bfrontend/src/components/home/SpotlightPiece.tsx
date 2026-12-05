import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { useAccess } from "@/context/AccessContext";
import { getProductGallery } from "@/lib/images";
import { productPath } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { ProductPrice } from "@/components/ui/ProductPrice";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Single hero piece — large image beside the story, like a boutique "piece of the week". */
export function SpotlightPiece() {
  const { spotlight } = useHomeProducts();
  const { pricesVisible } = useAccess();
  const reduced = usePrefersReducedMotion();
  if (!spotlight) return null;

  const gallery = getProductGallery(spotlight);
  const specs = Object.entries(spotlight.specifications ?? {})
    .filter(([, value]) => value && String(value).trim())
    .slice(0, 4);

  return (
    <section className="px-margin-mobile py-6 md:px-margin-desktop md:py-10">
      <motion.div
        className="mx-auto grid max-w-container-max overflow-hidden rounded-[2rem] bg-canvas-warm lg:grid-cols-[1.05fr_1fr]"
        initial={reduced ? false : { opacity: 0, y: 36 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.8, ease: EASE }}
      >
        <Link
          to={productPath(spotlight)}
          className="group relative block aspect-[4/5] overflow-hidden sm:aspect-[5/4] lg:aspect-auto lg:min-h-[560px]"
          aria-label={`View ${titleCase(spotlight.name)}`}
        >
          <img
            src={gallery[0]}
            alt={spotlight.name}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.05]"
          />
          <span className="label-caps absolute left-5 top-5 rounded-full bg-white/95 px-3.5 py-2 text-[10px] text-ink shadow-sm">
            Piece of the week
          </span>
          <span className="label-caps absolute bottom-5 left-5 inline-flex items-center gap-2 rounded-full bg-ink/85 px-3.5 py-2 text-[10px] text-white backdrop-blur">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M21 12a9 9 0 1 1-3-6.7" />
              <path d="M21 4v5h-5" />
            </svg>
            360° view inside
          </span>
        </Link>

        <div className="flex flex-col justify-center gap-6 px-6 py-10 sm:px-10 md:px-14 md:py-14">
          <p className="label-caps text-brand">{spotlight.category.name}</p>
          <h2 className="font-accent text-[clamp(2.25rem,4.5vw,3.75rem)] font-medium italic leading-[1.05] tracking-tight text-ink">
            {titleCase(spotlight.name)}
          </h2>

          {specs.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-outline py-5">
              {specs.map(([label, value]) => (
                <div key={label}>
                  <dt className="label-caps text-[10px] text-ink-faint">{titleCase(label)}</dt>
                  <dd className="mt-1.5 text-sm font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          <ProductPrice item={spotlight} visible={pricesVisible} size="lg" />

          <div className="flex flex-wrap gap-3">
            <Link
              to={productPath(spotlight)}
              className="label-caps inline-flex items-center gap-2 rounded-full bg-ink px-7 py-4 text-[11px] text-white transition-colors hover:bg-brand"
            >
              View this piece
              <span aria-hidden>→</span>
            </Link>
            <Link
              to={`/${spotlight.category.key}`}
              className="label-caps inline-flex items-center rounded-full bg-brand px-7 py-4 text-[11px] text-white"
            >
              More in {spotlight.category.name}
            </Link>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
