import { Link } from 'react-router-dom'
import { FloralAccent, Ornament } from '@/components/access/AccessDecor'
import { useSiteContent } from '@/context/SiteContentContext'
import { mediaSrc } from '@/lib/media'
import { telHref, useSiteContact } from '@/lib/site-contact'
import { useGeneralEnquiryUrl } from '@/lib/whatsapp'

const INSTAGRAM_URL =
  'https://www.instagram.com/bilaltextiless?fqnt=MTNvN3RqbHZtemh1Nw=='

const QUICK_LINKS = [
  { to: '/about', label: 'About us' },
  { to: '/contact', label: 'Contact' },
  { to: '/enquiries', label: 'My enquiries' },
  { to: '/orders', label: 'My orders' },
  { to: '/wishlist', label: 'Wishlist' },
] as const

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  )
}

function InstagramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 3.12.14 4.59 1.6 4.73 4.73.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.14 3.12-1.6 4.59-4.73 4.73-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-3.12-.14-4.59-1.6-4.73-4.73-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85C2.56 3.83 4.02 2.37 7.15 2.23 8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 2.7.27.27 2.69.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.2 4.36 2.62 6.78 6.98 6.98C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c4.36-.2 6.78-2.62 6.98-6.98.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95C23.73 2.69 21.31.27 16.95.07 15.67.01 15.26 0 12 0Zm0 5.84A6.16 6.16 0 1 0 18.16 12 6.16 6.16 0 0 0 12 5.84ZM12 16a4 4 0 1 1 4-4 4 4 0 0 1-4 4Zm6.41-11.85a1.44 1.44 0 1 0 1.44 1.44 1.44 1.44 0 0 0-1.44-1.44Z" />
    </svg>
  )
}

export function Footer() {
  const { phone } = useSiteContact()
  const { branding } = useSiteContent()
  const whatsappUrl = useGeneralEnquiryUrl()

  return (
    <footer className="relative mt-10 overflow-hidden bg-obsidian text-inverse">
      <FloralAccent tone="dark" variant="panel" />
      <div className="relative mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
        {/* WhatsApp / Call CTA — keep as previous */}
        <div className="flex flex-col gap-10 border-b border-white/10 py-16 md:flex-row md:items-end md:justify-between md:py-20">
          <h2 className="max-w-2xl font-accent text-4xl font-medium leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Let&rsquo;s stock your store with <span className="italic text-brand">timeless</span> pieces.
          </h2>
          <div className="flex flex-wrap gap-3">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="label-caps group inline-flex items-center gap-2 rounded-full bg-white px-7 py-4 text-[11px] text-ink transition-colors hover:bg-brand hover:text-white"
            >
              WhatsApp us
              <span className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowIcon />
              </span>
            </a>
            <a
              href={telHref(phone)}
              className="label-caps inline-flex items-center rounded-full border border-white/25 px-7 py-4 text-[11px] text-white transition-colors hover:border-white hover:bg-white/10"
            >
              Call {phone}
            </a>
          </div>
        </div>

        {/* Centered navigate block */}
        <div className="flex flex-col items-center py-14 text-center md:py-16">
          <Link to="/" className="flex items-center" aria-label={branding.name}>
            <img
              src={mediaSrc(branding.logoUrl)}
              alt={branding.name}
              className="h-20 w-auto md:h-28"
              style={{
                filter:
                  'drop-shadow(0 0 6px rgba(255,255,255,0.95)) drop-shadow(0 0 14px rgba(255,255,255,0.8))',
              }}
            />
          </Link>
          <Ornament />

          <nav aria-label="Footer" className="mt-10">
            <p className="label-caps text-inverse-faint">Explore</p>
            <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 sm:gap-x-8">
              {QUICK_LINKS.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-sm text-inverse transition-colors hover:text-brand"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <p className="mt-10 max-w-xl text-sm leading-relaxed text-inverse-muted">{branding.address}</p>
          {branding.locationNote ? (
            <p className="mt-2 text-xs text-inverse-faint">{branding.locationNote}</p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-white/10 py-6 text-xs text-inverse-faint">
          <p>{branding.copyright}</p>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Bilal Textiles on Instagram"
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/20 px-3 py-1.5 text-white transition-colors hover:border-brand hover:bg-brand hover:text-white"
          >
            <InstagramIcon />
            <span className="text-xs font-medium tracking-wide">Instagram</span>
          </a>
        </div>
      </div>
    </footer>
  )
}
