import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Product } from '@/types'
import { getProductGallery } from '@/lib/images'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

interface ProductGalleryProps {
  product: Product
}

type GalleryItem = {
  src: string
  kind: 'image' | 'video'
}

const VIDEO_EXT = /\.(mp4|webm|ogg|mov)(\?|$)/i

function isVideoSrc(src: string) {
  return VIDEO_EXT.test(src)
}

function toGalleryItems(sources: string[]): GalleryItem[] {
  return sources.map((src) => ({
    src,
    kind: isVideoSrc(src) ? 'video' : 'image',
  }))
}

export function ProductGallery({ product }: ProductGalleryProps) {
  const items = useMemo(() => toGalleryItems(getProductGallery(product)), [product])
  const reduced = usePrefersReducedMotion()
  const [active, setActive] = useState(0)

  useEffect(() => {
    setActive(0)
  }, [product.id])

  const current = items[active] ?? items[0]
  if (!current) return null

  const showMedia = (index: number, event?: MouseEvent) => {
    event?.preventDefault()
    event?.stopPropagation()
    setActive(index)
  }

  const prev = (event?: MouseEvent) => {
    event?.preventDefault()
    event?.stopPropagation()
    setActive((index) => (index - 1 + items.length) % items.length)
  }

  const next = (event?: MouseEvent) => {
    event?.preventDefault()
    event?.stopPropagation()
    setActive((index) => (index + 1) % items.length)
  }

  return (
    <div className="mx-auto w-full max-w-[340px] sm:max-w-[380px] lg:mx-0">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-[#f4f1ec] ring-1 ring-outline">
        <AnimatePresence mode="wait">
          {current.kind === 'video' ? (
            <motion.video
              key={current.src}
              src={current.src}
              controls
              playsInline
              preload="metadata"
              className="absolute inset-0 h-full w-full object-contain bg-black"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduced ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
          ) : (
            <motion.img
              key={current.src}
              data-fly-image
              src={current.src}
              alt={product.name}
              draggable={false}
              className="absolute inset-0 h-full w-full object-contain p-2"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduced ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
          )}
        </AnimatePresence>

        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Previous media"
              className="absolute left-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-base text-ink shadow-sm ring-1 ring-ink/10 transition hover:bg-white"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next media"
              className="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-base text-ink shadow-sm ring-1 ring-ink/10 transition hover:bg-white"
            >
              ›
            </button>
            <span className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink/80 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white">
              {active + 1} / {items.length}
            </span>
          </>
        )}
      </div>

      {items.length > 1 && (
        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-0.5">
          {items.map((item, index) => (
            <button
              key={`${item.src}-${index}`}
              type="button"
              onClick={(event) => showMedia(index, event)}
              aria-label={item.kind === 'video' ? `Show video ${index + 1}` : `Show image ${index + 1}`}
              aria-current={active === index}
              className={`relative h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-[#f4f1ec] transition ${
                active === index
                  ? 'ring-2 ring-ink ring-offset-1'
                  : 'opacity-65 ring-1 ring-outline hover:opacity-100'
              }`}
            >
              {item.kind === 'video' ? (
                <>
                  <video
                    src={item.src}
                    muted
                    preload="metadata"
                    className="pointer-events-none h-full w-full object-cover"
                    aria-hidden
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-ink/35">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/95 text-[9px] text-ink">
                      ▶
                    </span>
                  </span>
                </>
              ) : (
                <img
                  src={item.src}
                  alt=""
                  draggable={false}
                  className="pointer-events-none h-full w-full object-cover"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
