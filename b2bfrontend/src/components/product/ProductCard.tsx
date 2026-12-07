import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import type { Product } from "@/types";
import { getProductImage } from "@/lib/images";
import { productPath } from "@/lib/api";
import { getProductShareUrl, useProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";
import { useAccess } from "@/context/AccessContext";
import { useShop } from "@/context/ShopContext";
import { titleCase } from "@/lib/format";
import { Tooltip } from "@/components/ui/Tooltip";
import { ProductPrice } from "@/components/ui/ProductPrice";
import { formatPrice } from "@/lib/data";
import { getUnitSave } from "@/lib/pricing";
import {
  getBundlePieces,
  getMaxOrderUnits,
  hasColours,
  isBundledProduct,
  isProductOrderable,
} from "@/lib/quantity";
import { useFlyToCart } from "@/hooks/useFlyToCart";

interface ProductCardProps {
  product: Product;
  /** Small label shown above the title (defaults to the category name). */
  eyebrow?: string;
  /** Force a badge such as "New" or "Best seller". */
  badge?: string;
  /** Catalog grid uses a denser modern treatment. */
  variant?: "default" | "catalog";
  /** Show name + price on the image with a dark fade and white text. */
  nameOverlay?: boolean;
  className?: string;
}

function percentOff(product: Product): number {
  const save = getUnitSave(product);
  const mrp = Number(product.mrp);
  if (save <= 0 || !Number.isFinite(mrp) || mrp <= 0) return 0;
  return Math.round((save / mrp) * 100);
}

export function ProductCard({
  product,
  eyebrow,
  badge,
  variant = "default",
  nameOverlay = false,
  className = "",
}: ProductCardProps) {
  const { toggleWishlist, isInWishlist } = useShop();
  const imageRef = useRef<HTMLImageElement>(null);
  const { flyAdd, shakeKey } = useFlyToCart({ imageRef });
  const colourTracked = hasColours(product);
  const colours = product.colours ?? [];
  const { pricesVisible } = useAccess();
  const [added, setAdded] = useState(false);
  const image = getProductImage(product);
  const hoverImage = product.images?.[1];
  const wished = isInWishlist(product.id);
  const available = isProductOrderable(product);
  const bundled = isBundledProduct(product);
  const off = pricesVisible ? percentOff(product) : 0;
  const catalog = variant === "catalog";
  const whatsappUrl = useProductEnquiryUrl(
    product.name,
    getProductShareUrl(productPath(product)),
    !available,
  );

  const topBadge = !available
    ? "Sold out"
    : badge
      ? badge
      : off > 0
        ? `-${off}%`
        : bundled
          ? `${getBundlePieces(product)} pcs`
          : null;

  const handleQuickAdd = () => {
    if (colourTracked) return;
    const result = flyAdd(product);
    if (result === "added") {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  return (
    <article data-cursor="view" className={`group/card relative ${className}`}>
      <div
        className={`relative overflow-hidden bg-surface-high ${
          catalog
            ? "aspect-[4/5] rounded-xl ring-1 ring-outline/70"
            : "aspect-[3/4] rounded-2xl"
        }`}
      >
        <Link to={productPath(product)} className="block h-full" aria-label={titleCase(product.name)}>
          <img
            ref={imageRef}
            data-fly-image
            src={image}
            alt={product.name}
            loading="lazy"
            className={`h-full w-full object-cover transition duration-700 ease-out group-hover/card:scale-[1.03] ${
              hoverImage ? "group-hover/card:opacity-0" : ""
            } ${available ? "" : "opacity-55"}`}
          />
          {hoverImage && (
            <img
              src={hoverImage}
              alt=""
              loading="lazy"
              aria-hidden
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-700 ease-out group-hover/card:scale-[1.03] group-hover/card:opacity-100"
            />
          )}
        </Link>

        {topBadge && (
          <span
            className={`pointer-events-none absolute left-2.5 top-2.5 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
              !available
                ? "bg-ink text-white"
                : off > 0 && !badge
                  ? "bg-brand text-white"
                  : "bg-white/95 text-ink shadow-sm"
            }`}
          >
            {topBadge}
          </span>
        )}

        <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
          <Tooltip label={wished ? "Remove from wishlist" : "Add to wishlist"} side="bottom">
            <button
              type="button"
              aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
              onClick={() => toggleWishlist(product.id)}
              className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition ${
                wished
                  ? "bg-brand text-white"
                  : "bg-white/90 text-ink hover:text-brand"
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
          {catalog && pricesVisible && available && !colourTracked && (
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
          {catalog && (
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
          )}
        </div>

        {nameOverlay ? (
          <Link
            to={productPath(product)}
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-2.5 pb-2.5 pt-10 sm:px-3 sm:pb-3"
            tabIndex={-1}
            aria-hidden
          >
            <h3 className="line-clamp-2 text-[11px] font-medium leading-snug text-white sm:text-xs">
              {titleCase(product.name)}
            </h3>
            <p className="mt-0.5 text-xs font-semibold tabular-nums text-white/95">
              {pricesVisible ? formatPrice(product.price) : "Price on request"}
            </p>
          </Link>
        ) : (
          <div
            className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/55 via-ink/10 to-transparent p-2.5 transition duration-300 ${
              catalog
                ? "translate-y-1 opacity-0 group-hover/card:translate-y-0 group-hover/card:opacity-100"
                : "opacity-100 lg:translate-y-2 lg:opacity-0 lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100"
            }`}
          >
            <div className="flex gap-2">
              {pricesVisible && available && !colourTracked ? (
                <motion.button
                  key={shakeKey}
                  type="button"
                  onClick={handleQuickAdd}
                  animate={shakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
                  transition={{ duration: 0.4 }}
                  className={
                    catalog
                      ? "flex-1 rounded-lg bg-white py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink shadow-sm transition hover:bg-brand hover:text-white"
                      : "label-caps flex-1 rounded-full bg-brand py-3 text-[10px] text-white"
                  }
                >
                  {added ? "Added ✓" : "Quick add"}
                </motion.button>
              ) : (
                <Link
                  to={productPath(product)}
                  className={
                    catalog
                      ? "flex-1 rounded-lg bg-white py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-ink shadow-sm transition hover:bg-brand hover:text-white"
                      : "label-caps flex-1 rounded-full bg-brand py-3 text-center text-[10px] text-white"
                  }
                >
                  {colourTracked ? "Choose colour" : "View"}
                </Link>
              )}
              {!catalog && (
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
                  className="flex h-[2.35rem] w-[2.35rem] shrink-0 items-center justify-center rounded-full bg-[#25d366] text-white shadow-md transition hover:bg-[#1faa54]"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                    <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
                  </svg>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {!nameOverlay && (
        <Link to={productPath(product)} className={`block ${catalog ? "mt-3 space-y-1" : "mt-3.5 space-y-1"}`}>
          {!catalog && (
            <p className="label-caps truncate text-[10px] text-ink-faint">
              {eyebrow ?? product.category.name}
            </p>
          )}
          <h3
            className={`line-clamp-2 font-medium leading-snug text-ink transition-colors group-hover/card:text-brand ${
              catalog ? "text-sm" : "text-[15px]"
            }`}
          >
            {titleCase(product.name)}
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ProductPrice item={product} visible={pricesVisible} size="sm" />
            {catalog && available && (
              <span className="text-[11px] text-ink-faint">
                {bundled ? `${getMaxOrderUnits(product)} bundles` : `${product.stock.total} left`}
              </span>
            )}
          </div>
          {colourTracked && (
            <div className="flex items-center gap-1 pt-0.5" aria-label="Available colours">
              {colours.slice(0, 6).map((colour) => (
                <span
                  key={colour.colourId}
                  title={colour.availableBundles > 0 ? colour.name : `${colour.name} (out of stock)`}
                  className={`h-3 w-3 rounded-full ring-1 ring-ink/20 ${colour.availableBundles > 0 ? "" : "opacity-30"}`}
                  style={{ backgroundColor: colour.hexCode || "#e7e0d5" }}
                />
              ))}
              {colours.length > 6 && <span className="text-[10px] text-ink-faint">+{colours.length - 6}</span>}
            </div>
          )}
          {!catalog && (
            <p className="text-xs text-ink-muted">
              {available
                ? bundled
                  ? `${getMaxOrderUnits(product)} bundles available`
                  : `${product.stock.total} available`
                : "Out of stock"}
            </p>
          )}
        </Link>
      )}
    </article>
  );
}
