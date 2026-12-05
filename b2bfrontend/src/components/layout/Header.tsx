import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useShop } from '@/context/ShopContext'
import { useSiteContent } from '@/context/SiteContentContext'
import { SiteMenu } from '@/components/layout/SiteMenu'
import { mediaSrc } from '@/lib/media'

function CartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  )
}

function HeartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  )
}

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
      {count > 99 ? '99+' : count}
    </span>
  )
}

const ICON_BTN =
  'relative flex h-10 w-10 items-center justify-center rounded-full transition-colors'

export function Header() {
  const barRef = useRef<HTMLElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { cartCount, wishlistCount } = useShop()
  const { branding } = useSiteContent()
  const location = useLocation()
  // Transparent, white-icon header floats over the home hero; elsewhere (or once scrolled) it gets a solid bar.
  const isHome = location.pathname === '/'
  const overHero = isHome && !scrolled
  const iconTone = overHero
    ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] hover:bg-white/15'
    : 'text-ink hover:bg-surface-high hover:text-brand'

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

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

  return (
    <>
      <header
        ref={barRef}
        className={`top-0 z-50 w-full border-b transition-[background-color,box-shadow,border-color] duration-300 ${
          isHome ? 'fixed inset-x-0' : 'sticky'
        } ${
          overHero
            ? 'border-transparent bg-transparent'
            : `bg-white/95 backdrop-blur-md ${
                scrolled ? 'border-outline shadow-[0_8px_24px_-16px_rgba(0,0,0,0.25)]' : 'border-outline/70'
              }`
        }`}
      >
        <div className="mx-auto flex h-[4.5rem] max-w-container-max items-center justify-between gap-4 px-margin-mobile md:h-24 md:px-margin-desktop">
          <Link to="/" className="flex items-center" aria-label={branding.name}>
            <img
              src={mediaSrc(branding.logoUrl)}
              alt={branding.name}
              className="h-12 w-auto md:h-16"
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

          <div className="flex items-center justify-end gap-0.5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className={`${ICON_BTN} ${iconTone}`}
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-label="Open menu"
            >
              <MenuIcon />
            </button>
            <Link
              to="/wishlist"
              className={`${ICON_BTN} ${iconTone} hidden sm:flex`}
              aria-label={wishlistCount > 0 ? `Wishlist, ${wishlistCount} items` : 'Wishlist'}
            >
              <HeartIcon />
              <CountBadge count={wishlistCount} />
            </Link>
            <Link
              to="/cart"
              className={`${ICON_BTN} ${iconTone}`}
              aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : 'Cart'}
            >
              <CartIcon />
              <CountBadge count={cartCount} />
            </Link>
          </div>
        </div>
      </header>

      <SiteMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  )
}
