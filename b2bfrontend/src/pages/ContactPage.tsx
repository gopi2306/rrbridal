import { useSiteContent } from '@/context/SiteContentContext'
import { PageHero } from '@/components/layout/PageHero'
import { FadeIn } from '@/components/ui/FadeIn'
import { Button } from '@/components/ui/Button'
import { telHref, useSiteContact } from '@/lib/site-contact'
import { useGeneralEnquiryUrl } from '@/lib/whatsapp'

const INSTAGRAM_URL =
  'https://www.instagram.com/bilaltextiless?fqnt=MTNvN3RqbHZtemh1Nw=='

function InstagramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 3.12.14 4.59 1.6 4.73 4.73.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.14 3.12-1.6 4.59-4.73 4.73-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-3.12-.14-4.59-1.6-4.73-4.73-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85C2.56 3.83 4.02 2.37 7.15 2.23 8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 2.7.27.27 2.69.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.2 4.36 2.62 6.78 6.98 6.98C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c4.36-.2 6.78-2.62 6.98-6.98.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95C23.73 2.69 21.31.27 16.95.07 15.67.01 15.26 0 12 0Zm0 5.84A6.16 6.16 0 1 0 18.16 12 6.16 6.16 0 0 0 12 5.84ZM12 16a4 4 0 1 1 4-4 4 4 0 0 1-4 4Zm6.41-11.85a1.44 1.44 0 1 0 1.44 1.44 1.44 1.44 0 0 0-1.44-1.44Z" />
    </svg>
  )
}

export function ContactPage() {
  const { phone } = useSiteContact()
  const { branding } = useSiteContent()
  const whatsappUrl = useGeneralEnquiryUrl()
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(branding.address)}`

  return (
    <>
      <PageHero
        title="Contact Us"
        subtitle="Reach out for wholesale enquiries, catalogue access, and bulk orders."
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Contact' }]}
      />

      <section className="mx-auto max-w-7xl page-x py-12 md:py-16">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <FadeIn>
            <div className="h-full rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft sm:p-8">
              <h2 className="font-display text-2xl font-semibold text-ink">Visit Us</h2>
              <p className="mt-4 leading-relaxed text-ink-muted">{branding.address}</p>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-block text-sm font-semibold text-brand hover:text-brand-dark"
              >
                Open in Google Maps →
              </a>
            </div>
          </FadeIn>

          <FadeIn delay={0.05}>
            <div className="h-full rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft sm:p-8">
              <h2 className="font-display text-2xl font-semibold text-ink">Call</h2>
              <a
                href={telHref(phone)}
                className="mt-4 block text-xl font-semibold text-ink hover:text-brand"
              >
                {phone}
              </a>
              <p className="mt-3 text-sm text-ink-muted">Available for wholesale enquiries</p>
            </div>
          </FadeIn>

          <FadeIn delay={0.1}>
            <div className="h-full rounded-3xl bg-obsidian p-6 text-inverse sm:p-8">
              <h2 className="font-display text-2xl font-semibold">WhatsApp</h2>
              <p className="mt-4 text-inverse-muted">
                Fastest way to enquire about products, MOQ, and bulk pricing.
              </p>
              <Button href={whatsappUrl} variant="whatsapp" external className="mt-6">
                Chat on WhatsApp
              </Button>
            </div>
          </FadeIn>

          <FadeIn delay={0.15}>
            <div className="h-full rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft sm:p-8">
              <h2 className="font-display text-2xl font-semibold text-ink">Instagram</h2>
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                Follow new arrivals, partywear drops, and wholesale highlights.
              </p>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition-colors hover:bg-brand"
              >
                <InstagramIcon />
                @bilaltextiless
              </a>
            </div>
          </FadeIn>
        </div>
      </section>
    </>
  )
}
