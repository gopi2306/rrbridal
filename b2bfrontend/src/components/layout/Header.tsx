import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useShop } from '@/context/ShopContext'
import { useSiteContent } from '@/context/SiteContentContext'
import { SiteMenu } from '@/components/layout/SiteMenu'
import { mediaSrc } from '@/lib/media'
import { subscribeBadgePop } from '@/components/tactile-cart/flyToCartBus'
import { isTactileCartEnabled } from '@/lib/featureFlags'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { buildWhatsAppVideoCallUrl } from '@/lib/whatsapp'
import { useSiteContact } from '@/lib/site-contact'
import { Tooltip } from '@/components/ui/Tooltip'
import { FloralAccent } from '@/components/access/AccessDecor'

const NAV_LINKS = [
  { to: '/', label: 'HOME', match: (path: string) => path === '/' },
  {
    to: '/collections',
    label: 'COLLECTIONS',
    match: (path: string) =>
      path === '/collections' ||
      [
        '/half-saree',
        '/kurti-top',
        '/daily-wear-suits',
        '/daily-wear-frocks',
        '/party-wear-suits',
        '/party-wear-frocks',
      ].some((root) => path.startsWith(root)),
  },
  { to: '/about', label: 'ABOUT', match: (path: string) => path === '/about' },
  { to: '/contact', label: 'CONTACT', match: (path: string) => path === '/contact' },
] as const

function CartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  )
}

function HeartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function VideoCallIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <rect x="2" y="6" width="13" height="12" rx="2" />
      <path d="m15 10 5-3v10l-5-3" />
    </svg>
  )
}

function CountBadge({ count, pulse }: { count: number; pulse: number }) {
  const controls = useAnimationControls()
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    if (!pulse || count <= 0) return
    if (reduced) {
      void controls.start({ opacity: [1, 0.6, 1], transition: { duration: 0.25 } })
      return
    }
    void controls.start({
      scale: [1, 1.3, 1],
      transition: { duration: 0.35, ease: [0.34, 1.56, 0.64, 1] },
    })
  }, [pulse, count, controls, reduced])

  if (count <= 0) return null
  return (
    <motion.span
      animate={controls}
      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white shadow-[0_0_0_2px_rgba(255,255,255,0.9)]"
    >
      {count > 99 ? '99+' : count}
    </motion.span>
  )
}

