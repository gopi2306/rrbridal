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
        {/* Top: statement + actions */}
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

        {/* Middle: columns */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 py-14 md:grid-cols-12">
          <div className="col-span-2 md:col-span-5">
            <Link to="/" className="inline-flex items-center rounded-xl bg-white px-4 py-2.5">
              <img src={mediaSrc(branding.logoUrl)} alt={branding.name} className="h-8 w-auto" />
            </Link>
            <p className="mt-6 max-w-sm text-sm leading-relaxed text-inverse-muted">{branding.tagline}</p>
          </div>

          <nav aria-label="Footer" className="md:col-span-3 md:col-start-7">
            <p className="label-caps text-inverse-faint">Explore</p>
            <ul className="mt-6 space-y-3.5">
              {QUICK_LINKS.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-[15px] text-inverse transition-colors hover:text-brand">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="md:col-span-3">
            <p className="label-caps text-inverse-faint">Visit us</p>
            <p className="mt-6 text-[15px] leading-relaxed text-inverse">{branding.address}</p>
            <p className="mt-3 text-sm text-inverse-faint">{branding.locationNote}</p>
          </div>
        </div>

        {/* Bottom: legal */}
        <div className="flex flex-col gap-2 border-t border-white/10 py-6 text-xs text-inverse-faint sm:flex-row sm:items-center sm:justify-between">
          <p>{branding.copyright}</p>
          <p className="label-caps">{branding.name}</p>
        </div>
      </div>
    </footer>
  )
}
