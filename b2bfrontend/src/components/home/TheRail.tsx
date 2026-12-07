import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Product } from '@/types'
import { getProductImage } from '@/lib/images'
import { titleCase } from '@/lib/format'
import { ProductPrice } from '@/components/ui/ProductPrice'
import { useAccess } from '@/context/AccessContext'
import { useHomeProducts } from '@/components/home/useHomeProducts'
import { useFlyToCart } from '@/hooks/useFlyToCart'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { isTheRailEnabled } from '@/lib/featureFlags'
import {
  getMaxOrderUnits,
  getMinOrderPieces,
  hasColours,
  isBundledProduct,
  isProductOrderable,
  scopeToColour,
} from '@/lib/quantity'
import { productPath } from '@/lib/api'
import { Link } from 'react-router-dom'

function HangerSvg({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 40" className={className} aria-hidden>
      <circle cx="60" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M60 10.5 V16 M18 34 Q60 18 102 34"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function productBlurb(product: Product) {
  const fabric = product.specifications?.Fabric || product.specifications?.fabric
  const work = product.specifications?.Work || product.specifications?.work
  const bits = [product.category.name, fabric, work].filter(Boolean)
  return bits.slice(0, 2).join(' · ') || 'Wholesale ready-to-ship style'
}

type RailItemProps = {
  product: Product
  index: number
  selected: boolean
  dimmed: boolean
  reduced: boolean
  onSelect: () => void
  itemRef: (el: HTMLButtonElement | null) => void
}

function RailItem({ product, index, selected, dimmed, reduced, onSelect, itemRef }: RailItemProps) {
  const image = getProductImage(product)
  const swayDelay = (index % 7) * 0.35

  return (
    <motion.button
      ref={itemRef}
      type="button"
      data-rail-item
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${titleCase(product.name)}. ${selected ? 'Selected' : 'Click to view details'}`}
      style={{ touchAction: 'pan-y' }}
      animate={{
        opacity: dimmed ? 0.25 : 1,
        scale: selected ? 1.12 : 1,
        y: selected ? -12 : 0,
        zIndex: selected ? 5 : 1,
      }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={`group relative flex w-[9.5rem] shrink-0 flex-col items-center outline-none sm:w-[11rem] md:w-[12.5rem] ${
        dimmed ? 'pointer-events-none' : ''
      }`}
    >
      <motion.div
        className="flex w-full flex-col items-center origin-[50%_8px]"
        animate={
          reduced
            ? undefined
            : selected
              ? { rotate: [0, -3, 2.5, -1.5, 0] }
              : { rotate: [-2, 2, -2] }
        }
        whileHover={reduced || selected ? undefined : { rotate: [-4, 4, -3, 3, 0], y: -6 }}
        transition={
          selected
            ? { duration: 1.1, ease: [0.22, 1, 0.36, 1] }
            : { duration: 4.2 + (index % 3) * 0.4, repeat: Infinity, ease: 'easeInOut', delay: swayDelay }
        }
      >
        <HangerSvg className="h-9 w-[4.5rem] text-ink/55 sm:h-10 sm:w-20" />
        <div className="-mt-1 w-[78%]">
          <img
            data-fly-image
            src={image}
            alt=""
            draggable={false}
            className="mx-auto max-h-[220px] w-full object-contain drop-shadow-[0_18px_28px_rgba(20,20,20,0.28)] sm:max-h-[260px] md:max-h-[300px]"
          />
        </div>
      </motion.div>
      <span className="mt-3 line-clamp-2 px-1 text-center text-[11px] font-medium leading-snug text-ink sm:text-xs">
        {titleCase(product.name)}
      </span>
    </motion.button>
  )
}

function DetailPanel({
  product,
  onClose,
  onAdded,
}: {
  product: Product
  onClose: () => void
  onAdded: () => void
}) {
  const { pricesVisible } = useAccess()
  const { flyAdd, shakeKey } = useFlyToCart()
  const colourTracked = hasColours(product)
  const colours = product.colours ?? []
  const [colourId, setColourId] = useState(
    () => colours.find((c) => c.availableBundles > 0)?.colourId ?? colours[0]?.colourId,
  )
  const scoped = scopeToColour(product, colourId)
  const available = colourTracked
    ? Boolean(colourId && (colours.find((c) => c.colourId === colourId)?.availableBundles ?? 0) > 0)
    : isProductOrderable(product)
  const [added, setAdded] = useState(false)
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  )

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const handleAdd = () => {
    if (!available) return
    if (colourTracked && !colourId) return
    const imageEl = document.querySelector<HTMLElement>(
      `[data-rail-item][aria-pressed="true"] [data-fly-image]`,
    )
    const from = imageEl?.getBoundingClientRect() ?? null
    const result = flyAdd(product, getMinOrderPieces(scoped), colourId, {
      imageUrl: getProductImage(product),
      from,
      mode: 'drop',
      bagOrigin: from
        ? { x: from.left + from.width / 2, y: Math.min(window.innerHeight - 100, from.bottom + 48) }
        : undefined,
    })
    if (result === 'added') {
      setAdded(true)
      onAdded()
      window.setTimeout(() => setAdded(false), 1600)
    }
  }

  const panel = (
    <motion.aside
      role="dialog"
      aria-label={`${titleCase(product.name)} details`}
      initial={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
      animate={isMobile ? { y: 0 } : { x: 0, opacity: 1 }}
      exit={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
      className={
        isMobile
          ? 'fixed inset-x-0 bottom-0 z-40 max-h-[78vh] overflow-y-auto rounded-t-3xl border border-outline bg-white p-5 shadow-elevated'
          : 'absolute inset-y-6 right-0 z-20 flex w-[min(100%,22rem)] flex-col justify-center border-l border-outline bg-white/95 p-6 backdrop-blur-md md:p-8'
      }
    >
      {isMobile && (
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-ink/15" aria-hidden />
      )}
      <p className="label-caps text-[10px] text-ink-faint">{product.category.name}</p>
      <h3 className="mt-2 font-accent text-2xl leading-tight text-ink md:text-3xl">
        {titleCase(product.name)}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{productBlurb(product)}</p>
      <div className="mt-4">
        <ProductPrice item={scoped} visible={pricesVisible} size="md" />
      </div>

      {colourTracked && (
        <div className="mt-5">
          <p className="label-caps text-[10px] text-ink">Colour</p>
          <div className="mt-2 flex flex-wrap gap-2" role="listbox" aria-label="Choose colour">
            {colours.map((colour) => {
              const inStock = colour.availableBundles > 0
              const active = colour.colourId === colourId
              return (
                <button
                  key={colour.colourId}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={!inStock}
                  onClick={() => setColourId(colour.colourId)}
                  title={inStock ? colour.name : `${colour.name} (out of stock)`}
                  className={`h-8 w-8 rounded-full ring-2 transition ${
                    active ? 'ring-brand ring-offset-2' : 'ring-ink/15'
                  } ${inStock ? '' : 'opacity-30'}`}
                  style={{ backgroundColor: colour.hexCode || '#e7e0d5' }}
                />
              )
            })}
          </div>
        </div>
      )}

      <p className="mt-4 text-xs text-ink-muted">
        {available
          ? isBundledProduct(scoped)
            ? `${getMaxOrderUnits(scoped)} bundles available`
            : `${scoped.stock.total} available`
          : 'Out of stock'}
      </p>

      <div className="mt-6 flex flex-col gap-2">
        {pricesVisible && (
          <motion.button
            key={shakeKey}
            type="button"
            disabled={!available}
            onClick={handleAdd}
            animate={shakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
            transition={{ duration: 0.4 }}
            className="label-caps h-12 rounded-full bg-brand text-[11px] text-white disabled:opacity-40"
          >
            {added ? 'Added to bag ✓' : 'Add to bag'}
          </motion.button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="label-caps h-11 rounded-full border border-outline text-[11px] text-ink hover:border-ink"
        >
          Back to rail
        </button>
        <Link
          to={productPath(product)}
          className="text-center text-xs text-ink-muted underline-offset-2 hover:text-brand hover:underline"
        >
          View full details
        </Link>
      </div>
    </motion.aside>
  )

  if (isMobile) {
    return (
      <>
        <motion.button
          type="button"
          aria-label="Close details"
          className="fixed inset-0 z-30 bg-ink/35"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        />
        {panel}
      </>
    )
  }

  return panel
}

/** Luxury hangers rail — featured products from the existing catalogue pool. */
export function TheRail() {
  const { bestsellers, newArrivals, loading } = useHomeProducts()
  const reduced = usePrefersReducedMotion()
  const trackRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const drag = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false })
  const momentum = useRef({ vx: 0, lastX: 0, lastT: 0, raf: 0 })
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const products = (bestsellers.length ? bestsellers : newArrivals).slice(0, 10)
  const selected = products.find((p) => p.id === selectedId) ?? null

  const stopMomentum = useCallback(() => {
    if (momentum.current.raf) cancelAnimationFrame(momentum.current.raf)
    momentum.current.raf = 0
  }, [])

  const glide = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    const step = () => {
      el.scrollLeft += momentum.current.vx
      momentum.current.vx *= 0.94
      if (Math.abs(momentum.current.vx) < 0.15) {
        momentum.current.raf = 0
        return
      }
      momentum.current.raf = requestAnimationFrame(step)
    }
    stopMomentum()
    momentum.current.raf = requestAnimationFrame(step)
  }, [stopMomentum])

  useEffect(() => () => stopMomentum(), [stopMomentum])

  const onPointerDown = (event: ReactPointerEvent) => {
    const el = trackRef.current
    if (!el || selectedId) return
    stopMomentum()
    drag.current = {
      active: true,
      startX: event.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    }
    momentum.current = { vx: 0, lastX: event.clientX, lastT: performance.now(), raf: 0 }
    el.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent) => {
    const el = trackRef.current
    if (!el || !drag.current.active) return
    const dx = event.clientX - drag.current.startX
    if (Math.abs(dx) > 6) drag.current.moved = true
    el.scrollLeft = drag.current.scrollLeft - dx
    const now = performance.now()
    const dt = Math.max(1, now - momentum.current.lastT)
    momentum.current.vx = ((event.clientX - momentum.current.lastX) / dt) * -16
    momentum.current.lastX = event.clientX
    momentum.current.lastT = now
  }

  const onPointerUp = (event: ReactPointerEvent) => {
    const el = trackRef.current
    if (!el || !drag.current.active) return
    drag.current.active = false
    try {
      el.releasePointerCapture(event.pointerId)
    } catch {
      /* already released */
    }
    if (!drag.current.moved) return
    glide()
  }

  const onWheel = (event: ReactWheelEvent) => {
    const el = trackRef.current
    if (!el || selectedId) return
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      el.scrollLeft += event.deltaY
      event.preventDefault()
    }
  }

  const selectProduct = (product: Product, index: number) => {
    if (drag.current.moved) return
    setSelectedId(product.id)
    const el = trackRef.current
    const item = itemRefs.current[index]
    if (el && item) {
      const left = item.offsetLeft - el.clientWidth / 2 + item.offsetWidth / 2
      el.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' })
    }
  }

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape' && selectedId) {
      setSelectedId(null)
      return
    }
    if (!products.length) return
    const current = products.findIndex((p) => p.id === selectedId)
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      const next = Math.min(products.length - 1, Math.max(0, current) + 1)
      selectProduct(products[next], next)
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = Math.max(0, (current < 0 ? 0 : current) - 1)
      selectProduct(products[next], next)
    }
  }

  if (!isTheRailEnabled || loading || products.length === 0) return null

  return (
    <section
      className="relative overflow-hidden bg-canvas-warm py-16 md:py-24"
      aria-labelledby="the-rail-heading"
      onKeyDown={onKeyDown}
    >
      <div className="mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
        <div className="max-w-2xl">
          <h2
            id="the-rail-heading"
            className="font-accent text-4xl tracking-tight text-ink md:text-5xl lg:text-6xl"
          >
            The Rail
          </h2>
          <p className="mt-3 text-xs tracking-[0.18em] text-ink-faint sm:text-[11px]">
            CLICK A PIECE TO TAKE IT DOWN · DRAG TO LOOK AROUND
          </p>
        </div>
      </div>

      <div className="relative mt-10 md:mt-14">
        {/* Metal rail */}
        <div
          className="pointer-events-none absolute inset-x-0 top-[2.15rem] z-0 h-px bg-gradient-to-r from-transparent via-ink/35 to-transparent shadow-[0_6px_14px_rgba(20,20,20,0.18)] sm:top-[2.35rem]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-x-[8%] top-[2.15rem] z-0 h-3 bg-gradient-to-b from-ink/10 to-transparent blur-sm sm:top-[2.35rem]"
          aria-hidden
        />

        <div
          ref={trackRef}
          data-rail-track
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          className="hide-scrollbar relative z-10 flex cursor-grab snap-x snap-mandatory gap-6 overflow-x-auto px-[12vw] pb-8 pt-2 active:cursor-grabbing sm:gap-10 md:gap-14 md:px-[18vw]"
        >
          {products.map((product, index) => (
            <div key={product.id} className="snap-center">
              <RailItem
                product={product}
                index={index}
                selected={product.id === selectedId}
                dimmed={Boolean(selectedId && product.id !== selectedId)}
                reduced={reduced}
                onSelect={() => selectProduct(product, index)}
                itemRef={(el) => {
                  itemRefs.current[index] = el
                }}
              />
            </div>
          ))}
        </div>

        <AnimatePresence>
          {selected ? (
            <DetailPanel
              key={selected.id}
              product={selected}
              onClose={() => setSelectedId(null)}
              onAdded={() => {
                /* hanger stays; selection can remain */
              }}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  )
}
