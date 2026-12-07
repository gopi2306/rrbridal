import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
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
  hasColours,
  isBundledProduct,
  isProductOrderable,
  orderUnitsToPieces,
} from '@/lib/quantity'
import type { Product } from '@/types'
import { useFlyToCart } from '@/hooks/useFlyToCart'
import { getProductImage } from '@/lib/images'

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

/** Units for one colour: 0 (not ordering this colour) up to what is in stock. */
function ColourUnitsInput({
  value,
  max,
  disabled,
  label,
  onChange,
}: {
  value: number
  max: number
  disabled?: boolean
  label: string
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const hi = Math.max(0, Math.round(max))
  const clamp = (raw: number) => Math.min(hi, Math.max(0, Math.round(raw)))

  const commit = (raw: string) => {
    const parsed = Number(raw.trim())
    setDraft(null)
    const next = raw.trim() === '' || !Number.isFinite(parsed) ? 0 : clamp(parsed)
    if (next !== value) onChange(next)
  }

  const step = (delta: number) => onChange(clamp(value + delta))
  const buttonClass =
    'inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/15 text-ink transition hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-40'

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        className={buttonClass}
        disabled={disabled || value <= 0}
        onClick={() => step(-1)}
        aria-label={`Decrease ${label}`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={hi}
        step={1}
        disabled={disabled}
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
        className="h-9 w-16 rounded-xl border border-ink/10 bg-surface px-2 text-center text-sm tabular-nums text-ink disabled:bg-transparent"
      />
      <button
        type="button"
        className={buttonClass}
        disabled={disabled || value >= hi}
        onClick={() => step(1)}
        aria-label={`Increase ${label}`}
      >
        +
      </button>
    </div>
  )
}

export function ProductPage() {
  const { databaseKey, productId } = useParams()
  const { products, loading: catalogLoading } = useCatalog()
  const cached = products.find((item) => item.databaseKey === databaseKey && item.productId === productId)
  const [product, setProduct] = useState<Product | undefined>(cached)
  const [loading, setLoading] = useState(!cached)
  const [loadError, setLoadError] = useState('')
  const { toggleWishlist, isInWishlist } = useShop()
  const { flyAdd, shakeKey } = useFlyToCart({ imageSelector: '[data-product-gallery] img, [data-fly-image]' })
  const { pricesVisible } = useAccess()
  const [qty, setQty] = useState(() => (cached ? getMinOrderUnits(cached) : 1))
  const [added, setAdded] = useState(false)
  const [waPickerOpen, setWaPickerOpen] = useState(false)
  // Colour-tracked products are ordered per colour: units (bundles) entered for each colour.
  const [colourQty, setColourQty] = useState<Record<string, number>>({})
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const colourTracked = product ? hasColours(product) : false
  const available = product
    ? colourTracked
      ? (product.colours ?? []).some((item) => item.availableBundles > 0)
      : isProductOrderable(product)
    : false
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

  // Start with one unit of the first in-stock colour (or the colour from the cart link) and keep
  // the entered quantities within each colour's stock when the product refreshes.
  useEffect(() => {
    const colours = product?.colours ?? []
    if (colours.length === 0) {
      setColourQty({})
      return
    }
    setColourQty((current) => {
      if (colours.some((item) => item.colourId in current)) {
        return Object.fromEntries(
          colours.map((item) => [item.colourId, Math.min(current[item.colourId] ?? 0, item.availableBundles)]),
        )
      }
      const wanted = searchParams.get('colour')
      const first =
        colours.find((item) => item.colourId === wanted && item.availableBundles > 0) ??
        colours.find((item) => item.availableBundles > 0)
      return Object.fromEntries(colours.map((item) => [item.colourId, item.colourId === first?.colourId ? 1 : 0]))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product])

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
  const scoped = product
  const bundled = isBundledProduct(scoped)
  const minUnits = getMinOrderUnits(scoped)
  const colourRows = product.colours ?? []
  const maxUnits = colourTracked
    ? Math.max(0, ...colourRows.map((item) => item.availableBundles))
    : getMaxOrderUnits(scoped)
  const bundleSize = Math.max(1, Math.round(product.bundlePieces) || 1)
  const colourUnits = colourRows.reduce((sum, item) => sum + (colourQty[item.colourId] ?? 0), 0)
  const totalStock = colourRows.reduce((sum, item) => sum + item.availableBundles, 0)
  const overrunNote = !colourTracked && bundled ? formatBundleStockOverrunNote(qty, scoped) : null

  const setColourUnits = (id: string, units: number) =>
    setColourQty((current) => ({ ...current, [id]: units }))

  const goBack = () => {
    if (window.history.length > 1) navigate(-1)
    else navigate(`/${categoryId}`)
  }

  const handleAddToCart = () => {
    if (!product) return
    let result: 'added' | 'blocked' = 'blocked'
    if (colourTracked) {
      if (colourUnits < 1) return
      let animated = false
      for (const colour of colourRows) {
        const units = colourQty[colour.colourId] ?? 0
        if (units <= 0) continue
        const line = flyAdd(product, units * bundleSize, colour.colourId, {
          imageUrl: getProductImage(product),
          skipAnimation: animated,
        })
        if (line === 'added') {
          result = 'added'
          animated = true
        }
      }
    } else {
      result = flyAdd(product, orderUnitsToPieces(qty, scoped), undefined, {
        imageUrl: getProductImage(product),
      })
    }
    if (result === 'added') {
      setAdded(true)
      window.setTimeout(() => setAdded(false), 2000)
    }
  }
  const canAdd = available && (!colourTracked || colourUnits > 0)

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
        <button
          type="button"
          onClick={goBack}
          className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted transition-colors hover:text-brand"
        >
          <span aria-hidden="true">←</span> Back
        </button>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-14 lg:items-start">
          <div data-product-gallery>
            <ProductGallery product={product} />
          </div>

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
                pieces={colourTracked ? Math.max(1, colourUnits) * bundleSize : orderUnitsToPieces(qty, scoped)}
              />
              <p className="mt-2 text-sm text-ink-muted">
                {bundled
                  ? `Sold in bundles · ${product.bundlePieces} pcs each · Prices in INR`
                  : 'Sold per piece · Prices in INR'}
              </p>
              <p className={`mt-1.5 text-sm font-medium ${available ? 'text-emerald-700' : 'text-red-600'}`}>
                {available
                  ? colourTracked
                    ? `${totalStock} ${bundled ? `bundle${totalStock === 1 ? '' : 's'}` : 'units'} available across ${colourRows.length} colours`
                    : bundled
                      ? `${maxUnits} bundle${maxUnits === 1 ? '' : 's'} available · ${product.stock.total} pieces in stock`
                      : `${product.stock.total} units available`
                  : 'Currently unavailable'}
              </p>
            </div>

            {colourTracked && (
              <div className="mt-6">
                <p className="label-caps text-[11px] text-ink">
                  Choose quantity for each colour
                  <span className="font-sans normal-case tracking-normal text-ink-faint">
                    {' '}
                    · {bundled ? 'bundles' : 'pieces'}
                  </span>
                </p>
                <ul className="mt-3 divide-y divide-outline overflow-hidden rounded-2xl border border-outline bg-surface">
                  {colourRows.map((colour) => {
                    const soldOut = colour.availableBundles <= 0
                    const units = colourQty[colour.colourId] ?? 0
                    return (
                      <li
                        key={colour.colourId}
                        className={`flex items-center justify-between gap-3 px-4 py-3 ${soldOut ? 'opacity-50' : ''}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="h-6 w-6 shrink-0 rounded-full ring-1 ring-ink/25"
                            style={{ backgroundColor: colour.hexCode || '#e7e0d5' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{titleCase(colour.name)}</p>
                            <p className="text-xs text-ink-faint">
                              {soldOut
                                ? 'Out of stock'
                                : `${colour.availableBundles} ${bundled ? `bundle${colour.availableBundles === 1 ? '' : 's'}` : 'pcs'} available`}
                            </p>
                          </div>
                        </div>
                        <ColourUnitsInput
                          value={units}
                          max={colour.availableBundles}
                          disabled={soldOut}
                          label={`${bundled ? 'Bundles' : 'Quantity'} of ${colour.name}`}
                          onChange={(next) => setColourUnits(colour.colourId, next)}
                        />
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-2 text-sm text-ink-muted">
                  {colourUnits > 0
                    ? `Total: ${formatBundleBreakdown(colourUnits, scoped)}`
                    : 'Enter a quantity for at least one colour.'}
                </p>
              </div>
            )}

            <div className="mt-6">
              {!colourTracked && (
                <div className="flex items-center justify-between">
                  <label className="label-caps text-[11px] text-ink" htmlFor="product-qty">
                    {bundled ? 'Bundles' : 'Quantity'}
                  </label>
                  {bundled && (
                    <span className="text-xs text-ink-muted">{formatBundleBreakdown(qty, scoped)}</span>
                  )}
                </div>
              )}
              <div className={`flex flex-wrap items-center gap-3 ${colourTracked ? '' : 'mt-3'}`}>
                {!colourTracked && (
                  <QuantityInput
                    id="product-qty"
                    min={minUnits}
                    max={maxUnits}
                    value={qty}
                    onChange={setQty}
                  />
                )}
                {pricesVisible && (
                  <motion.button
                    key={shakeKey}
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!canAdd}
                    animate={shakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
                    transition={{ duration: 0.4 }}
                    className="label-caps inline-flex h-12 min-w-[10rem] flex-1 items-center justify-center rounded-full bg-ink px-8 text-[11px] text-white shadow-[0_14px_28px_-14px_rgba(0,0,0,0.6)] transition hover:bg-brand disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {added ? 'Added to cart ✓' : 'Add to cart'}
                  </motion.button>
                )}
                {added && (
                  <Button to="/cart" variant="ghost" className="h-12 flex-1 sm:flex-none">
                    View cart
                  </Button>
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
          <Button onClick={handleAddToCart} disabled={!canAdd} className="flex-1">
            {added ? 'Added' : 'Add to cart'}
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
