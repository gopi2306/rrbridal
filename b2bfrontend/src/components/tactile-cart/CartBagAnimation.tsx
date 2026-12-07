import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { ShoppingBagIcon } from '@/components/tactile-cart/ShoppingBagIcon'
import {
  emitBadgePop,
  getCartTargetRect,
  subscribeFlyToCart,
  type FlyToCartRequest,
} from '@/components/tactile-cart/flyToCartBus'
import { isTactileCartEnabled } from '@/lib/featureFlags'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

type ActiveFly = FlyToCartRequest & {
  bagX: number
  bagY: number
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function quadPoint(
  t: number,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
) {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  }
}

function FlyClone({
  event,
  reduced,
  onDone,
}: {
  event: ActiveFly
  reduced: boolean
  onDone: () => void
}) {
  const start = useMemo(
    () => ({
      x: event.from.left + event.from.width / 2,
      y: event.from.top + event.from.height / 2,
      w: Math.max(48, event.from.width),
      h: Math.max(64, event.from.height),
    }),
    [event.from],
  )

  const bagCenter = useMemo(() => ({ x: event.bagX, y: event.bagY }), [event.bagX, event.bagY])
  const control = useMemo(
    () => ({
      x: lerp(start.x, bagCenter.x, 0.45) + (start.x < bagCenter.x ? -48 : 48),
      y: Math.min(start.y, bagCenter.y) - 90,
    }),
    [start, bagCenter],
  )

  const progress = useMotionValue(0)
  const bagScale = useMotionValue(0)
  const bagSquash = useMotionValue(1)
  const bagOpacity = useMotionValue(1)
  const cloneOpacity = useMotionValue(1)
  const bagTravelX = useMotionValue(bagCenter.x)
  const bagTravelY = useMotionValue(bagCenter.y)

  const cloneX = useTransform(progress, (t) => {
    if (event.mode === 'drop') return lerp(start.x, bagCenter.x, t)
    return quadPoint(t, start, control, bagCenter).x
  })
  const cloneY = useTransform(progress, (t) => {
    if (event.mode === 'drop') return lerp(start.y, bagCenter.y + 12, t)
    return quadPoint(t, start, control, bagCenter).y
  })
  const cloneScale = useTransform(progress, [0, 1], [1, 0.22])
  const cloneRotate = useTransform(progress, [0, 1], [0, event.mode === 'drop' ? 10 : -16])
  const cloneLeft = useTransform([cloneX, cloneScale], ([x, s]) => Number(x) - (start.w * Number(s)) / 2)
  const cloneTop = useTransform([cloneY, cloneScale], ([y, s]) => Number(y) - (start.h * Number(s)) / 2)
  const cloneWidth = useTransform(cloneScale, (s) => start.w * s)
  const cloneHeight = useTransform(cloneScale, (s) => start.h * s)

  const bagLeft = useTransform([bagTravelX, bagScale], ([x, s]) => Number(x) - 36 * Number(s))
  const bagTop = useTransform([bagTravelY, bagScale, bagSquash], ([y, s, sq]) => {
    return Number(y) - 42 * Number(s) * Number(sq)
  })

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      bagTravelX.set(bagCenter.x)
      bagTravelY.set(bagCenter.y)

      if (reduced) {
        await animate(bagScale, 1, { duration: 0.18 })
        await animate(progress, 1, { duration: 0.28 })
        await animate(cloneOpacity, 0, { duration: 0.12 })
        emitBadgePop()
        if (!cancelled) onDone()
        return
      }

      await animate(bagScale, 1, { type: 'spring', stiffness: 420, damping: 18 })
      await animate(progress, 1, { duration: 0.9, ease: [0.65, 0, 0.35, 1] })
      await animate(cloneOpacity, 0, { duration: 0.1 })

      await animate(bagSquash, 0.88, { duration: 0.08 })
      await animate(bagSquash, 1.06, { duration: 0.12 })
      await animate(bagSquash, 1, { duration: 0.1 })

      if (event.mode === 'fly') {
        const target = getCartTargetRect()
        const endX = target ? target.left + target.width / 2 : window.innerWidth - 48
        const endY = target ? target.top + target.height / 2 : 24
        const fromX = bagCenter.x
        const fromY = bagCenter.y
        await animate(0, 1, {
          duration: 0.55,
          ease: [0.4, 0, 0.2, 1],
          onUpdate: (t) => {
            bagTravelX.set(lerp(fromX, endX, t))
            bagTravelY.set(lerp(fromY, endY, t))
            bagScale.set(lerp(1, 0.22, t))
            bagOpacity.set(lerp(1, 0.1, t))
          },
        })
      } else {
        await animate(bagOpacity, 0, { duration: 0.32, delay: 0.08 })
      }

      emitBadgePop()
      if (!cancelled) onDone()
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [
    bagCenter.x,
    bagCenter.y,
    bagOpacity,
    bagScale,
    bagSquash,
    bagTravelX,
    bagTravelY,
    cloneOpacity,
    event.id,
    event.mode,
    onDone,
    progress,
    reduced,
  ])

  return (
    <>
      <motion.img
        src={event.imageUrl}
        alt=""
        aria-hidden
        className="pointer-events-none fixed z-[90] rounded-md object-cover shadow-elevated"
        style={{
          left: cloneLeft,
          top: cloneTop,
          width: cloneWidth,
          height: cloneHeight,
          opacity: cloneOpacity,
          rotate: cloneRotate,
        }}
      />
      <motion.div
        className="pointer-events-none fixed z-[91]"
        style={{
          left: bagLeft,
          top: bagTop,
          width: 72,
          height: 84,
          scale: bagScale,
          scaleY: bagSquash,
          opacity: bagOpacity,
        }}
      >
        <ShoppingBagIcon className="h-full w-full drop-shadow-lg" />
      </motion.div>
    </>
  )
}

/** Portal host for fly-to-bag clones. Mount once in Layout when the flag is on. */
export function CartBagAnimation() {
  const reduced = usePrefersReducedMotion()
  const [queue, setQueue] = useState<ActiveFly[]>([])

  useEffect(() => {
    if (!isTactileCartEnabled) return
    return subscribeFlyToCart((payload) => {
      const bagX = payload.bagOrigin?.x ?? payload.from.left + payload.from.width * 0.72
      const bagY =
        payload.bagOrigin?.y ??
        (payload.mode === 'drop'
          ? Math.min(window.innerHeight - 110, payload.from.bottom + 40)
          : payload.from.top + payload.from.height * 0.55)
      setQueue((prev) => [...prev, { ...payload, bagX, bagY }])
    })
  }, [])

  if (!isTactileCartEnabled || typeof document === 'undefined') return null

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]" aria-hidden>
      {queue.map((event) => (
        <FlyClone
          key={event.id}
          event={event}
          reduced={reduced}
          onDone={() => setQueue((prev) => prev.filter((item) => item.id !== event.id))}
        />
      ))}
    </div>,
    document.body,
  )
}
