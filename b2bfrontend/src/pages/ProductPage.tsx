import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BreadcrumbBar } from '@/components/layout/BreadcrumbBar'
import { Button } from '@/components/ui/Button'
import { WhatsAppPickerModal } from '@/components/ui/WhatsAppPickerModal'
import { ProductGallery } from '@/components/product/ProductGallery'
import { RelatedProducts } from '@/components/product/RelatedProducts'
import { getCategoryById } from '@/lib/data'
import { titleCase } from '@/lib/format'
import {
  buildWhatsAppUrl,
  getProductShareUrl,
  productEnquiryMessage,
  trackWhatsAppEnquiry,
  useWhatsAppOptions,
} from '@/lib/whatsapp'
import type { WhatsAppNumberOption } from '@/lib/site-contact'
import { useAccess } from '@/context/AccessContext'
import { useShop } from '@/context/ShopContext'
import { Tooltip } from '@/components/ui/Tooltip'
import { QuantityInput } from '@/components/ui/QuantityInput'
import { ProductPrice } from '@/components/ui/ProductPrice'
import { fetchProduct, productPath } from '@/lib/api'
import { useCatalog } from '@/context/CatalogContext'
import {
  formatBundleBreakdown,
  formatBundleStockOverrunNote,
  getMaxOrderUnits,
  getMinOrderUnits,
  isBundledProduct,
  isProductOrderable,
  orderUnitsToPieces,
} from '@/lib/quantity'
import type { Product } from '@/types'

function toProduct(offer: Product | (Omit<Product, 'views' | 'categoryPath'> & Partial<Product>)): Product {
  const bundlePieces = Math.max(1, Math.round(Number(offer.bundlePieces) || 1))
  const moq = Math.max(1, Math.round(Number(offer.moq) || 1))
  // MOQ-derived minBundles disabled — storefront minimum is always 1.
  // const minBundles =
  //   offer.minBundles != null
  //     ? Math.max(1, Math.round(offer.minBundles))
  //     : bundlePieces > 1
  //       ? Math.max(1, Math.round(moq / bundlePieces))
  //       : moq
  const minBundles = 1
  const availableBundles =
    offer.availableBundles != null
      ? Math.max(0, Math.round(offer.availableBundles))
      : bundlePieces > 1
        ? Math.max(0, Math.round((offer.stock?.total ?? 0) / bundlePieces))
        : Math.max(0, offer.stock?.total ?? 0)
  return {
    ...offer,
    views: offer.views ?? 0,
    categoryPath: offer.categoryPath ?? offer.category.key,
    moq,
    bundlePieces,
    minBundles,
    availableBundles,
    stock: {
      total: offer.stock?.total ?? 0,
      warehouse: offer.stock?.warehouse ?? 0,
      store: offer.stock?.store ?? 0,
      inTransit: offer.stock?.inTransit ?? 0,
      available: offer.stock?.available ?? availableBundles > 0,
    },
  }
}

