import { useEffect, useRef, useState } from 'react'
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

/** Compact +/− qty control without browser number spinners. */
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
  const hi = Math.max(0, Math.round(max))
  const clamp = (raw: number) => Math.min(hi, Math.max(0, Math.round(raw)))
  const step = (delta: number) => onChange(clamp(value + delta))

  return (
    <div className="inline-flex h-8 items-center overflow-hidden rounded-full bg-brand text-white">
      <button
        type="button"
        className="inline-flex h-8 w-8 items-center justify-center text-sm transition hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40"
        disabled={disabled || value <= 0}
        onClick={() => step(-1)}
        aria-label={`Decrease ${label}`}
      >
        −
      </button>
      <span className="min-w-7 px-0.5 text-center text-xs font-semibold tabular-nums" aria-label={label}>
        {value}
      </span>
      <button
        type="button"
        className="inline-flex h-8 w-8 items-center justify-center text-sm transition hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40"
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
  const cartBtnRef = useRef<HTMLButtonElement>(null)
  const { flyAdd, shakeKey } = useFlyToCart({
    imageSelector: '[data-product-gallery] [data-fly-image]',
  })
  const { pricesVisible } = useAccess()
  const [qty, setQty] = useState(() => (cached ? getMinOrderUnits(cached) : 1))
  const [added, setAdded] = useState(false)
  const [waPickerOpen, setWaPickerOpen] = useState(false)

  const cartFlyFrom = () => cartBtnRef.current?.getBoundingClientRect() ?? null
  // Colour-tracked products are ordered per colour: units (bundles) entered for each colour.
  const [colourQty, setColourQty] = useState<Record<string, number>>({})
  const [activeColourId, setActiveColourId] = useState<string | null>(null)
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
      setActiveColourId(null)
      return
    }
    const wanted = searchParams.get('colour')
    const first =
      colours.find((item) => item.colourId === wanted && item.availableBundles > 0) ??
      colours.find((item) => item.availableBundles > 0)
    setActiveColourId((current) =>
      current && colours.some((item) => item.colourId === current) ? current : first?.colourId ?? null,
    )
    setColourQty((current) => {
      if (colours.some((item) => item.colourId in current)) {
        return Object.fromEntries(
          colours.map((item) => [item.colourId, Math.min(current[item.colourId] ?? 0, item.availableBundles)]),
        )
      }
      return Object.fromEntries(colours.map((item) => [item.colourId, 0]))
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
          from: cartFlyFrom(),
          mode: 'drop',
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
        from: cartFlyFrom(),
        mode: 'drop',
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

      <section className="mx-auto max-w-container-max px-margin-mobile pb-28 pt-5 md:px-margin-desktop md:pb-14 md:pt-7">
        <button
          type="button"
          onClick={goBack}
          className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted transition-colors hover:text-brand"
        >
          <span aria-hidden="true">←</span> Back
        </button>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-8 xl:gap-10">
          <div data-product-gallery className="min-w-0">
            <ProductGallery product={product} />
          </div>

          <div className="min-w-0 space-y-5 lg:sticky lg:top-[calc(var(--header-height)+1rem)]">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/${categoryId}`}
                className="rounded-full bg-surface-high px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted transition hover:bg-ink hover:text-white"
              >
                {product.category.name}
              </Link>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide ${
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

            <div>
              <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-ink md:text-[1.75rem]">
                {titleCase(product.name)}
              </h1>
              <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-1">
                <ProductPrice
                  item={product}
                  visible={pricesVisible}
                  size="lg"
                  showOrderSave
                  pieces={colourTracked ? Math.max(1, colourUnits) * bundleSize : orderUnitsToPieces(qty, scoped)}
                />
                <p className="pb-1 text-sm text-ink-muted">
                  {bundled ? `${product.bundlePieces} pcs / bundle` : 'Per piece'}
                </p>
              </div>
              <p className={`mt-1.5 text-sm font-medium ${available ? 'text-emerald-700' : 'text-red-600'}`}>
                {available
                  ? colourTracked
                    ? `${totalStock} ${bundled ? `bundle${totalStock === 1 ? '' : 's'}` : 'units'} · ${colourRows.length} colours`
                    : bundled
                      ? `${maxUnits} bundle${maxUnits === 1 ? '' : 's'} · ${product.stock.total} pcs`
                      : `${product.stock.total} units available`
                  : 'Currently unavailable'}
              </p>
            </div>

            {colourTracked && (() => {
              const activeColour =
                colourRows.find((colour) => colour.colourId === activeColourId) ??
                colourRows.find((colour) => (colourQty[colour.colourId] ?? 0) > 0) ??
                null
              const activeUnits = activeColour ? colourQty[activeColour.colourId] ?? 0 : 0
              const activeSoldOut = activeColour ? activeColour.availableBundles <= 0 : true

              return (
                <div>
                  <div className="mb-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink">
                        Select colour
                      </p>
                      <p className="mt-0.5 text-xs text-ink-faint">
                        Tap a colour, then set {bundled ? 'bundle' : 'piece'} qty below
                      </p>
                    </div>
                    {colourUnits > 0 && (
                      <p className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
                        {formatBundleBreakdown(colourUnits, scoped)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {colourRows.map((colour) => {
                      const soldOut = colour.availableBundles <= 0
                      const units = colourQty[colour.colourId] ?? 0
                      const selected = activeColour?.colourId === colour.colourId
                      return (
                        <button
                          key={colour.colourId}
                          type="button"
                          disabled={soldOut}
                          title={
                            soldOut
                              ? `${titleCase(colour.name)} · out of stock`
                              : `${titleCase(colour.name)} · ${colour.availableBundles} available`
                          }
                          aria-pressed={selected}
                          onClick={() => setActiveColourId(colour.colourId)}
                          className={`relative h-8 w-8 rounded-full transition disabled:cursor-not-allowed disabled:opacity-35 ${
                            selected
                              ? 'scale-105 ring-2 ring-brand ring-offset-1'
                              : units > 0
                                ? 'ring-2 ring-ink/25 ring-offset-1'
                                : 'ring-1 ring-ink/15 hover:ring-ink/35'
                          }`}
                          style={{ backgroundColor: colour.hexCode || '#e7e0d5' }}
                        >
                          {units > 0 && (
                            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-0.5 text-[9px] font-bold text-white">
                              {units}
                            </span>
                          )}
                          <span className="sr-only">{titleCase(colour.name)}</span>
                        </button>
                      )
                    })}
                  </div>

                  {activeColour ? (
                    <div className="mt-3 inline-flex max-w-full items-center gap-2.5 rounded-xl border border-outline bg-canvas-warm/50 px-2.5 py-2">
                      <span
                        className="h-5 w-5 shrink-0 rounded-full ring-1 ring-ink/15"
                        style={{ backgroundColor: activeColour.hexCode || '#e7e0d5' }}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">
                          {titleCase(activeColour.name)}
                        </p>
                        <p className="text-[10px] text-ink-faint">
                          {activeSoldOut
                            ? 'Out of stock'
                            : `${activeColour.availableBundles} ${bundled ? 'bundles' : 'pcs'}`}
                        </p>
                      </div>
                      <ColourUnitsInput
                        value={activeUnits}
                        max={activeColour.availableBundles}
                        disabled={activeSoldOut}
                        label={`${bundled ? 'Bundles' : 'Quantity'} of ${activeColour.name}`}
                        onChange={(next) => setColourUnits(activeColour.colourId, next)}
                      />
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-ink-muted">Tap a colour to set quantity.</p>
                  )}
                </div>
              )
            })()}

            <div className="space-y-3">
              {!colourTracked && (
                <div className="flex items-center justify-between gap-3">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-ink" htmlFor="product-qty">
                    {bundled ? 'Bundles' : 'Quantity'}
                  </label>
                  {bundled && (
                    <span className="text-xs text-ink-muted">{formatBundleBreakdown(qty, scoped)}</span>
                  )}
                </div>
              )}

              {!colourTracked && (
                <QuantityInput
                  id="product-qty"
                  min={minUnits}
                  max={maxUnits}
                  value={qty}
                  onChange={setQty}
                />
              )}

              <div className="flex items-center gap-2">
                {pricesVisible && (
                  <Tooltip label={added ? 'Added to cart' : 'Add to cart'} side="top">
                    <motion.button
                      ref={cartBtnRef}
                      key={shakeKey}
                      type="button"
                      onClick={handleAddToCart}
                      disabled={!canAdd}
                      animate={shakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
                      transition={{ duration: 0.4 }}
                      className="inline-flex h-11 min-w-[7.5rem] flex-1 items-center justify-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                        <path d="M3 6h18" />
                        <path d="M16 10a4 4 0 0 1-8 0" />
                      </svg>
                      {added ? 'Added' : 'Add to cart'}
                    </motion.button>
                  </Tooltip>
                )}

                <Tooltip label={wished ? 'Remove from wishlist' : 'Add to wishlist'} side="top">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(product.id)}
                    aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      wished
                        ? 'border-brand bg-brand text-white'
                        : 'border-outline bg-white text-ink hover:border-brand hover:text-brand'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </button>
                </Tooltip>

                <Tooltip label="Enquire on WhatsApp" side="top">
                  <button
                    type="button"
                    onClick={onWhatsAppClick}
                    aria-label="Enquire on WhatsApp"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25d366] text-white transition hover:bg-[#1faa54]"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
                    </svg>
                  </button>
                </Tooltip>

                <Tooltip label="More in collection" side="top">
                  <Link
                    to={`/${categoryId}`}
                    aria-label="More in collection"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-outline bg-white text-ink transition hover:border-brand hover:text-brand"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                    </svg>
                  </Link>
                </Tooltip>

                {added && (
                  <Link to="/cart" className="ml-1 text-xs font-semibold text-brand hover:text-brand-dark">
                    View cart →
                  </Link>
                )}
              </div>

              {overrunNote && (
                <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800">
                  {overrunNote}
                </p>
              )}
            </div>

            <ul className="flex flex-wrap gap-2">
              {trust.map((item) => (
                <li
                  key={item.title}
                  className="inline-flex min-w-0 flex-1 items-center gap-2 rounded-full border border-outline bg-white px-3 py-2"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d={item.icon} />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-ink">{item.title}</span>
                    <span className="block truncate text-[10px] text-ink-faint">{item.desc}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="overflow-hidden rounded-2xl border border-outline bg-white">
              {Object.keys(product.specifications).length > 0 && (
                <details className="group border-b border-outline" open>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-ink transition hover:bg-canvas-warm/60 [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <path d="M14 2v6h6M8 13h8M8 17h5" />
                        </svg>
                      </span>
                      Specifications
                    </span>
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-high text-xs text-ink-faint transition group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <dl className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
                    {Object.entries(product.specifications).map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-canvas-warm/70 px-3 py-2.5">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                          {titleCase(label)}
                        </dt>
                        <dd className="mt-0.5 text-sm font-medium text-ink">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-ink transition hover:bg-canvas-warm/60 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 8v4l2.5 2.5" />
                      </svg>
                    </span>
                    Ordering information
                  </span>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-high text-xs text-ink-faint transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="px-4 pb-4 text-sm leading-relaxed text-ink-muted">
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
