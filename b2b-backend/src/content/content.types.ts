export type HeroSlideContent = {
  id: string;
  src: string;
  alt: string;
  headlineLead: string;
  headlineAccent: string;
  subtitle: string;
  href: string;
};

export type HighlightContent = {
  title: string;
  desc: string;
};

export type TestimonialContent = {
  id: string;
  name: string;
  role: string;
  text: string;
};

export type HomepageCollectionContent = {
  id: string;
  categoryKey: string;
  title: string;
  description: string;
  imageUrl: string;
};

export type SiteContent = {
  branding: {
    name: string;
    slogan: string;
    tagline: string;
    address: string;
    locationNote: string;
    copyright: string;
    logoUrl: string;
  };
  hero: {
    eyebrow: string;
    primaryCta: string;
    secondaryCta: string;
    trustChips: string[];
    slides: HeroSlideContent[];
  };
  campaign: {
    eyebrow: string;
    title: string;
    subtitle: string;
    ctaLabel: string;
    ctaHref: string;
    imageUrl: string;
    /** Catalogue SKUs shown beside the summer banner (up to 4). */
    productSkus: string[];
  };
  premium: {
    eyebrow: string;
    titleLead: string;
    titleAccent: string;
    subtitle: string;
    ctaLabel: string;
    ctaHref: string;
    imageUrl: string;
    portalEyebrow: string;
    portalTitle: string;
    portalSubtitle: string;
    portalCta: string;
    marqueeItems: string[];
    craftChips: string[];
    footerBlurb: string;
    footerCta: string;
  };
  about: {
    intro: string;
    mission: string;
    imageUrl: string;
    highlights: HighlightContent[];
    values: HighlightContent[];
  };
  testimonials: TestimonialContent[];
  /** Curated homepage collection tiles (live category keys + CMS images). */
  collections: HomepageCollectionContent[];
};

export type SiteContentDoc = SiteContent & {
  _id: string;
  updatedAt: Date;
};