export function ProductPage() {
  const { databaseKey, productId } = useParams()
  const { products, loading: catalogLoading } = useCatalog()
  const cached = products.find((item) => item.databaseKey === databaseKey && item.productId === productId)
  const [product, setProduct] = useState<Product | undefined>(cached)
  const [loading, setLoading] = useState(!cached)
  const [loadError, setLoadError] = useState('')
  const { addToCart, toggleWishlist, isInWishlist } = useShop()
  const { pricesVisible } = useAccess()
  const [qty, setQty] = useState(() => (cached ? getMinOrderUnits(cached) : 1))
  const [added, setAdded] = useState(false)
  const [waPickerOpen, setWaPickerOpen] = useState(false)
  const available = product ? isProductOrderable(product) : false
  const waOptions = useWhatsAppOptions()
  const productShareUrl = product ? getProductShareUrl(productPath(product)) : ''
  const waMessage = product
    ? productEnquiryMessage(product.name, productShareUrl, !available)
    : ''

  const openProductWhatsApp = (option?: WhatsAppNumberOption) => {
    if (!product) return
    const target = option || waOptions[0]
    if (!target) return
    trackWhatsAppEnquiry({
      source: 'product',
      databaseKey: product.databaseKey,
      productId: product.productId,
      productName: product.name,
      note: target.label,
    })
    window.open(buildWhatsAppUrl(waMessage, target.number), '_blank', 'noopener,noreferrer')
  }

  const onWhatsAppClick = () => {
    if (waOptions.length > 1) {
      setWaPickerOpen(true)
      return
    }
    openProductWhatsApp(waOptions[0])
  }

  useEffect(() => {
    if (cached) {
      setProduct(cached)
      setQty(getMinOrderUnits(cached))
      setLoading(false)
      return
    }
    if (!databaseKey || !productId || catalogLoading) return
    const controller = new AbortController()
    setLoading(true)
    fetchProduct(databaseKey, productId, controller.signal)
      .then((offer) => {
        const next = toProduct({ ...offer, views: 0, categoryPath: offer.category.key })
        setProduct(next)
        setQty(getMinOrderUnits(next))
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : 'Product unavailable')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [cached, databaseKey, productId, catalogLoading])

  if (loading || catalogLoading) {
    return <div className="mx-auto max-w-7xl page-x py-24 text-center text-ink-muted">Loading product…</div>
  }

  if (!product) {
    return (
      <>
        <BreadcrumbBar items={[{ label: 'Home', href: '/' }, { label: 'Product not found' }]} />
        <div className="mx-auto max-w-7xl page-x py-20 text-center">
          {loadError && <p className="mb-4 text-sm text-red-600">{loadError}</p>}
          <Link to="/" className="text-brand hover:text-brand-dark">← Back to home</Link>
        </div>
      </>
    )
  }

  const categoryId = product.category.key
  const category = getCategoryById(categoryId)
  const wished = isInWishlist(product.id)
  const bundled = isBundledProduct(product)
  const minUnits = getMinOrderUnits(product)
  const maxUnits = getMaxOrderUnits(product)
  const overrunNote = bundled ? formatBundleStockOverrunNote(qty, product) : null

  const handleAddToCart = () => {
    addToCart(product, orderUnitsToPieces(qty, product))
    setAdded(true)
    window.setTimeout(() => setAdded(false), 2000)
  }

  return (
    <>
      <BreadcrumbBar
        items={[
          { label: 'Home', href: '/' },
          { label: category?.title ?? 'Collections', href: `/${categoryId}` },
          { label: titleCase(product.name) },
        ]}
      />

      <section className="mx-auto max-w-7xl page-x py-8 pb-28 md:py-12 md:pb-12">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-12 lg:items-start">
          <ProductGallery product={product} />

          <div className="lg:sticky lg:top-[calc(var(--header-height)+1rem)]">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brand">
              {product.category.name}
            </p>
            <h1 className="mt-3 font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl md:text-4xl">
              {titleCase(product.name)}
            </h1>
            <div className="mt-4">
              <ProductPrice
                item={product}
                visible={pricesVisible}
                size="lg"
                showOrderSave
                pieces={orderUnitsToPieces(qty, product)}
              />
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {bundled
                ? `Minimum order: 1 bundle · ${product.bundlePieces} pcs each · Prices in INR`
                : `Minimum order: 1 piece · Prices in INR`}
            </p>
            <p className={`mt-2 text-sm font-medium ${available ? 'text-emerald-700' : 'text-red-600'}`}>
              {available
                ? bundled
                  ? `${maxUnits} bundle${maxUnits === 1 ? '' : 's'} available`
                  : `${product.stock.total} units available`
                : 'Currently unavailable'}
            </p>
            {available && bundled && (
              <p className="mt-1 text-xs text-ink-faint">{product.stock.total} pieces in stock</p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <label className="text-sm text-ink-muted" htmlFor="product-qty">
                {bundled ? 'Bundles' : 'Quantity'}
              </label>
              <QuantityInput
                id="product-qty"
                min={minUnits}
                max={maxUnits}
                value={qty}
                onChange={setQty}
              />
            </div>
            {bundled && (
              <p className="mt-2 text-sm text-ink-muted">{formatBundleBreakdown(qty, product)}</p>
            )}
            {overrunNote && (
              <p className="mt-2 text-sm leading-relaxed text-amber-800/90">{overrunNote}</p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              {pricesVisible && (
                <Button onClick={handleAddToCart} disabled={!available} className="flex-1 sm:flex-none">
                  {added ? 'Added to cart' : 'Add to cart'}
                </Button>
              )}
              <Tooltip label={wished ? 'Remove from wishlist' : 'Add to wishlist'} side="top">
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
                  className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                    wished ? 'border-brand bg-brand text-white' : 'border-ink/10 text-ink-muted hover:border-brand hover:text-brand'
                  }`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>
              </Tooltip>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                variant="whatsapp"
                className="flex-1 sm:flex-none"
                onClick={onWhatsAppClick}
              >
                Enquire on WhatsApp
              </Button>
              <Button to={`/${categoryId}`} variant="ghost" className="flex-1 sm:flex-none">
                More in collection
              </Button>
            </div>

            <div className="mt-8 rounded-2xl border border-ink/8 bg-surface p-5">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-ink-faint">Specifications</h2>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                {Object.entries(product.specifications).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-ink-faint">{titleCase(label)}</dt>
                    <dd className="font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-ink-muted">
              Add this style to your enquiry cart. WhatsApp remains available for colour and bulk-pricing follow-up.
            </p>
          </div>
        </div>
      </section>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-ink/8 bg-surface/95 p-3 backdrop-blur-lg lg:hidden">
        <Button variant="whatsapp" className="flex-1" onClick={onWhatsAppClick}>
          WhatsApp
        </Button>
        {pricesVisible && (
          <Button onClick={handleAddToCart} disabled={!available} className="flex-1">
            Add to cart
          </Button>
        )}
      </div>

      <RelatedProducts product={product} />
      <WhatsAppPickerModal
        open={waPickerOpen}
        onCancel={() => setWaPickerOpen(false)}
        onSelect={(option) => {
          openProductWhatsApp(option)
          setWaPickerOpen(false)
        }}
      />
    </>
  )
}
