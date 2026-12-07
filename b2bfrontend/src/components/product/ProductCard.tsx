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
  className?: string;
}

function percentOff(product: Product): number {
  const save = getUnitSave(product);
  const mrp = Number(product.mrp);
  if (save <= 0 || !Number.isFinite(mrp) || mrp <= 0) return 0;
  return Math.round((save / mrp) * 100);
}

export function ProductCard({ product, eyebrow, badge, className = "" }: ProductCardProps) {
  const { toggleWishlist, isInWishlist } = useShop();
  const imageRef = useRef<HTMLImageElement>(null);
  const { flyAdd, shakeKey } = useFlyToCart({ imageRef });
  // Colour-tracked products are ordered per colour, so choosing one happens on the product page.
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
        ? `Save ${off}%`
        : bundled
          ? `${getBundlePieces(product)} pcs`
          : null;

  const handleQuickAdd = () => {
    // Colour-tracked styles need a colour choice on the product page.
    if (colourTracked) return;
    const result = flyAdd(product);
    if (result === "added") {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  return (
    <article className={`group/card relative ${className}`}>
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-surface-high">
        <Link to={productPath(product)} className="block h-full" aria-label={titleCase(product.name)}>
          <img
            ref={imageRef}
            data-fly-image
            src={image}
            alt={product.name}
            loading="lazy"
            className={`h-full w-full object-cover transition-transform duration-700 ease-out group-hover/card:scale-[1.04] ${
              hoverImage ? "group-hover/card:opacity-0" : ""
            } ${available ? "" : "opacity-60"}`}
          />
          {hoverImage && (
            <img
              src={hoverImage}
              alt=""
              loading="lazy"
              aria-hidden
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-[opacity,transform] duration-700 ease-out group-hover/card:scale-[1.04] group-hover/card:opacity-100"
            />
          )}
        </Link>

        {topBadge && (
          <span
            className={`label-caps pointer-events-none absolute left-3 top-3 rounded-full px-2.5 py-1.5 text-[10px] ${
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

        <div className="absolute right-3 top-3">
        <Tooltip label={wished ? "Remove from wishlist" : "Add to wishlist"} side="bottom">
          <button
            type="button"
            aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
            onClick={() => toggleWishlist(product.id)}
            className={`flex h-9 w-9 items-center justify-center rounded-full shadow-sm transition ${
              wished
                ? "bg-brand text-white"
                : "bg-white/95 text-ink hover:bg-white hover:text-brand"
            }`}
          >
            <svg
              width="15"
              height="15"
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
        </div>

        <div className="absolute inset-x-3 bottom-3 flex translate-y-0 gap-2 opacity-100 transition duration-300 lg:translate-y-2 lg:opacity-0 lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100 lg:group-focus-within/card:translate-y-0 lg:group-focus-within/card:opacity-100">
          {pricesVisible && available && !colourTracked ? (
            <motion.button
              key={shakeKey}
              type="button"
              onClick={handleQuickAdd}
              animate={shakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
              transition={{ duration: 0.4 }}
              className="label-caps flex-1 rounded-full bg-brand py-3 text-[10px] text-white"
            >
              {added ? "Added ✓" : "Quick add"}
            </motion.button>
          ) : (
            <Link
              to={productPath(product)}
              className="label-caps flex-1 rounded-full bg-brand py-3 text-center text-[10px] text-white"
            >
              {colourTracked ? "Choose colour" : "View"}
            </Link>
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
            className="flex h-[2.35rem] w-[2.35rem] shrink-0 items-center justify-center rounded-full bg-[#25d366] text-white shadow-md transition hover:bg-[#1faa54]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
              <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
            </svg>
          </a>
        </div>
      </div>

      <Link to={productPath(product)} className="mt-3.5 block space-y-1">
        <p className="label-caps truncate text-[10px] text-ink-faint">
          {eyebrow ?? product.category.name}
        </p>
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-ink transition-colors group-hover/card:text-brand">
          {titleCase(product.name)}
        </h3>
        <ProductPrice item={product} visible={pricesVisible} size="sm" />
        {colourTracked && (
          <div className="flex items-center gap-1" aria-label="Available colours">
            {colours.slice(0, 6).map((colour) => (
              <span
                key={colour.colourId}
                title={colour.availableBundles > 0 ? colour.name : `${colour.name} (out of stock)`}
                className={`h-3.5 w-3.5 rounded-full ring-1 ring-ink/25 ${colour.availableBundles > 0 ? "" : "opacity-30"}`}
                style={{ backgroundColor: colour.hexCode || "#e7e0d5" }}
              />
            ))}
            {colours.length > 6 && <span className="text-[10px] text-ink-faint">+{colours.length - 6}</span>}
          </div>
        )}
        <p className="text-xs text-ink-muted">
          {available
            ? bundled
              ? `${getMaxOrderUnits(product)} bundles available`
              : `${product.stock.total} available`
            : "Out of stock"}
        </p>
      </Link>
    </article>
  );
}
