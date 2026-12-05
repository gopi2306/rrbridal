import { Link } from "react-router-dom";
import { useSiteContent } from "@/context/SiteContentContext";
import { useAccess } from "@/context/AccessContext";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { ShopHeading } from "@/components/home/ShopHeading";
import { Stagger, StaggerItem } from "@/components/ui/FadeIn";
import { getProductImage } from "@/lib/images";
import { productPath } from "@/lib/api";
import { formatPrice } from "@/lib/data";
import { titleCase } from "@/lib/format";
import type { Product } from "@/types";

function MosaicTile({
  product,
  large = false,
  showPrice,
}: {
  product: Product;
  large?: boolean;
  showPrice: boolean;
}) {
  return (
    <Link
      to={productPath(product)}
      className={`group relative block overflow-hidden rounded-3xl bg-surface-high ${
        large ? "aspect-[4/5] sm:aspect-[16/11] lg:aspect-auto lg:h-full" : "aspect-[3/4]"
      }`}
    >
      <img
        src={getProductImage(product)}
        alt={product.name}
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.1s] ease-out group-hover:scale-[1.06]"
      />
      <div className="absolute inset-0 bg-linear-to-t from-obsidian/75 via-transparent to-transparent opacity-90 transition-opacity group-hover:opacity-100" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white sm:p-5">
        <div className="min-w-0">
          <p className={`line-clamp-2 font-medium leading-snug ${large ? "text-xl sm:text-2xl" : "text-sm sm:text-[15px]"}`}>
            {titleCase(product.name)}
          </p>
          <p className="mt-1 text-xs text-white/75 sm:text-sm">
            {showPrice ? formatPrice(product.price) : product.category.name}
          </p>
        </div>
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 translate-y-1 items-center justify-center rounded-full bg-white text-ink opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100"
        >
          →
        </span>
      </div>
    </Link>
  );
}

/** Editorial 1-big + 4-small mosaic for premium & occasion wear. */
export function PremiumMosaic() {
  const { premium } = useHomeProducts();
  const { premium: copy } = useSiteContent();
  const { pricesVisible } = useAccess();

  if (premium.length < 3) return null;
  const [lead, ...rest] = premium;

  return (
    <section className="px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto max-w-container-max">
        <ShopHeading
          eyebrow={copy.eyebrow}
          title={`${copy.titleLead} ${copy.titleAccent}`.trim()}
          subtitle={copy.subtitle}
          href={copy.ctaHref || "/premium"}
          linkLabel={copy.ctaLabel || "Shop premium"}
        />
        <Stagger className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:mt-10 lg:grid-cols-4 lg:grid-rows-2 lg:gap-5">
          <StaggerItem className="col-span-2 row-span-2">
            <MosaicTile product={lead} large showPrice={pricesVisible} />
          </StaggerItem>
          {rest.slice(0, 4).map((product) => (
            <StaggerItem key={product.id}>
              <MosaicTile product={product} showPrice={pricesVisible} />
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
