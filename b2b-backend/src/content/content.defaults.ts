import type { SiteContent } from './content.types';

export const SITE_CONTENT_ID = 'default';

export const DEFAULT_SITE_CONTENT: SiteContent = {
  branding: {
    name: 'Bilal Textiles',
    slogan: 'From everyday elegance to bridal bliss',
    tagline: 'Wholesaler, Bulk Orders Only',
    address:
      'Third floor, above Bank of Baroda, Chatta Bazaar, Dewan Devdi, Purani Haveli, Pathar Gatti, Hyderabad, Telangana-500002',
    locationNote: 'Surat Textile Market & Hyderabad',
    copyright: '© 2026 Bilal Textiles. All Rights Reserved.',
    logoUrl: '/logo.png',
  },
  hero: {
    eyebrow: 'Surat Textile Market · B2B wholesale',
    primaryCta: 'Explore collection',
    secondaryCta: 'WhatsApp enquiry',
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
    intro:
      "Bilal Textiles is a leading wholesaler of Pakistani suits, Indian salwar kameez, kurtis, and ethnic wear based in Surat Textile Market — the heart of India's textile industry.",
    mission:
      'We connect retailers and boutique owners worldwide with premium quality ethnic wear at competitive wholesale prices. Our focus is bulk orders, consistent quality, and reliable delivery.',
    imageUrl: '/images/hero/hero-01.webp',
    highlights: [
      { title: '10,000+', desc: 'Products in catalogue' },
      { title: '50+', desc: 'Countries served' },
      { title: '15+', desc: 'Years experience' },
      { title: '24/7', desc: 'Customer support' },
    ],
    values: [
      {
        title: 'Wholesale Only',
        desc: 'We specialize in bulk orders for retailers, boutique owners, and resellers with competitive MOQ.',
      },
      {
        title: 'Premium Quality',
        desc: 'Every piece is crafted with attention to fabric, embroidery, and finishing details.',
      },
      {
        title: 'Daily New Stock',
        desc: 'Fresh collections added daily — stay ahead with the latest trends in ethnic wear.',
      },
      {
        title: 'Worldwide Shipping',
        desc: 'We deliver across India and internationally with secure packaging and tracking.',
      },
    ],
  },
  testimonials: [
    {
      id: '1',
      name: 'Leela Joshi',
      role: 'Boutique owner, Pune',
      text: 'I had a wonderful experience shopping at Bilal Textiles! The collection is not only stylish but also of very good quality. The fabrics, fit, and finishing truly stand out and make every piece worth it. A special thanks to Prateek for his kind assistance and guidance throughout my shopping – he made the process smooth, comfortable, and enjoyable. Highly recommend Bilal Textiles to anyone looking for quality clothing and a great shopping experience!',
    },
    {
      id: '2',
      name: 'Monaliza Kamboj',
      role: 'Retailer, Delhi',
      text: "Beautiful Collection & Excellent Service! Thanks to Surinder singh I recently shopped at Bilal Textiles, and I'm genuinely impressed! They have a stunning variety of traditional and modern outfits, perfect for all occasions. The fabric quality is top-notch, and the detailing on the embroidery was exquisite. The staff was very helpful and patient, helping me find exactly what I needed. I received so many compliments on the outfit I wore! Highly recommended for anyone looking for elegant ethnic wear and a smooth shopping experience.",
    },
    {
      id: '3',
      name: 'Asif Akhlaq',
      role: 'Wholesale buyer',
      text: "I recently purchased the ladies suits, and I'm completely impressed! The build quality is excellent, and it delivers exactly what it promises. The customer support was also responsive and helpful when I had a question. I highly recommend this product!",
    },
    {
      id: '4',
      name: 'Afreen Qureshi',
      role: 'Boutique partner, Hyderabad',
      text: 'Quality and rates are best in the market. Mr Ramesh is so helpful and kind — he updates us with new stock every day. When there was a delivery issue, he solved it and tried his best to make our parcel arrive on time.',
    },
    {
      id: '5',
      name: 'Kiran Yadav',
      role: 'Occasion wear retailer',
      text: 'Absolutely stunning outfits and exceptional service! I had an amazing experience at Bilal Textiles. The selection of Indian outfits is beautiful — from elegant sarees to stunning lehengas, everything is crafted with incredible attention to detail. The quality of the fabric and embroidery exceeded my expectations. I received so many compliments when I wore it! Will definitely be coming back.',
    },
    {
      id: '6',
      name: 'Relly Kankia',
      role: 'Repeat wholesale client',
      text: 'Very nice customer service. Collection is the best. Ajju bhaiya and others were very helpful. I highly recommend to shop here.',
    },
  ],
  // Empty until admin curates homepage tiles from live categories.
  collections: [],
};
