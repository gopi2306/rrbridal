import { Link } from 'react-router-dom'
import { useSiteContent } from '@/context/SiteContentContext'
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/FadeIn'
import { CountUp } from '@/components/ui/CountUp'
import { mediaSrc } from '@/lib/media'
import { useMemo } from 'react'
import { useSiteContact } from '@/lib/site-contact'
import { buildWhatsAppVideoCallUrl, useGeneralEnquiryUrl } from '@/lib/whatsapp'

const VALUE_ICONS = [
  <svg key="wholesale" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M7 7v11a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V7M9 7l1.5-3h3L15 7" />
  </svg>,
  <svg key="quality" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="m12 3 2.1 5.4H20l-4.4 3.3 1.7 5.3L12 14.4 6.7 17l1.7-5.3L4 8.4h5.9L12 3Z" />
  </svg>,
  <svg key="stock" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M5 7h14v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7Zm5 5h4m-4 4h4" />
  </svg>,
  <svg key="shipping" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 11.5c2.2-1.8 4.4-2.7 6.5-2.7 1.6 0 3 .5 4.3 1.3M14 16.5c1.4-.9 3-1.3 4.7-1.3 1.2 0 2.4.3 3.8.9" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.5c-2.8-2.1-5.5-4.8-5.5-8.4A3.5 3.5 0 0 1 12 8.8a3.5 3.5 0 0 1 5.5 3.3c0 1.4-.5 2.7-1.3 3.9" />
  </svg>,
] as const

