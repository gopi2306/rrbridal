import { useEffect, useState } from 'react'
import { motion, useMotionValue, useSpring } from 'framer-motion'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

type CursorMode = 'default' | 'view' | 'drag' | 'hidden'

function readMode(target: EventTarget | null): CursorMode {
  if (!(target instanceof Element)) return 'default'

  if (target.closest('input, textarea, select, [contenteditable="true"], .no-custom-cursor')) {
    return 'hidden'
  }

  const marked = target.closest('[data-cursor]')
  if (marked) {
    const value = marked.getAttribute('data-cursor')
    if (value === 'view' || value === 'drag') return value
  }

  if (target.closest('a, button, [role="button"], label[for], summary')) {
    return 'view'
  }

  return 'default'
}

/** Branded mouse pointer (replaces the system arrow on desktop). */
function PointerShape({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width="22"
      height="22"
      className={className}
      aria-hidden
    >
      <path
        d="M5 3.2 5 25.5l6.2-5.4 3.4 8.1 3.2-1.3-3.4-8.1L23.8 18.8 5 3.2Z"
        fill="currentColor"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Desktop custom mouse pointer UI — no system arrow.
 * Default: brand pointer. Hover links/products: VIEW ring. Rails: DRAG ring.
 */
export function CustomCursor() {
  const reduced = usePrefersReducedMotion()
  const [enabled, setEnabled] = useState(false)
  const [visible, setVisible] = useState(false)
  const [mode, setMode] = useState<CursorMode>('default')
  const [pressed, setPressed] = useState(false)

  const x = useMotionValue(-40)
  const y = useMotionValue(-40)
  const springX = useSpring(x, { stiffness: 650, damping: 42, mass: 0.28 })
  const springY = useSpring(y, { stiffness: 650, damping: 42, mass: 0.28 })

  useEffect(() => {
    if (reduced) return
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const sync = () => setEnabled(finePointer.matches)
    sync()
    finePointer.addEventListener('change', sync)
    return () => finePointer.removeEventListener('change', sync)
  }, [reduced])

  useEffect(() => {
    if (!enabled) return

    document.documentElement.classList.add('has-custom-cursor')

    const onMove = (event: PointerEvent) => {
      x.set(event.clientX)
      y.set(event.clientY)
      setVisible(true)
      setMode(readMode(event.target))
    }
    const onOver = (event: PointerEvent) => setMode(readMode(event.target))
    const onLeave = () => setVisible(false)
    const onDown = () => setPressed(true)
    const onUp = () => setPressed(false)

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerover', onOver, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    document.addEventListener('mouseleave', onLeave)

    return () => {
      document.documentElement.classList.remove('has-custom-cursor')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerover', onOver)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.removeEventListener('mouseleave', onLeave)
    }
  }, [enabled, x, y])

  if (!enabled) return null

  const label = mode === 'view' ? 'View' : mode === 'drag' ? 'Drag' : null
  const show = visible && mode !== 'hidden'

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[9998]"
      style={{ x: springX, y: springY }}
    >
      {/* Default branded pointer tip (hotspot at top-left of SVG). */}
      <motion.div
        className="absolute left-0 top-0 text-brand drop-shadow-[0_6px_16px_rgba(236,42,147,0.35)]"
        animate={{
          opacity: show && !label ? 1 : 0,
          scale: pressed ? 0.86 : 1,
        }}
        transition={{ type: 'spring', stiffness: 480, damping: 30 }}
      >
        <PointerShape />
      </motion.div>

      {/* Interactive VIEW / DRAG bubble — centered on hotspot. */}
      <motion.div
        className="absolute left-0 top-0 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-white shadow-[0_12px_28px_-10px_rgba(236,42,147,0.7)]"
        animate={{
          width: label ? 76 : 0,
          height: label ? 76 : 0,
          opacity: show && label ? 1 : 0,
          scale: pressed ? 0.92 : 1,
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      >
        {label ? (
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em]">{label}</span>
        ) : null}
      </motion.div>
    </motion.div>
  )
}
