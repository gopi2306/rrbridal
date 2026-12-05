import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
} from 'framer-motion'
import type { Product } from '@/types'
import { getProductGallery } from '@/lib/images'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

interface ProductGalleryProps {
  product: Product
}

type ViewMode = '360' | 'photos'

const AUTO_SPEED = 0.32 // degrees per 16.7ms frame while auto-rotating
const DRAG_SENSITIVITY = 0.5 // degrees per pixel dragged

const mod = (n: number, m: number) => ((n % m) + m) % m

/** Arrange the photos around the turntable. Few photos are repeated so the column closes cleanly. */
function buildFaces(imageCount: number): number[] {
  if (imageCount <= 1) return [0, 0]
  const base = Array.from({ length: imageCount }, (_, i) => i)
  return imageCount >= 4 ? base : [...base, ...base]
}

/* ───────────────────────────── 360° turntable ───────────────────────────── */

interface TurntableProps {
  images: string[]
  alt: string
  reduced: boolean
  initialImage: number
  focusRequest: { image: number; nonce: number }
  onImageChange: (index: number) => void
}

function Turntable({ images, alt, reduced, initialImage, focusRequest, onImageChange }: TurntableProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const sliderRef = useRef<HTMLInputElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [playing, setPlaying] = useState(!reduced)
  const [touched, setTouched] = useState(false)

  const faces = useMemo(() => buildFaces(images.length), [images.length])
  const count = faces.length
  const step = 360 / count
  const flat = images.length <= 1

  // Start on the face that matches the currently selected thumbnail.
  const startAngle = useRef(-Math.max(0, faces.indexOf(initialImage)) * step).current
  const angle = useMotionValue(startAngle)
  const playingRef = useRef(playing)
  const velocityRef = useRef(0)
  const dragRef = useRef({ active: false, x: 0 })
  const tweenRef = useRef<ReturnType<typeof animate> | null>(null)
  const lastImageRef = useRef(initialImage)

  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Face geometry: every face is 3:4, sized to sit comfortably inside the stage.
  const faceH = Math.min(size.h * 0.84, size.w * 0.64 * (4 / 3))
  const faceW = faceH * 0.75
  const radius = flat ? 0 : faceW / 2 / Math.tan(Math.PI / count)

  useMotionValueEvent(angle, 'change', (value) => {
    const faceIndex = mod(Math.round(-value / step), count)
    const imageIndex = faces[faceIndex]
    if (imageIndex !== lastImageRef.current) {
      lastImageRef.current = imageIndex
      onImageChange(imageIndex)
    }
    if (sliderRef.current) sliderRef.current.value = String(mod(value, 360))
  })

  // Auto-rotation + drag inertia.
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(48, now - last)
      last = now
      const frames = dt / 16.67
      if (!dragRef.current.active && !tweenRef.current) {
        if (playingRef.current) {
          velocityRef.current += (AUTO_SPEED - velocityRef.current) * Math.min(1, dt * 0.004)
        } else {
          velocityRef.current *= Math.pow(0.94, frames)
        }
        if (Math.abs(velocityRef.current) > 0.002) {
          angle.set(angle.get() + velocityRef.current * frames)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [angle])

  const stopTween = () => {
    tweenRef.current?.stop()
    tweenRef.current = null
  }

  const rotateTo = (target: number) => {
    stopTween()
    velocityRef.current = 0
    const controls = animate(angle, target, {
      duration: reduced ? 0 : 0.9,
      ease: [0.16, 1, 0.3, 1],
    })
    tweenRef.current = controls
    controls.then(() => {
      if (tweenRef.current === controls) tweenRef.current = null
    })
  }

  // Thumbnail → rotate to the nearest face that shows that photo.
  const handledNonce = useRef(focusRequest.nonce)
  useEffect(() => {
    if (focusRequest.nonce === handledNonce.current) return
    handledNonce.current = focusRequest.nonce
    const current = angle.get()
    let best = current
    let bestDistance = Infinity
    faces.forEach((image, faceIndex) => {
      if (image !== focusRequest.image) return
      const desired = -faceIndex * step
      const adjusted = desired + 360 * Math.round((current - desired) / 360)
      const distance = Math.abs(adjusted - current)
      if (distance < bestDistance) {
        bestDistance = distance
        best = adjusted
      }
    })
    setPlaying(false)
    rotateTo(best)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-drag]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    stopTween()
    dragRef.current = { active: true, x: e.clientX }
    velocityRef.current = 0
    setPlaying(false)
    setTouched(true)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const delta = (e.clientX - dragRef.current.x) * DRAG_SENSITIVITY
    dragRef.current.x = e.clientX
    angle.set(angle.get() + delta)
    velocityRef.current = velocityRef.current * 0.55 + delta * 0.45
  }

  const endDrag = () => {
    dragRef.current.active = false
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      setPlaying(false)
      setTouched(true)
      rotateTo(angle.get() + (e.key === 'ArrowRight' ? step : -step))
    }
  }

  const ready = size.w > 0 && size.h > 0

  return (
    <div
      ref={stageRef}
      role="group"
      tabIndex={0}
      aria-label={`${alt} — 360 degree view. Drag or use the arrow keys to rotate.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      className="relative h-full w-full cursor-grab touch-pan-y select-none overflow-hidden outline-none [perspective:1600px] focus-visible:ring-2 focus-visible:ring-ink/40 active:cursor-grabbing"
    >
      {/* floor glow + contact shadow */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-[radial-gradient(ellipse_70%_90%_at_50%_100%,rgb(0_0_0/0.07),transparent_70%)]"
        aria-hidden
      />
      {ready && (
        <>
          <div
            className="pointer-events-none absolute left-1/2 rounded-[50%] bg-black/25 blur-xl"
            style={{
              width: faceW * 0.9,
              height: faceW * 0.12,
              top: `calc(46% + ${faceH / 2 + 10}px)`,
              marginLeft: -faceW * 0.45,
            }}
            aria-hidden
          />
          <div
            className="absolute left-1/2 top-[46%]"
            style={{ transformStyle: 'preserve-3d', transform: 'rotateX(-3deg)' }}
          >
            <motion.div
              className="absolute left-0 top-0 h-0 w-0"
              style={{ rotateY: angle, z: -radius, transformStyle: 'preserve-3d' }}
            >
              {faces.map((imageIndex, i) => (
                <div
                  key={i}
                  className={`absolute overflow-hidden bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)] ${
                    flat ? 'rounded-2xl' : ''
                  }`}
                  style={{
                    width: faceW,
                    height: faceH,
                    left: -faceW / 2,
                    top: -faceH / 2,
                    transform: `rotateY(${i * step}deg) translateZ(${radius}px)`,
                    backfaceVisibility: 'hidden',
                  }}
                >
                  <img
                    src={images[imageIndex]}
                    alt={i === 0 ? alt : ''}
                    draggable={false}
                    className="pointer-events-none h-full w-full object-cover"
                  />
                </div>
              ))}
            </motion.div>
          </div>
        </>
      )}

      {/* UI chrome */}
      <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-full bg-ink px-3.5 py-2 text-white shadow-md">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M21 12a9 9 0 1 1-3-6.7" />
          <path d="M21 4v5h-5" />
        </svg>
        <span className="label-caps text-[10px]">360° view</span>
      </div>

      <AnimatePresence>
        {!touched && (
          <motion.div
            className="pointer-events-none absolute left-1/2 top-[calc(46%+2px)] z-10 -translate-x-1/2 -translate-y-1/2"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ delay: 0.6 }}
          >
            <span className="flex items-center gap-2 rounded-full bg-white/90 px-4 py-2.5 text-xs font-medium text-ink shadow-lg backdrop-blur">
              <span aria-hidden>↔</span> Drag to rotate
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        data-no-drag
        className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-full bg-white/90 px-3 py-2 shadow-lg backdrop-blur"
      >
        <button
          type="button"
          onClick={() => {
            setPlaying((p) => !p)
            setTouched(true)
          }}
          aria-label={playing ? 'Pause rotation' : 'Start rotation'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-brand"
        >
          {playing ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>
        <input
          ref={sliderRef}
          type="range"
          min={0}
          max={360}
          step={1}
          defaultValue={mod(startAngle, 360)}
          aria-label="Rotation angle"
          onChange={(e) => {
            stopTween()
            velocityRef.current = 0
            setPlaying(false)
            setTouched(true)
            angle.set(Number(e.target.value))
          }}
          className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--color-ink)]"
        />
      </div>
    </div>
  )
}

/* ───────────────────────────── Flat photo viewer ───────────────────────────── */

interface PhotoStageProps {
  images: string[]
  alt: string
  active: number
  onChange: (index: number) => void
  reduced: boolean
}

function PhotoStage({ images, alt, active, onChange, reduced }: PhotoStageProps) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null)
  const prev = () => onChange((active - 1 + images.length) % images.length)
  const next = () => onChange((active + 1) % images.length)

  return (
    <div
      className="group relative h-full w-full overflow-hidden"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        setZoom({ x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 })
      }}
      onMouseLeave={() => setZoom(null)}
    >
      <AnimatePresence mode="wait">
        <motion.img
          key={images[active]}
          src={images[active]}
          alt={alt}
          draggable={false}
          className="h-full w-full object-contain p-3 md:p-5"
          style={{
            transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : '50% 50%',
            transform: zoom ? 'scale(1.9)' : 'scale(1)',
            transition: 'transform 0.25s ease-out',
            cursor: zoom ? 'zoom-out' : 'zoom-in',
          }}
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduced ? undefined : { opacity: 0 }}
          transition={{ duration: 0.25 }}
        />
      </AnimatePresence>

      {images.length > 1 && (
        <>
          {(['prev', 'next'] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={dir === 'prev' ? prev : next}
              aria-label={dir === 'prev' ? 'Previous image' : 'Next image'}
              className={`absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-lg text-white lg:opacity-0 lg:group-hover:opacity-100 ${
                dir === 'prev' ? 'left-3' : 'right-3'
              }`}
            >
              {dir === 'prev' ? '‹' : '›'}
            </button>
          ))}
          <span className="label-caps pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1.5 text-[10px] text-ink-muted shadow">
            {active + 1} / {images.length}
          </span>
        </>
      )}
    </div>
  )
}

/* ───────────────────────────── Gallery shell ───────────────────────────── */

export function ProductGallery({ product }: ProductGalleryProps) {
  const images = useMemo(() => getProductGallery(product), [product])
  const reduced = usePrefersReducedMotion()
  const [mode, setMode] = useState<ViewMode>('360')
  const [active, setActive] = useState(0)
  const [focusRequest, setFocusRequest] = useState({ image: 0, nonce: 0 })

  useEffect(() => {
    setActive(0)
    setFocusRequest((r) => ({ image: 0, nonce: r.nonce + 1 }))
  }, [product.id])

  const selectImage = (index: number) => {
    setActive(index)
    if (mode === '360') setFocusRequest((r) => ({ image: index, nonce: r.nonce + 1 }))
  }

  return (
    <div className="flex flex-col-reverse gap-4 lg:flex-row lg:gap-5">
      {images.length > 1 && (
        <div className="hide-scrollbar flex gap-3 overflow-x-auto lg:max-h-[640px] lg:w-20 lg:shrink-0 lg:flex-col lg:overflow-y-auto">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => selectImage(i)}
              aria-label={`View image ${i + 1}`}
              aria-current={active === i}
              className={`aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-xl bg-surface-high transition-all lg:w-20 ${
                active === i
                  ? 'ring-2 ring-ink ring-offset-2'
                  : 'opacity-60 ring-1 ring-outline hover:opacity-100'
              }`}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div
          role="tablist"
          aria-label="Viewer mode"
          className="mb-3 inline-flex rounded-full bg-surface-high p-1"
        >
          {([
            ['360', '360° View'],
            ['photos', 'Photos'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`label-caps rounded-full px-4 py-2 text-[10px] transition-all ${
                mode === id ? 'bg-ink text-white shadow' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[1.75rem] bg-gradient-to-b from-[#faf8f5] to-[#efece7] ring-1 ring-outline">
          {mode === '360' ? (
            <Turntable
              key={product.id}
              images={images}
              alt={product.name}
              reduced={reduced}
              initialImage={active}
              focusRequest={focusRequest}
              onImageChange={setActive}
            />
          ) : (
            <PhotoStage
              images={images}
              alt={product.name}
              active={active}
              onChange={setActive}
              reduced={reduced}
            />
          )}
        </div>
      </div>
    </div>
  )
}
