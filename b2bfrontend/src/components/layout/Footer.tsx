import { Link } from 'react-router-dom'
import { useSiteContent } from '@/context/SiteContentContext'
import { mediaSrc } from '@/lib/media'
import { telHref, useSiteContact } from '@/lib/site-contact'
import { useGeneralEnquiryUrl } from '@/lib/whatsapp'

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

export function Footer() {
  const { phone } = useSiteContact()
  const { branding } = useSiteContent()
  const whatsappUrl = useGeneralEnquiryUrl()

  return (
    <footer className="relative mt-10 overflow-hidden bg-obsidian text-inverse">
      <div className="mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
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

        <div className="border-t border-white/10 py-6 text-center text-xs text-inverse-faint">
          <p>{branding.copyright}</p>
        </div>
      </div>
    </footer>
  )
}
