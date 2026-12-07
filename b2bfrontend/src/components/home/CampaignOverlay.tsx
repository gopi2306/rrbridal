import { useMemo, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { getCampaignBanner, getProductImage } from "@/lib/images";
import { mediaSrc } from "@/lib/media";
import { productPath } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { formatPrice } from "@/lib/data";
import { getProductShareUrl, useProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";
import { useSiteContent } from "@/context/SiteContentContext";
import { useCatalog } from "@/context/CatalogContext";
import { useAccess } from "@/context/AccessContext";
import { useShop } from "@/context/ShopContext";
import { SafeImage } from "@/components/ui/SafeImage";
import { FadeIn, Stagger, StaggerItem } from "@/components/ui/FadeIn";
import { Tooltip } from "@/components/ui/Tooltip";
import { useHomeProducts } from "@/components/home/useHomeProducts";
import { useFlyToCart } from "@/hooks/useFlyToCart";
import { hasColours, isProductOrderable } from "@/lib/quantity";
import type { Product } from "@/types";

function productsBySkus(products: Product[], skus: string[]): Product[] {
  if (!skus.length) return [];
  const bySku = new Map(products.map((item) => [item.sku.trim().toLowerCase(), item]));
  const matched: Product[] = [];
  const seen = new Set<string>();
  for (const raw of skus) {
    const key = raw.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    const hit = bySku.get(key);
    if (!hit) continue;
    seen.add(key);
    matched.push(hit);
    if (matched.length >= 4) break;
  }
  return matched;
}

function CampaignProductTile({ product }: { product: Product }) {
  const { pricesVisible } = useAccess();
  const { toggleWishlist, isInWishlist } = useShop();
  const imageRef = useRef<HTMLImageElement>(null);
  const { flyAdd, shakeKey } = useFlyToCart({ imageRef });
  const [added, setAdded] = useState(false);
  const image = getProductImage(product);
  const wished = isInWishlist(product.id);
  const available = isProductOrderable(product);
  const colourTracked = hasColours(product);
  const whatsappUrl = useProductEnquiryUrl(
    product.name,
    getProductShareUrl(productPath(product)),
    !available,
  );

  const handleQuickAdd = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (colourTracked || !available || !pricesVisible) return;
    const result = flyAdd(product);
    if (result === "added") {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  return (
    <article className="group relative h-full min-h-0 overflow-hidden rounded-2xl bg-surface-high ring-1 ring-outline/70">
      <Link to={productPath(product)} className="absolute inset-0" aria-label={titleCase(product.name)}>
        <img
          ref={imageRef}
          data-fly-image
          src={image}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
      </Link>

      <div className="absolute right-2 top-2 z-10 flex flex-col gap-1.5">
        <Tooltip label={wished ? "Remove from wishlist" : "Add to wishlist"} side="bottom">
          <button
            type="button"
            aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
            onClick={() => toggleWishlist(product.id)}
            className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition ${
              wished ? "bg-brand text-white" : "bg-white/90 text-ink hover:text-brand"
            }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill={wished ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </button>
        </Tooltip>

        {pricesVisible && available && !colourTracked && (
          <Tooltip label={added ? "Added" : "Add to cart"} side="bottom">
            <motion.button
              key={shakeKey}
              type="button"
              aria-label={added ? "Added to cart" : "Add to cart"}
              onClick={handleQuickAdd}
              animate={shakeKey > 0 ? { x: [0, -4, 4, -3, 3, 0] } : undefined}
              transition={{ duration: 0.35 }}
              className={`flex h-8 w-8 items-center justify-center rounded-full shadow-sm transition ${
                added ? "bg-brand text-white" : "bg-white/95 text-ink hover:bg-brand hover:text-white"
              }`}
            >
              {added ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
              )}
            </motion.button>
          </Tooltip>
        )}

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Enquire on WhatsApp"
          onClick={() =>
            trackWhatsAppEnquiry({
              source: "product",
              databaseKey: product.databaseKey,
              productId: product.productId,
              productName: product.name,
            })
          }
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25d366] text-white shadow-sm transition hover:bg-[#1faa54]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
            <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
          </svg>
        </a>
      </div>

      <Link
        to={productPath(product)}
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-2.5 pb-2.5 pt-10 sm:px-3 sm:pb-3"
        tabIndex={-1}
        aria-hidden
      >
        <p className="line-clamp-2 text-[11px] font-medium leading-snug text-white sm:text-xs">
          {titleCase(product.name)}
        </p>
        <p className="mt-0.5 text-xs font-semibold tabular-nums text-white/95 sm:text-sm">
          {pricesVisible ? formatPrice(product.price) : "Price on request"}
        </p>
      </Link>
    </article>
  );
}

/** Campaign banner paired with a matching-height 2×2 product block. */
export function CampaignOverlay() {
  const { campaign } = useSiteContent();
  const { products } = useCatalog();
  const { seasonal } = useHomeProducts();
  const banner = getCampaignBanner();
  const bannerSrc = mediaSrc(campaign.imageUrl || banner.src);

  const displayProducts = useMemo(() => {
    const fromSkus = productsBySkus(products, campaign.productSkus ?? []);
    return fromSkus.length ? fromSkus : seasonal.slice(0, 4);
  }, [products, campaign.productSkus, seasonal]);

  const shopCategory = displayProducts[0]?.category;
  const shopAllHref = shopCategory?.key ? `/${shopCategory.key}` : campaign.ctaHref;
  const shopAllLabel = shopCategory?.name
    ? `Shop all ${shopCategory.name}`
    : campaign.ctaLabel;

  return (
    <section className="px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto grid max-w-container-max gap-4 sm:gap-5 lg:grid-cols-2 lg:items-stretch lg:gap-6">
        <FadeIn className="relative isolate min-h-[360px] overflow-hidden rounded-[1.75rem] sm:min-h-[420px] lg:min-h-0 lg:aspect-[4/5]">
          <SafeImage
            src={bannerSrc}
            fallback={banner.fallback}
            alt={campaign.title}
            loading="lazy"
            className="absolute inset-0 -z-10 h-full w-full object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-obsidian/85 via-obsidian/25 to-obsidian/5" />
          <div className="flex h-full min-h-[360px] flex-col justify-end gap-3.5 p-6 sm:min-h-[420px] sm:p-9 lg:min-h-0">
            <span className="label-caps w-fit rounded-full bg-white/95 px-3.5 py-2 text-[10px] text-ink">
              {campaign.eyebrow}
            </span>
            <h2 className="max-w-md font-display text-3xl font-semibold leading-tight text-white sm:text-4xl md:text-5xl">
              {campaign.title}
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-white/80 md:text-base">
              {campaign.subtitle}
            </p>
            <Link
              to={campaign.ctaHref}
              className="label-caps mt-1.5 inline-flex w-fit items-center gap-2 rounded-full bg-brand px-7 py-4 text-[11px] text-white"
            >
              {campaign.ctaLabel}
              <span aria-hidden>→</span>
            </Link>
          </div>
        </FadeIn>

        {displayProducts.length > 0 && (
          <div className="flex min-h-[360px] flex-col gap-3 sm:min-h-[420px] lg:min-h-0 lg:h-full">
            <div className="flex shrink-0 justify-end">
              <Link
                to={shopAllHref}
                className="label-caps group inline-flex w-fit items-center gap-2 rounded-full bg-brand px-5 py-3 text-[11px] text-white transition hover:bg-brand/90"
              >
                {shopAllLabel}
                <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
                  →
                </span>
              </Link>
            </div>
            <Stagger className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2.5 sm:gap-3">
              {displayProducts.map((product) => (
                <StaggerItem key={product.id} className="min-h-0">
                  <CampaignProductTile product={product} />
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        )}
      </div>
    </section>
  );
}
