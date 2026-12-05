import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import type { Product } from "@/types";
import { getProductImage } from "@/lib/images";
import { productPath } from "@/lib/api";
import { getProductShareUrl, useProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useAccess } from "@/context/AccessContext";
import { useShop } from "@/context/ShopContext";
import { titleCase } from "@/lib/format";
import { Tooltip } from "@/components/ui/Tooltip";
import { ProductPrice } from "@/components/ui/ProductPrice";
import {
  formatMinOrderLabel,
  getMaxOrderUnits,
  hasColours,
  isBundledProduct,
  isProductOrderable,
} from "@/lib/quantity";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const reduced = usePrefersReducedMotion();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isInWishlist } = useShop();
  // Colour-tracked products are ordered per colour, so choosing one happens on the product page.
  const colourTracked = hasColours(product);
  const colours = product.colours ?? [];
  const { pricesVisible } = useAccess();
  const image = getProductImage(product);
  const wished = isInWishlist(product.id);
  const available = isProductOrderable(product);
  const bundled = isBundledProduct(product);
  const whatsappUrl = useProductEnquiryUrl(
    product.name,
    getProductShareUrl(productPath(product)),
    !available,
  );

  return (
    <motion.article
      className="group relative"
      whileHover={reduced ? undefined : { y: -6 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="relative aspect-[3/4] bg-surface">
        <div className="absolute inset-0 overflow-hidden">
          <Link
            to={productPath(product)}
            className="block h-full cursor-pointer"
          >
            <img
              src={image}
              alt={product.name}
              loading="lazy"
              className="image-hover-zoom h-full w-full object-cover"
            />
          </Link>
          <span className="label-caps absolute left-2 top-2 bg-canvas/80 px-2 py-1 text-[10px] text-ink backdrop-blur-sm">
            {formatMinOrderLabel(product)}
          </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation()
              trackWhatsAppEnquiry({
                source: 'product',
                databaseKey: product.databaseKey,
                productId: product.productId,
                productName: product.name,
              })
            }}
            className="label-caps absolute bottom-2 left-2 right-2 bg-[#25D366] py-2 text-center text-[10px] text-white opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100"
          >
            WhatsApp enquiry
          </a>
        </div>

        <div className="absolute right-2 top-2 z-10 flex flex-col gap-1.5">
          <Tooltip
            label={wished ? "Remove from wishlist" : "Add to wishlist"}
            side="bottom"
          >
            <button
              type="button"
              aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
              onClick={() => toggleWishlist(product.id)}
              className={`flex h-8 w-8 items-center justify-center border backdrop-blur-sm transition-colors ${
                wished
                  ? "border-brand bg-brand text-white"
                  : "border-outline bg-canvas/80 text-ink hover:text-brand"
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
          {pricesVisible && (
          <Tooltip
            label={!available ? "Out of stock" : colourTracked ? "Choose colour" : "Add to cart"}
            side="bottom"
          >
            <button
              type="button"
              aria-label={colourTracked ? "Choose colour" : "Add to cart"}
              onClick={() => (colourTracked ? navigate(productPath(product)) : addToCart(product))}
              disabled={!available}
              className="flex h-8 w-8 items-center justify-center border border-outline bg-canvas/80 text-ink backdrop-blur-sm hover:text-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
            </button>
          </Tooltip>
          )}
        </div>
      </div>

      <Link to={productPath(product)} className="mt-3 block space-y-1">
        <h3 className="font-medium leading-snug text-ink transition-colors group-hover:text-brand">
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
            : 'Out of stock'}
        </p>
      </Link>
    </motion.article>
  );
}
