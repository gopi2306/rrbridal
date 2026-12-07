import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_SITE_CONTENT } from '@/data/site-content'
import { isComingSoonEnabled } from '@/lib/featureFlags'
import { fetchSiteContent } from '@/lib/api'
import { mediaSrc } from '@/lib/media'
import type { SiteContent } from '@/types'

const SiteContentContext = createContext<SiteContent>(DEFAULT_SITE_CONTENT)

function mergeContent(next: SiteContent): SiteContent {
  return {
    branding: { ...DEFAULT_SITE_CONTENT.branding, ...next.branding },
    hero: {
      ...DEFAULT_SITE_CONTENT.hero,
      ...next.hero,
      trustChips: next.hero?.trustChips?.length ? next.hero.trustChips : DEFAULT_SITE_CONTENT.hero.trustChips,
      slides: next.hero?.slides?.length ? next.hero.slides : DEFAULT_SITE_CONTENT.hero.slides,
    },
    campaign: {
      ...DEFAULT_SITE_CONTENT.campaign,
      ...next.campaign,
      productSkus: Array.isArray(next.campaign?.productSkus)
        ? next.campaign.productSkus
        : DEFAULT_SITE_CONTENT.campaign.productSkus,
    },
    premium: {
      ...DEFAULT_SITE_CONTENT.premium,
      ...next.premium,
      marqueeItems: next.premium?.marqueeItems?.length
        ? next.premium.marqueeItems
        : DEFAULT_SITE_CONTENT.premium.marqueeItems,
      craftChips: next.premium?.craftChips?.length ? next.premium.craftChips : DEFAULT_SITE_CONTENT.premium.craftChips,
    },
    about: {
      ...DEFAULT_SITE_CONTENT.about,
      ...next.about,
      highlights: next.about?.highlights?.length ? next.about.highlights : DEFAULT_SITE_CONTENT.about.highlights,
      values: next.about?.values?.length ? next.about.values : DEFAULT_SITE_CONTENT.about.values,
    },
    testimonials: next.testimonials?.length ? next.testimonials : DEFAULT_SITE_CONTENT.testimonials,
    collections: next.collections?.length ? next.collections : DEFAULT_SITE_CONTENT.collections,
  }
}

export function SiteContentProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT)

  useEffect(() => {
    const controller = new AbortController()
    fetchSiteContent(controller.signal)
      .then((next) => setContent(mergeContent(next)))
      .catch(() => {
        // Keep compiled defaults when the content API is unavailable.
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const { name, tagline, slogan, logoUrl } = content.branding
    if (!isComingSoonEnabled) {
      document.title = `${name} — ${tagline}`
    }
    const description = document.querySelector('meta[name="description"]')
    if (description) description.setAttribute('content', `${name} — ${slogan}. ${tagline}.`)
    const icon = document.querySelector('link[rel="icon"]')
    if (icon && logoUrl) icon.setAttribute('href', mediaSrc(logoUrl))
  }, [content.branding])

  return <SiteContentContext.Provider value={content}>{children}</SiteContentContext.Provider>
}

export function useSiteContent() {
  return useContext(SiteContentContext)
}
