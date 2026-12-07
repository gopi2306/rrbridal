import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useSiteContent } from '@/context/SiteContentContext'
import type { Testimonial } from '@/types'
import { FadeIn } from '@/components/ui/FadeIn'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

const AUTO_MS = 6500
const EASE = [0.16, 1, 0.3, 1] as const

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function MarqueeCard({ testimonial }: { testimonial: Testimonial }) {
  return (
    <article className="flex w-[min(82vw,320px)] shrink-0 flex-col rounded-[1.5rem] bg-white/90 p-5 shadow-soft backdrop-blur-sm sm:w-[300px] sm:p-6">
      <div className="flex gap-0.5 text-brand" aria-hidden>
        {Array.from({ length: 5 }).map((_, i) => (
          <span key={i} className="text-xs">
            ★
          </span>
        ))}
      </div>
      <p className="mt-3 line-clamp-5 text-sm leading-relaxed text-ink-muted">
        &ldquo;{testimonial.text}&rdquo;
      </p>
      <div className="mt-5 flex items-center gap-3">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white"
          aria-hidden
        >
          {initials(testimonial.name)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{testimonial.name}</p>
          {testimonial.role ? (
            <p className="truncate text-xs text-ink-faint">{testimonial.role}</p>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function MarqueeRow({
  items,
  paused,
}: {
  items: Testimonial[]
  paused: boolean
}) {
  const loop = useMemo(() => [...items, ...items], [items])

  return (
    <div className="relative overflow-hidden">
      <div
        className="flex w-max gap-4 animate-voices-marquee"
        style={{ animationPlayState: paused ? 'paused' : 'running' }}
      >
        {loop.map((item, i) => (
          <MarqueeCard key={`${item.id}-${i}`} testimonial={item} />
        ))}
      </div>
    </div>
  )
}

export function RetailVoices() {
  const { testimonials } = useSiteContent()
  const reduced = usePrefersReducedMotion()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progressKey, setProgressKey] = useState(0)

  const current = testimonials[index]

  const go = (nextIndex: number) => {
    setIndex((nextIndex + testimonials.length) % testimonials.length)
    setProgressKey((key) => key + 1)
  }

  const next = () => go(index + 1)
  const prev = () => go(index - 1)

  useEffect(() => {
    if (reduced || paused || testimonials.length < 2) return
    const timer = window.setTimeout(() => {
      setIndex((i) => (i + 1) % testimonials.length)
      setProgressKey((key) => key + 1)
    }, AUTO_MS)
    return () => window.clearTimeout(timer)
  }, [index, paused, reduced, testimonials.length])

  if (!current || testimonials.length === 0) return null

  return (
    <section className="px-margin-mobile py-10 md:px-margin-desktop md:py-16">
      <div className="mx-auto max-w-container-max overflow-hidden rounded-[2rem] bg-canvas-warm">
        <div className="grid gap-8 px-6 py-10 sm:px-10 md:grid-cols-[0.9fr_1.1fr] md:gap-12 md:px-14 md:py-16">
          <FadeIn className="flex flex-col justify-center">
            <p className="label-caps flex items-center gap-2 text-brand">
              <span className="h-px w-6 bg-brand" aria-hidden />
              Retail voices
            </p>
            <h2 className="mt-5 font-accent text-[clamp(2.25rem,4.5vw,3.75rem)] font-medium leading-[1.08] tracking-tight text-ink">
              Trusted by boutique owners &amp;{' '}
              <span className="italic text-brand">wholesalers</span>
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-muted md:text-base">
              Real feedback from trade partners who stock, reorder, and grow with us.
            </p>

            <div className="mt-8 flex items-center gap-3">
              <button
                type="button"
                onClick={prev}
                aria-label="Previous testimonial"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-brand"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next testimonial"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-outline bg-white text-ink transition-colors hover:border-brand hover:text-brand"
              >
                ›
              </button>
              <p className="ml-2 label-caps text-ink-faint">
                {String(index + 1).padStart(2, '0')} / {String(testimonials.length).padStart(2, '0')}
              </p>
            </div>
          </FadeIn>

          <div
            className="relative min-h-[280px] sm:min-h-[320px]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={() => setPaused(false)}
          >
            <AnimatePresence mode="wait">
              <motion.blockquote
                key={current.id}
                initial={reduced ? false : { opacity: 0, y: 28, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? undefined : { opacity: 0, y: -18, filter: 'blur(4px)' }}
                transition={{ duration: 0.55, ease: EASE }}
                className="flex h-full flex-col justify-between rounded-[1.75rem] bg-white p-6 shadow-soft sm:p-8 md:p-10"
              >
                <div>
                  <motion.div
                    className="flex gap-1 text-brand"
                    aria-hidden
                    initial="hidden"
                    animate="show"
                    variants={{
                      hidden: {},
                      show: { transition: { staggerChildren: reduced ? 0 : 0.06 } },
                    }}
                  >
                    {Array.from({ length: 5 }).map((_, i) => (
                      <motion.span
                        key={i}
                        className="text-sm"
                        variants={{
                          hidden: { opacity: 0, scale: 0.6, y: 6 },
                          show: { opacity: 1, scale: 1, y: 0 },
                        }}
                      >
                        ★
                      </motion.span>
                    ))}
                  </motion.div>

                  <p className="mt-5 font-accent text-xl leading-snug tracking-tight text-ink sm:text-2xl md:text-[1.7rem] md:leading-[1.35]">
                    &ldquo;{current.text.length > 220 ? `${current.text.slice(0, 220).trim()}…` : current.text}&rdquo;
                  </p>
                </div>

                <footer className="mt-8 flex items-center gap-3 border-t border-outline/60 pt-6">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white"
                    aria-hidden
                  >
                    {initials(current.name)}
                  </div>
                  <div className="min-w-0">
                    <cite className="not-italic text-base font-semibold text-ink">{current.name}</cite>
                    {current.role ? (
                      <p className="mt-0.5 text-sm text-ink-muted">{current.role}</p>
                    ) : null}
                  </div>
                </footer>
              </motion.blockquote>
            </AnimatePresence>

            {!reduced && testimonials.length > 1 ? (
              <div className="absolute inset-x-6 bottom-0 h-0.5 overflow-hidden rounded-full bg-outline/70 sm:inset-x-8 md:inset-x-10">
                <motion.div
                  key={progressKey}
                  className="h-full origin-left bg-brand"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: paused ? undefined : 1 }}
                  transition={{ duration: AUTO_MS / 1000, ease: 'linear' }}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div
          className="relative border-t border-outline/50 py-6"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-linear-to-r from-canvas-warm to-transparent sm:w-16"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-linear-to-l from-canvas-warm to-transparent sm:w-16"
            aria-hidden
          />

          {reduced ? (
            <div className="flex gap-4 overflow-x-auto px-6 hide-scrollbar sm:px-10">
              {testimonials.map((item) => (
                <MarqueeCard key={item.id} testimonial={item} />
              ))}
            </div>
          ) : (
            <div className="px-2">
              <MarqueeRow items={testimonials} paused={paused} />
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes voices-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .animate-voices-marquee {
          animation: voices-marquee 42s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-voices-marquee {
            animation: none;
          }
        }
      `}</style>
    </section>
  )
}
