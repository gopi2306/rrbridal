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

  const trust = [
    {
      title: 'Factory direct',
      desc: 'Surat & Hyderabad',
      icon: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6',
    },
    {
      title: 'Quality checked',
      desc: 'Graded before dispatch',
      icon: 'M20 6 9 17l-5-5',
    },
    {
      title: 'Bulk dispatch',
      desc: 'Ships pan-India',
      icon: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    },
  ]

  return (
    <>
      <BreadcrumbBar
        items={[
          { label: 'Home', href: '/' },
          { label: category?.title ?? 'Collections', href: `/${categoryId}` },
          { label: titleCase(product.name) },
        ]}
      />

      <section className="mx-auto max-w-container-max px-margin-mobile pb-28 pt-6 md:px-margin-desktop md:pb-16 md:pt-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-14 lg:items-start">
          <ProductGallery product={product} />

          <div className="lg:sticky lg:top-[calc(var(--header-height)+1.5rem)]">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/${categoryId}`}
                className="label-caps rounded-full bg-surface-high px-3.5 py-2 text-[10px] text-ink-muted transition-colors hover:bg-ink hover:text-white"
              >
                {product.category.name}
              </Link>
              <span
                className={`label-caps inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[10px] ${
                  available ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${available ? 'bg-emerald-500' : 'bg-red-500'}`}
                  aria-hidden
                />
                {available ? 'In stock' : 'Unavailable'}
              </span>
            </div>

            <h1 className="mt-4 font-display text-3xl font-semibold leading-[1.1] tracking-tight text-ink md:text-4xl lg:text-[2.6rem]">
              {titleCase(product.name)}
            </h1>

            <div className="mt-5 border-b border-outline pb-6">
              <ProductPrice
                item={product}
                visible={pricesVisible}
                size="lg"
                showOrderSave
                pieces={orderUnitsToPieces(qty, product)}
              />
              <p className="mt-2 text-sm text-ink-muted">
                {bundled
                  ? `Sold in bundles · ${product.bundlePieces} pcs each · Prices in INR`
                  : 'Sold per piece · Prices in INR'}
              </p>
              <p className={`mt-1.5 text-sm font-medium ${available ? 'text-emerald-700' : 'text-red-600'}`}>
                {available
                  ? bundled
                    ? `${maxUnits} bundle${maxUnits === 1 ? '' : 's'} available · ${product.stock.total} pieces in stock`
                    : `${product.stock.total} units available`
                  : 'Currently unavailable'}
              </p>
            </div>

            <div className="mt-6">
              <div className="flex items-center justify-between">
                <label className="label-caps text-[11px] text-ink" htmlFor="product-qty">
                  {bundled ? 'Bundles' : 'Quantity'}
                </label>
                {bundled && (
                  <span className="text-xs text-ink-muted">{formatBundleBreakdown(qty, product)}</span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <QuantityInput
                  id="product-qty"
                  min={minUnits}
                  max={maxUnits}
                  value={qty}
                  onChange={setQty}
                />
                {pricesVisible && (
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!available}
                    className="label-caps inline-flex h-12 min-w-[10rem] flex-1 items-center justify-center rounded-full bg-ink px-8 text-[11px] text-white shadow-[0_14px_28px_-14px_rgba(0,0,0,0.6)] transition hover:bg-brand disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {added ? 'Added to cart ✓' : 'Add to cart'}
                  </button>
                )}
                <Tooltip label={wished ? 'Remove from wishlist' : 'Add to wishlist'} side="top">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(product.id)}
                    aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
                    className={`inline-flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                      wished
                        ? 'border-brand bg-brand text-white'
                        : 'border-outline text-ink hover:border-ink'
                    }`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </button>
                </Tooltip>
              </div>
              {overrunNote && (
                <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800">
                  {overrunNote}
                </p>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Button variant="whatsapp" className="w-full" onClick={onWhatsAppClick}>
                Enquire on WhatsApp
              </Button>
              <Button to={`/${categoryId}`} variant="outline" className="w-full">
                More in collection
              </Button>
            </div>

            <ul className="mt-6 grid grid-cols-3 gap-2">
              {trust.map((item) => (
                <li
                  key={item.title}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface-high px-2 py-4 text-center"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-ink" aria-hidden>
                    <path d={item.icon} />
                  </svg>
                  <span className="text-xs font-semibold text-ink">{item.title}</span>
                  <span className="text-[11px] leading-tight text-ink-faint">{item.desc}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 divide-y divide-outline border-y border-outline">
              {Object.keys(product.specifications).length > 0 && (
                <details className="group py-4" open>
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    Specifications
                    <span className="text-lg leading-none text-ink-faint transition-transform group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                    {Object.entries(product.specifications).map(([label, value]) => (
                      <div key={label}>
                        <dt className="label-caps text-[10px] text-ink-faint">{titleCase(label)}</dt>
                        <dd className="mt-1 font-medium text-ink">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              <details className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  Ordering information
                  <span className="text-lg leading-none text-ink-faint transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                  {bundled
                    ? `Minimum order is 1 bundle (${product.bundlePieces} pieces). `
                    : 'Minimum order is 1 piece. '}
                  Add this style to your enquiry cart. WhatsApp remains available for colour and
                  bulk-pricing follow-up.
                </p>
              </details>
            </div>
          </div>
        </div>
      </section>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-outline bg-white/95 p-3 backdrop-blur-lg lg:hidden">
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
