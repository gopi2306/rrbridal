export interface Breadcrumb {
  label: string;
  href?: string;
}

export interface SiteConfig {
  name: string;
  slogan: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  address: string;
  locationNote: string;
  currencies: string[];
  copyright: string;
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
  };
}

export interface NavChild {
  label: string;
  href: string;
}

export interface Category {
  id: string;
  title: string;
  href: string;
  image: string;
  description: string;
  children: NavChild[];
}

/** Colour-wise stock for a product. Empty/absent when the product is not tracked by colour. */
export interface StorefrontColour {
  colourId: string
  code: string
  name: string
  hexCode: string
  qtyPieces: number
  /** Whole bundles (or pieces when bundlePieces is 1) this colour can still supply. */
  availableBundles: number
}

export interface StorefrontOffer {
  id: string
  databaseKey: string
  databaseLabel: string
  productId: string
  sku: string
  slug: string
  name: string
  price: number | null
  mrp: number | null
  moq: number
  /** Pieces in one sellable bundle. 1 = piece-based ordering. */
  bundlePieces: number
  /** Minimum order in bundles (or pieces when bundlePieces is 1). */
  minBundles: number
  /** Available order units in bundles (or pieces when bundlePieces is 1). */
  availableBundles: number
  /** Colour-wise stock. When non-empty, a colour must be picked to order this product. */
  colours?: StorefrontColour[]
  category: { key: string; name: string }
  subCategory: { key?: string; name: string } | string | null
  images: string[]
  stock: {
    total: number
    warehouse: number
    store: number
    inTransit: number
    available: boolean
  }
  specifications: Record<string, string>
}

export interface Product extends StorefrontOffer {
  /** Compatibility fields used by existing presentation/filter components. */
  views: number
  categoryPath: string
  featured?: 'summer' | 'month' | 'new'
}

export interface StorefrontCategory {
  key: string
  name: string
  productCount: number
}

export interface RetailerProfile {
  businessName: string
  contactName: string
  email: string
  phone: string
  address?: string
  city?: string
  state?: string
  pincode?: string
}

export interface Testimonial {
  id: number | string;
  name: string;
  text: string;
  role?: string;
}

export interface AboutContent {
  intro: string;
  mission: string;
  highlights: { title: string; desc: string }[];
  values: { title: string; desc: string }[];
}

export interface SiteHeroSlide {
  id: string
  src: string
  alt: string
  headlineLead: string
  headlineAccent: string
  subtitle: string
  href: string
}

export interface HomepageCollectionTile {
  id: string
  categoryKey: string
  title: string
  description: string
  imageUrl: string
}

export interface SiteContent {
  branding: {
    name: string
    slogan: string
    tagline: string
    address: string
    locationNote: string
    copyright: string
    logoUrl: string
  }
  hero: {
    eyebrow: string
    primaryCta: string
    secondaryCta: string
    trustChips: string[]
    slides: SiteHeroSlide[]
  }
  campaign: {
    eyebrow: string
    title: string
    subtitle: string
    ctaLabel: string
    ctaHref: string
    imageUrl: string
    /** Catalogue SKUs shown beside the summer banner (up to 4). */
    productSkus: string[]
  }
  premium: {
    eyebrow: string
    titleLead: string
    titleAccent: string
    subtitle: string
    ctaLabel: string
    ctaHref: string
    imageUrl: string
    portalEyebrow: string
    portalTitle: string
    portalSubtitle: string
    portalCta: string
    marqueeItems: string[]
    craftChips: string[]
    footerBlurb: string
    footerCta: string
  }
  about: {
    intro: string
    mission: string
    imageUrl: string
    highlights: { title: string; desc: string }[]
    values: { title: string; desc: string }[]
  }
  testimonials: Testimonial[]
  collections: HomepageCollectionTile[]
}
