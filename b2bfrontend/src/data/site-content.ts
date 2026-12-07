import type { SiteContent } from '@/types'
import { about } from '@/data/about'
import site from '@/data/site'
import { testimonials } from '@/data/testimonials'

export const DEFAULT_SITE_CONTENT: SiteContent = {
  branding: {
    name: site.name,
    slogan: site.slogan,
    tagline: site.tagline,
    address: site.address,
    locationNote: site.locationNote,
    copyright: site.copyright,
    logoUrl: '/logo.png',
  },
  hero: {
    eyebrow: site.hero.eyebrow,
    primaryCta: site.hero.primaryCta,
    secondaryCta: site.hero.secondaryCta,
    trustChips: ['4-piece MOQ', 'Surat & Hyderabad', 'Factory-direct pricing'],
    slides: [
      {
        id: 'slide-1',
        src: '/images/hero/hero-01.webp',
        alt: 'Readymade kurti wholesale collection',
        headlineLead: 'Wholesale trade',
        headlineAccent: 'Readymade Kurtis',
        subtitle: 'Ready-to-ship kurti sets for boutiques and multi-brand stores. MOQ from 4 pieces.',
        href: '/readymade',
      },
      {
        id: 'slide-2',
        src: '/images/hero/hero-02.webp',
        alt: 'Partywear and festive wholesale',
        headlineLead: 'Festive season',
        headlineAccent: 'Partywear',
        subtitle: 'Gowns, lehengas and occasion wear your buyers reach for at peak season.',
        href: '/partywear',
      },
      {
        id: 'slide-3',
        src: '/images/hero/hero-03.webp',
        alt: 'Premium bridal wholesale collection',
        headlineLead: 'Occasion wear',
        headlineAccent: 'Bridal & Premium',
        subtitle: 'Handwork-rich bridal and premium pieces built for high-ticket retail.',
        href: '/premium',
      },
      {
        id: 'slide-4',
        src: '/images/hero/hero-04.webp',
        alt: 'Pakistani suits bulk wholesale',
        headlineLead: 'Bulk orders',
        headlineAccent: 'Pakistani Suits',
        subtitle: 'Trend-led Pakistani cuts with consistent grading for repeat wholesale buyers.',
        href: '/pakistani-suits',
      },
      {
        id: 'slide-5',
        src: '/images/hero/hero-05.webp',
        alt: 'Salwar kameez wholesale staples',
        headlineLead: 'Everyday catalogue',
        headlineAccent: 'Salwar Kameez',
        subtitle: 'Core ethnic staples retailers restock year-round — priced for volume trade.',
        href: '/salwar-kameez',
      },
    ],
  },
  campaign: {
    eyebrow: 'Summer wholesale',
    title: 'Summer collection',
    subtitle: 'Lightweight suits and kurti sets — bulk-ready stock from Surat, MOQ from 4 pcs.',
    ctaLabel: 'View collection',
    ctaHref: '/readymade',
    imageUrl: '/images/banners/banner-01.webp',
    productSkus: [],
  },
  premium: {
    eyebrow: 'Premium wholesale',
    titleLead: 'The',
    titleAccent: 'Premium collection',
    subtitle:
      'Where craft meets margin — curated occasion pieces for retailers who sell on finish, fit, and festival demand.',
    ctaLabel: 'View full catalogue',
    ctaHref: '/premium',
    imageUrl: '/images/banners/banner-2.webp',
    portalEyebrow: 'The atelier edit',
    portalTitle: 'Occasion wear, built for boutique margins',
    portalSubtitle:
      'Hand-embroidered suits, designer bridal sets, and premium party pieces your buyers reserve for weddings and festivals — graded for high-ticket retail, MOQ from 3 pieces.',
    portalCta: 'Enter the collection',
    marqueeItems: [
      'Heavy zardozi',
      'Designer bridal',
      'Silk & crepe blends',
      'MOQ from 3 pcs',
      'Peak-season margins',
      'Hand-finished detail',
    ],
    craftChips: ['Heavy handwork', 'Bridal-ready', 'High-ticket retail', 'Factory-direct'],
    footerBlurb:
      'Stock the pieces your buyers ask for by name — heavy handwork, bridal sets, and premium partywear with consistent grading from Surat & Hyderabad.',
    footerCta: 'Explore premium line',
  },
  about: {
    intro: about.intro,
    mission: about.mission,
    imageUrl: '/images/hero/hero-01.webp',
    highlights: about.highlights,
    values: about.values,
  },
  testimonials: testimonials.map((item) => ({
    ...item,
    id: String(item.id),
    role: item.role || '',
  })),
  collections: [],
}