function MenuGlyph({ open }: { open: boolean }) {
  return (
    <span className="relative block h-3.5 w-[18px]" aria-hidden>
      <span
        className={`absolute left-0 top-0 h-[1.5px] w-full origin-center rounded-full bg-current transition-transform duration-300 ${
          open ? 'translate-y-[6px] rotate-45' : ''
        }`}
      />
      <span
        className={`absolute left-0 top-[6px] h-[1.5px] w-full rounded-full bg-current transition-opacity duration-200 ${
          open ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <span
        className={`absolute left-0 top-[12px] h-[1.5px] origin-center rounded-full bg-current transition-all duration-300 ${
          open ? 'w-full -translate-y-[6px] -rotate-45' : 'w-[65%]'
        }`}
      />
    </span>
  )
}

const ICON_BTN =
  'relative flex h-9 w-9 items-center justify-center rounded-full transition-all duration-300'

export function Header() {
  const barRef = useRef<HTMLElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { cartCount, wishlistCount } = useShop()
  const { branding } = useSiteContent()
  const { whatsapp } = useSiteContact()
  const location = useLocation()
  const [badgePulse, setBadgePulse] = useState(0)
  const videoCallUrl = useMemo(() => buildWhatsAppVideoCallUrl(whatsapp), [whatsapp])
  const reduced = usePrefersReducedMotion()
  // Transparent, white-icon header floats over the home hero; elsewhere (or once scrolled) it gets a solid bar.
  const isHome = location.pathname === '/'
  const overHero = isHome && !scrolled
  const iconTone = overHero
    ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] hover:bg-white/15 hover:scale-105'
    : 'text-ink hover:bg-brand-soft hover:text-brand hover:scale-105'
  const navTone = overHero
    ? 'text-white/85 hover:text-white'
    : 'text-ink-muted hover:text-ink'
  const navActive = overHero ? 'text-white' : 'text-brand'
  const clusterTone = overHero
    ? 'border-white/25 bg-white/10 backdrop-blur-md'
    : 'border-outline/80 bg-white/90 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.35)]'

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!isTactileCartEnabled) return
    return subscribeBadgePop(() => setBadgePulse((n) => n + 1))
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const sync = () => {
      document.documentElement.style.setProperty('--header-height', `${el.offsetHeight}px`)
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const isNavActive = (match: (path: string) => boolean) => match(location.pathname)

  return (
    <>
      <header
        ref={barRef}
        className={`top-0 z-50 w-full overflow-hidden transition-[background-color,box-shadow,border-color] duration-300 ${
          isHome ? 'fixed inset-x-0' : 'sticky'
        } ${
          overHero
            ? 'border-transparent bg-transparent'
            : `border-b bg-white/95 backdrop-blur-md ${
                scrolled || !isHome
                  ? 'border-outline/80 shadow-[0_12px_32px_-20px_rgba(0,0,0,0.28)]'
                  : 'border-outline/60'
              }`
        }`}
      >
        <AnimatePresence>
          {!overHero && (
            <motion.div
              key="header-florals"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduced ? undefined : { opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="pointer-events-none absolute inset-0"
              aria-hidden
            >
              <FloralAccent tone="light" variant="bar" />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="relative mx-auto flex h-[4.5rem] max-w-container-max items-center justify-between gap-3 px-margin-mobile md:h-[5.5rem] md:gap-6 md:px-margin-desktop">
          <Link
            to="/"
            className="group relative flex shrink-0 items-center transition-transform duration-300 hover:scale-[1.02]"
            aria-label={branding.name}
          >
            <img
              src={mediaSrc(branding.logoUrl)}
              alt={branding.name}
              className="h-12 w-auto md:h-[4.25rem]"
              style={
                overHero
                  ? {
                      filter:
                        'drop-shadow(0 0 6px rgba(255,255,255,0.95)) drop-shadow(0 0 14px rgba(255,255,255,0.8))',
                    }
                  : undefined
              }
            />
          </Link>

          <AnimatePresence>
            {!overHero && (
              <motion.nav
                key="primary-nav"
                initial={reduced ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 lg:flex"
                aria-label="Primary"
              >
                {NAV_LINKS.map((link) => {
                  const active = isNavActive(link.match)
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      aria-current={active ? 'page' : undefined}
                      className={`relative px-3.5 py-2 text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors duration-300 ${
                        active ? navActive : navTone
                      }`}
                    >
                      {link.label}
                      {active && (
                        <motion.span
                          layoutId={reduced ? undefined : 'header-nav-underline'}
                          className="absolute inset-x-3.5 -bottom-0.5 h-[2px] rounded-full bg-brand"
                          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        />
                      )}
                    </Link>
                  )
                })}
              </motion.nav>
            )}
          </AnimatePresence>

          <div className="flex items-center justify-end gap-2 sm:gap-2.5">
            <AnimatePresence>
              {!overHero && (
                <motion.a
                  key="video-call"
                  href={videoCallUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={reduced ? false : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="hidden items-center gap-2 rounded-full border border-[#25D366]/30 bg-[#25D366] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white shadow-[0_10px_24px_-14px_rgba(37,211,102,0.75)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#1ebe57] md:inline-flex"
                >
                  <VideoCallIcon />
                  Video Call
                </motion.a>
              )}
            </AnimatePresence>

            <div
              className={`flex items-center gap-0.5 rounded-full border p-1 transition-[background-color,border-color,box-shadow] duration-300 ${clusterTone}`}
            >
              <Tooltip label="Menu">
                <button
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  className={`${ICON_BTN} ${iconTone}`}
                  aria-expanded={menuOpen}
                  aria-haspopup="dialog"
                  aria-label="Open menu"
                >
                  <MenuGlyph open={menuOpen} />
                </button>
              </Tooltip>

              <Tooltip label={wishlistCount > 0 ? `Wishlist (${wishlistCount})` : 'Wishlist'}>
                <Link
                  to="/wishlist"
                  className={`${ICON_BTN} ${iconTone} hidden sm:flex`}
                  aria-label={wishlistCount > 0 ? `Wishlist, ${wishlistCount} items` : 'Wishlist'}
                >
                  <HeartIcon />
                  <CountBadge count={wishlistCount} pulse={0} />
                </Link>
              </Tooltip>

              <Tooltip label={cartCount > 0 ? `Cart (${cartCount})` : 'Cart'}>
                <Link
                  to="/cart"
                  data-cart-target
                  className={`${ICON_BTN} ${iconTone}`}
                  aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : 'Cart'}
                >
                  <CartIcon />
                  <CountBadge count={cartCount} pulse={badgePulse} />
                </Link>
              </Tooltip>
            </div>
          </div>
        </div>
      </header>

      <SiteMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  )
}