export function AboutPage() {
  const { branding, about: content } = useSiteContent()
  const { whatsapp } = useSiteContact()
  const enquiryUrl = useGeneralEnquiryUrl()
  const videoCallUrl = useMemo(() => buildWhatsAppVideoCallUrl(whatsapp), [whatsapp])

  return (
    <div className="overflow-hidden">
      <section className="bg-obsidian">
        <div className="mx-auto max-w-container-max px-margin-mobile py-5 md:px-margin-desktop md:py-6">
          <nav className="flex flex-wrap items-center gap-2 text-[13px] text-white/45" aria-label="Breadcrumb">
            <Link to="/" className="transition-colors hover:text-white">
              Home
            </Link>
            <span aria-hidden>/</span>
            <span className="text-white/80">About Us</span>
          </nav>
          <div className="mt-5 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="label-caps text-brand">Our story</p>
              <h1 className="mt-2 font-accent text-[clamp(2.5rem,5vw,3.75rem)] font-medium leading-[0.95] tracking-tight text-white">
                About {branding.name}
              </h1>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-white/55 sm:text-right">
              Wholesale ethnic wear from {branding.locationNote || 'Surat Textile Market'}.
            </p>
          </div>
        </div>
      </section>

      <section className="relative mx-auto max-w-container-max px-margin-mobile py-12 md:px-margin-desktop md:py-16">
        <div
          className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-brand/10 blur-3xl"
          aria-hidden
        />
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <FadeIn className="relative lg:col-span-5">
            <div className="relative">
              <div className="absolute -inset-3 rounded-[1.75rem] bg-gradient-to-br from-brand/20 via-transparent to-gold/15 md:-inset-4" aria-hidden />
              <img
                src={mediaSrc(content.imageUrl)}
                alt={`${branding.name} collection`}
                className="relative aspect-[4/5] w-full rounded-[1.5rem] object-cover shadow-elevated"
              />
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl bg-white/92 px-4 py-3 backdrop-blur-md md:bottom-5 md:left-5 md:right-auto md:max-w-[14rem]">
                <p className="label-caps text-brand">Since day one</p>
                <p className="mt-1 text-sm font-medium text-ink">{branding.slogan || 'Trade-first wholesale'}</p>
              </div>
            </div>
          </FadeIn>

          <FadeIn delay={0.08} className="lg:col-span-7">
            <p className="label-caps flex items-center gap-2 text-brand">
              <span className="h-px w-6 bg-brand" aria-hidden />
              Who we are
            </p>
            <h2 className="mt-4 max-w-xl font-accent text-[clamp(2rem,4vw,3.25rem)] font-medium leading-[1.05] tracking-tight text-ink">
              Your partner for bulk-ready ethnic wear
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted md:text-lg">
              {content.intro}
            </p>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted md:text-base">
              {content.mission}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/collections"
                className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:bg-brand-dark"
              >
                Explore collections
                <span aria-hidden>→</span>
              </Link>
              <a
                href={enquiryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-outline px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:border-brand hover:text-brand"
              >
                WhatsApp enquiry
              </a>
            </div>
          </FadeIn>
        </div>
      </section>

      <section className="border-y border-outline/70 bg-[linear-gradient(180deg,#f8f6f3_0%,#ffffff_100%)]">
        <Stagger className="mx-auto grid max-w-container-max grid-cols-2 md:grid-cols-4">
          {content.highlights.map((item, index) => (
            <StaggerItem key={item.title}>
              <div
                className={`px-margin-mobile py-8 md:px-8 md:py-10 ${
                  index % 2 === 0 ? 'border-r border-outline/60' : ''
                } ${index < 2 ? 'border-b border-outline/60 md:border-b-0' : ''} ${
                  index < 3 ? 'md:border-r md:border-outline/60' : 'md:border-r-0'
                }`}
              >
                <p className="font-accent text-4xl font-medium tabular-nums tracking-tight text-ink md:text-5xl">
                  <CountUp value={item.title} />
                </p>
                <p className="mt-2 text-sm text-ink-muted">{item.desc}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      <section className="mx-auto max-w-container-max px-margin-mobile py-14 md:px-margin-desktop md:py-20">
        <FadeIn className="mx-auto max-w-2xl text-center">
          <p className="label-caps text-brand">Why retailers choose us</p>
          <h2 className="mt-3 font-accent text-[clamp(2rem,4vw,3rem)] font-medium tracking-tight text-ink">
            Built for wholesale, not retail browsing
          </h2>
        </FadeIn>

        <Stagger className="mt-10 grid gap-3 sm:grid-cols-2 lg:mt-12 lg:grid-cols-4 lg:gap-4">
          {content.values.map((value, index) => (
            <StaggerItem key={value.title}>
              <article className="group relative h-full overflow-hidden rounded-[1.35rem] bg-obsidian px-5 py-6 text-white transition-transform duration-300 hover:-translate-y-1 sm:px-6 sm:py-7">
                <div
                  className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-brand/25 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
                  aria-hidden
                />
                <div className="relative flex items-center justify-between gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-brand">
                    {VALUE_ICONS[index % VALUE_ICONS.length]}
                  </span>
                  <span className="label-caps text-white/35">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="relative mt-5 text-base font-semibold tracking-tight sm:text-lg">{value.title}</h3>
                <p className="relative mt-2 text-sm leading-relaxed text-white/60">{value.desc}</p>
              </article>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      <section className="px-margin-mobile pb-14 md:px-margin-desktop md:pb-20">
        <FadeIn>
          <div className="relative mx-auto max-w-container-max overflow-hidden rounded-[1.75rem] bg-obsidian px-6 py-10 md:px-12 md:py-14">
            <div className="pointer-events-none absolute -left-16 top-0 h-48 w-48 rounded-full bg-brand/30 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -right-10 bottom-0 h-40 w-40 rounded-full bg-gold/20 blur-3xl" aria-hidden />

            <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-xl">
                <p className="label-caps text-brand">Trade with us</p>
                <h2 className="mt-3 font-accent text-[clamp(1.85rem,3.5vw,2.75rem)] font-medium leading-[1.05] tracking-tight text-white">
                  Ready to stock {branding.name}?
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-white/55 md:text-base">
                  Get MOQ details, bulk pricing, and catalogue access — or jump on a WhatsApp video call with our team.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href={videoCallUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition-colors hover:bg-[#1ebe57]"
                >
                  WhatsApp video call
                </a>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition-colors hover:border-white hover:bg-white/5"
                >
                  Contact details
                </Link>
              </div>
            </div>
          </div>
        </FadeIn>
      </section>
    </div>
  )
}
