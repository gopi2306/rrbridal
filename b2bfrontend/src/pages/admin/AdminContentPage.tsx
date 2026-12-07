import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  adminContentCategoryOptions,
  adminSiteContent,
  adminUpdateSiteContent,
  adminUploadContentMedia,
  ApiRequestError,
} from '@/lib/api'
import { DEFAULT_SITE_CONTENT } from '@/data/site-content'
import { mediaSrc } from '@/lib/media'
import type { SiteContent } from '@/types'
import {
  AdminButton,
  AdminChip,
  AdminInput,
  AdminPageHeader,
  AdminPanel,
  AdminSelect,
  AdminTextarea,
} from './admin-ui'

type Tab = 'branding' | 'hero' | 'campaigns' | 'collections' | 'about' | 'testimonials'

const TABS: { id: Tab; label: string }[] = [
  { id: 'branding', label: 'Branding' },
  { id: 'hero', label: 'Hero' },
  { id: 'campaigns', label: 'Banners' },
  { id: 'collections', label: 'Collections' },
  { id: 'about', label: 'About' },
  { id: 'testimonials', label: 'Testimonials' },
]

const MAX_COLLECTION_TILES = 6

function cloneContent(value: SiteContent): SiteContent {
  const next = structuredClone(value)
  if (!Array.isArray(next.collections)) next.collections = []
  if (!Array.isArray(next.campaign?.productSkus)) next.campaign.productSkus = []
  return next
}

function FieldLabel({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block text-sm font-medium text-ink">
      {label}
      {children}
      {hint && <span className="mt-1.5 block text-xs font-normal text-ink-faint">{hint}</span>}
    </label>
  )
}

type ImageKind = 'logo' | 'hero' | 'banner' | 'portrait'

const IMAGE_KIND_HINT: Record<ImageKind, string> = {
  logo: 'Shown as a logo in the header and footer — not cropped.',
  hero: 'Homepage hero slide. Site crops to fill the frame; preview below shows the full file.',
  banner: 'Homepage campaign / premium banner. Site may crop edges; preview shows the full file.',
  portrait: 'About page photo. Site crops to a tall frame; preview shows the full file.',
}

function ImagePreviewModal({
  open,
  label,
  src,
  kind,
  onClose,
}: {
  open: boolean
  label: string
  src: string
  kind: ImageKind
  onClose: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const frame =
    kind === 'logo'
      ? 'flex min-h-[12rem] items-center justify-center bg-white p-8'
      : kind === 'portrait'
        ? 'aspect-[4/5] max-h-[min(70vh,36rem)] bg-[#1c1816]'
        : 'aspect-video max-h-[min(70vh,36rem)] bg-[#1c1816]'

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/60 p-4 sm:items-center">
      <button type="button" aria-label="Close preview" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-image-preview-title"
        className="glass-strong relative z-10 flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/8 px-5 py-4 sm:px-6">
          <div>
            <h2 id="admin-image-preview-title" className="font-accent text-2xl font-semibold text-ink">
              {label}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{IMAGE_KIND_HINT[kind]}</p>
          </div>
          <AdminButton variant="secondary" onClick={onClose}>
            Close
          </AdminButton>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-ink-faint">Full image</p>
          <div className="flex justify-center rounded-2xl border border-ink/10 bg-[linear-gradient(45deg,#eee_25%,transparent_25%),linear-gradient(-45deg,#eee_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#eee_75%),linear-gradient(-45deg,transparent_75%,#eee_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] p-4">
            <img src={src} alt={label} className="max-h-[min(50vh,28rem)] w-auto max-w-full object-contain" />
          </div>
          {kind !== 'logo' && (
            <>
              <p className="mb-3 mt-6 text-xs font-medium uppercase tracking-wide text-ink-faint">
                How it frames on the site
              </p>
              <div className={`overflow-hidden rounded-2xl border border-ink/10 ${frame}`}>
                <img src={src} alt="" className="h-full w-full object-cover" />
              </div>
            </>
          )}
          {kind === 'logo' && (
            <>
              <p className="mb-3 mt-6 text-xs font-medium uppercase tracking-wide text-ink-faint">
                How it frames on the site
              </p>
              <div className="flex items-center gap-3 rounded-full border border-ink/10 bg-white px-4 py-3 shadow-soft">
                <img src={src} alt="" className="h-8 w-auto object-contain sm:h-9" />
                <span className="text-xs text-ink-faint">Header / footer logo size</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ImagePicker({
  label,
  value,
  onChange,
  kind = 'banner',
}: {
  label: string
  value: string
  onChange: (url: string) => void
  kind?: ImageKind
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const src = mediaSrc(value)

  const onFile = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const result = await adminUploadContentMedia(file)
      onChange(result.url)
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to upload this image.')
    } finally {
      setBusy(false)
    }
  }

  const frameClass =
    kind === 'logo'
      ? 'flex h-28 items-center justify-center bg-white px-6 py-4 sm:h-32'
      : kind === 'portrait'
        ? 'flex aspect-[4/5] max-h-72 items-center justify-center bg-[linear-gradient(45deg,#f3efe8_25%,transparent_25%),linear-gradient(-45deg,#f3efe8_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f3efe8_75%),linear-gradient(-45deg,transparent_75%,#f3efe8_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] p-3'
        : 'flex aspect-video max-h-56 items-center justify-center bg-[linear-gradient(45deg,#f3efe8_25%,transparent_25%),linear-gradient(-45deg,#f3efe8_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f3efe8_75%),linear-gradient(-45deg,transparent_75%,#f3efe8_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] p-3'

  const imgClass =
    kind === 'logo'
      ? 'max-h-16 w-auto max-w-full object-contain'
      : 'max-h-full max-w-full object-contain'

  return (
    <div>
      <p className="text-sm font-medium text-ink">{label}</p>
      <p className="mt-1 text-xs text-ink-faint">{IMAGE_KIND_HINT[kind]}</p>
      <div className={`mt-2 overflow-hidden rounded-2xl border border-ink/10 ${frameClass}`}>
        {value ? (
          <img src={src} alt="" className={imgClass} />
        ) : (
          <span className="text-sm text-ink-faint">No image</span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas">
          {busy ? 'Uploading…' : 'Upload image'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/svg+xml"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void onFile(file)
            }}
          />
        </label>
        {value ? (
          <AdminButton type="button" variant="secondary" onClick={() => setPreviewOpen(true)}>
            Preview
          </AdminButton>
        ) : null}
        <p className="text-xs text-ink-faint">JPG, PNG, WEBP or SVG · 8 MB max</p>
      </div>
      {error && <p className="mt-2 text-xs text-rose-700">{error}</p>}
      <ImagePreviewModal
        open={previewOpen}
        label={label}
        src={src}
        kind={kind}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  )
}

function ListField({
  label,
  hint,
  values,
  onChange,
}: {
  label: string
  hint?: string
  values: string[]
  onChange: (values: string[]) => void
}) {
  return (
    <FieldLabel label={label} hint={hint}>
      <AdminTextarea
        value={values.join('\n')}
        onChange={(event) =>
          onChange(
            event.target.value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
          )
        }
        className="mt-2 w-full"
        rows={Math.max(3, values.length + 1)}
      />
    </FieldLabel>
  )
}

export function AdminContentPage() {
  const [tab, setTab] = useState<Tab>('branding')
  const [draft, setDraft] = useState<SiteContent>(() => cloneContent(DEFAULT_SITE_CONTENT))
  const [categoryOptions, setCategoryOptions] = useState<{ key: string; name: string; productCount: number }[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    void adminSiteContent()
      .then((result) =>
        setDraft(
          cloneContent({
            ...DEFAULT_SITE_CONTENT,
            ...result,
            collections: Array.isArray(result.collections) ? result.collections : [],
          }),
        ),
      )
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : 'Unable to load site content.')
      })
    void adminContentCategoryOptions()
      .then((result) => setCategoryOptions(result.data ?? []))
      .catch(() => setCategoryOptions([]))
  }, [])

  const patch = (updater: (current: SiteContent) => void) => {
    setDraft((current) => {
      const next = cloneContent(current)
      updater(next)
      return next
    })
  }

  const onSave = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setSaved('')
    setError('')
    try {
      const result = await adminUpdateSiteContent({
        ...draft,
        collections: draft.collections ?? [],
      })
      setDraft(cloneContent(result))
      setSaved('Saved. The storefront now shows this content.')
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to save site content.')
    } finally {
      setSaving(false)
    }
  }

  const addSlide = () => {
    patch((current) => {
      if (current.hero.slides.length >= 8) return
      const n = current.hero.slides.length + 1
      current.hero.slides.push({
        id: `slide-${Date.now()}`,
        src: current.hero.slides[0]?.src || '/images/hero/hero-01.webp',
        alt: '',
        headlineLead: 'Wholesale trade',
        headlineAccent: `Slide ${n}`,
        subtitle: 'Describe this collection for wholesale buyers.',
        href: '/readymade',
      })
    })
  }

  const addTestimonial = () => {
    patch((current) => {
      if (current.testimonials.length >= 24) return
      current.testimonials.push({
        id: `quote-${Date.now()}`,
        name: '',
        role: '',
        text: '',
      })
    })
  }

  const usedCategoryKeys = new Set((draft.collections ?? []).map((item) => item.categoryKey))
  const availableCategories = categoryOptions.filter((item) => !usedCategoryKeys.has(item.key))

  const addCollection = () => {
    const nextOption = availableCategories[0]
    if (!nextOption) return
    patch((current) => {
      if (current.collections.length >= MAX_COLLECTION_TILES) return
      current.collections.push({
        id: `collection-${Date.now()}`,
        categoryKey: nextOption.key,
        title: nextOption.name,
        description: '',
        imageUrl: '/images/dresses/demo-1.webp',
      })
    })
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Content"
        title="Storefront content"
        description="Change the branding, homepage hero, campaign banners, collection tiles, about copy, and testimonials shown to buyers."
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((item) => (
          <AdminChip key={item.id} active={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </AdminChip>
        ))}
      </div>

      <form onSubmit={onSave} className="space-y-6">
        {tab === 'branding' && (
          <AdminPanel className="p-6 sm:p-7">
            <h2 className="font-accent text-xl font-semibold text-ink">Brand & contact</h2>
            <p className="mt-1 text-sm text-ink-muted">Name, address, and logo used in the header, footer, and contact page.</p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <FieldLabel label="Business name">
                <AdminInput
                  value={draft.branding.name}
                  onChange={(event) => patch((current) => { current.branding.name = event.target.value })}
                  className="mt-2 w-full"
                />
              </FieldLabel>
              <FieldLabel label="Tagline">
                <AdminInput
                  value={draft.branding.tagline}
                  onChange={(event) => patch((current) => { current.branding.tagline = event.target.value })}
                  className="mt-2 w-full"
                />
              </FieldLabel>
              <FieldLabel label="Slogan" hint="Shown on home promise and about-style blocks.">
                <AdminInput
                  value={draft.branding.slogan}
                  onChange={(event) => patch((current) => { current.branding.slogan = event.target.value })}
                  className="mt-2 w-full md:col-span-2"
                />
              </FieldLabel>
              <FieldLabel label="Location note">
                <AdminInput
                  value={draft.branding.locationNote}
                  onChange={(event) => patch((current) => { current.branding.locationNote = event.target.value })}
                  className="mt-2 w-full"
                />
              </FieldLabel>
              <FieldLabel label="Copyright">
                <AdminInput
                  value={draft.branding.copyright}
                  onChange={(event) => patch((current) => { current.branding.copyright = event.target.value })}
                  className="mt-2 w-full"
                />
              </FieldLabel>
              <div className="md:col-span-2">
                <FieldLabel label="Address" hint="Used on Contact and in the footer. Also drives the Google Maps link.">
                  <AdminTextarea
                    value={draft.branding.address}
                    onChange={(event) => patch((current) => { current.branding.address = event.target.value })}
                    className="mt-2 w-full"
                    rows={3}
                  />
                </FieldLabel>
              </div>
              <div className="md:col-span-2">
                <ImagePicker
                  label="Logo"
                  kind="logo"
                  value={draft.branding.logoUrl}
                  onChange={(url) => patch((current) => { current.branding.logoUrl = url })}
                />
              </div>
            </div>
          </AdminPanel>
        )}

        {tab === 'hero' && (
          <div className="space-y-6">
            <AdminPanel className="p-6 sm:p-7">
              <h2 className="font-accent text-xl font-semibold text-ink">Hero chrome</h2>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <FieldLabel label="Eyebrow">
                  <AdminInput
                    value={draft.hero.eyebrow}
                    onChange={(event) => patch((current) => { current.hero.eyebrow = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Primary button">
                  <AdminInput
                    value={draft.hero.primaryCta}
                    onChange={(event) => patch((current) => { current.hero.primaryCta = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Secondary button">
                  <AdminInput
                    value={draft.hero.secondaryCta}
                    onChange={(event) => patch((current) => { current.hero.secondaryCta = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <div className="md:col-span-2">
                  <ListField
                    label="Trust chips"
                    hint="One chip per line. Shown above the hero headline."
                    values={draft.hero.trustChips}
                    onChange={(values) => patch((current) => { current.hero.trustChips = values })}
                  />
                </div>
              </div>
            </AdminPanel>

            {draft.hero.slides.map((slide, index) => (
              <AdminPanel key={slide.id} className="p-6 sm:p-7">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-accent text-xl font-semibold text-ink">Slide {index + 1}</h2>
                  {draft.hero.slides.length > 1 && (
                    <AdminButton
                      variant="danger"
                      onClick={() =>
                        patch((current) => {
                          current.hero.slides.splice(index, 1)
                        })
                      }
                    >
                      Remove
                    </AdminButton>
                  )}
                </div>
                <div className="mt-6 grid gap-5 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <ImagePicker
                      label="Slide image"
                      kind="hero"
                      value={slide.src}
                      onChange={(url) =>
                        patch((current) => {
                          current.hero.slides[index].src = url
                        })
                      }
                    />
                  </div>
                  <FieldLabel label="Small headline">
                    <AdminInput
                      value={slide.headlineLead}
                      onChange={(event) =>
                        patch((current) => {
                          current.hero.slides[index].headlineLead = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                  <FieldLabel label="Main headline">
                    <AdminInput
                      value={slide.headlineAccent}
                      onChange={(event) =>
                        patch((current) => {
                          current.hero.slides[index].headlineAccent = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                  <div className="md:col-span-2">
                    <FieldLabel label="Subtitle">
                      <AdminTextarea
                        value={slide.subtitle}
                        onChange={(event) =>
                          patch((current) => {
                            current.hero.slides[index].subtitle = event.target.value
                          })
                        }
                        className="mt-2 w-full"
                        rows={3}
                      />
                    </FieldLabel>
                  </div>
                  <FieldLabel label="Button link" hint="Internal path, e.g. /readymade">
                    <AdminInput
                      value={slide.href}
                      onChange={(event) =>
                        patch((current) => {
                          current.hero.slides[index].href = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                  <FieldLabel label="Image alt text">
                    <AdminInput
                      value={slide.alt}
                      onChange={(event) =>
                        patch((current) => {
                          current.hero.slides[index].alt = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                </div>
              </AdminPanel>
            ))}

            {draft.hero.slides.length < 8 && (
              <AdminButton onClick={addSlide}>Add slide</AdminButton>
            )}
          </div>
        )}

        {tab === 'campaigns' && (
          <div className="space-y-6">
            <AdminPanel className="p-6 sm:p-7">
              <h2 className="font-accent text-xl font-semibold text-ink">Summer campaign</h2>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <ImagePicker
                    label="Banner image"
                    kind="banner"
                    value={draft.campaign.imageUrl}
                    onChange={(url) => patch((current) => { current.campaign.imageUrl = url })}
                  />
                </div>
                <FieldLabel label="Eyebrow">
                  <AdminInput
                    value={draft.campaign.eyebrow}
                    onChange={(event) => patch((current) => { current.campaign.eyebrow = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Title">
                  <AdminInput
                    value={draft.campaign.title}
                    onChange={(event) => patch((current) => { current.campaign.title = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <div className="md:col-span-2">
                  <FieldLabel label="Subtitle">
                    <AdminTextarea
                      value={draft.campaign.subtitle}
                      onChange={(event) => patch((current) => { current.campaign.subtitle = event.target.value })}
                      className="mt-2 w-full"
                      rows={3}
                    />
                  </FieldLabel>
                </div>
                <FieldLabel label="Button label">
                  <AdminInput
                    value={draft.campaign.ctaLabel}
                    onChange={(event) => patch((current) => { current.campaign.ctaLabel = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Button link">
                  <AdminInput
                    value={draft.campaign.ctaHref}
                    onChange={(event) => patch((current) => { current.campaign.ctaHref = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <div className="md:col-span-2">
                  <ListField
                    label="Featured product SKUs"
                    hint="One SKU per line (max 4). Those products appear beside the summer banner on the homepage. Leave blank to use seasonal featured products."
                    values={draft.campaign.productSkus}
                    onChange={(values) =>
                      patch((current) => {
                        current.campaign.productSkus = values.slice(0, 4)
                      })
                    }
                  />
                </div>
              </div>
            </AdminPanel>

            <AdminPanel className="p-6 sm:p-7">
              <h2 className="font-accent text-xl font-semibold text-ink">Premium / bridal banner</h2>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <ImagePicker
                    label="Banner image"
                    kind="banner"
                    value={draft.premium.imageUrl}
                    onChange={(url) => patch((current) => { current.premium.imageUrl = url })}
                  />
                </div>
                <FieldLabel label="Section eyebrow">
                  <AdminInput
                    value={draft.premium.eyebrow}
                    onChange={(event) => patch((current) => { current.premium.eyebrow = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Title lead">
                  <AdminInput
                    value={draft.premium.titleLead}
                    onChange={(event) => patch((current) => { current.premium.titleLead = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Title accent">
                  <AdminInput
                    value={draft.premium.titleAccent}
                    onChange={(event) => patch((current) => { current.premium.titleAccent = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Section button">
                  <AdminInput
                    value={draft.premium.ctaLabel}
                    onChange={(event) => patch((current) => { current.premium.ctaLabel = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <div className="md:col-span-2">
                  <FieldLabel label="Section subtitle">
                    <AdminTextarea
                      value={draft.premium.subtitle}
                      onChange={(event) => patch((current) => { current.premium.subtitle = event.target.value })}
                      className="mt-2 w-full"
                      rows={3}
                    />
                  </FieldLabel>
                </div>
                <FieldLabel label="Portal eyebrow">
                  <AdminInput
                    value={draft.premium.portalEyebrow}
                    onChange={(event) => patch((current) => { current.premium.portalEyebrow = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Portal title">
                  <AdminInput
                    value={draft.premium.portalTitle}
                    onChange={(event) => patch((current) => { current.premium.portalTitle = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <div className="md:col-span-2">
                  <FieldLabel label="Portal subtitle">
                    <AdminTextarea
                      value={draft.premium.portalSubtitle}
                      onChange={(event) => patch((current) => { current.premium.portalSubtitle = event.target.value })}
                      className="mt-2 w-full"
                      rows={3}
                    />
                  </FieldLabel>
                </div>
                <FieldLabel label="Portal button">
                  <AdminInput
                    value={draft.premium.portalCta}
                    onChange={(event) => patch((current) => { current.premium.portalCta = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <FieldLabel label="Collection link">
                  <AdminInput
                    value={draft.premium.ctaHref}
                    onChange={(event) => patch((current) => { current.premium.ctaHref = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
                <ListField
                  label="Marquee lines"
                  hint="One item per line."
                  values={draft.premium.marqueeItems}
                  onChange={(values) => patch((current) => { current.premium.marqueeItems = values })}
                />
                <ListField
                  label="Craft chips"
                  hint="One chip per line."
                  values={draft.premium.craftChips}
                  onChange={(values) => patch((current) => { current.premium.craftChips = values })}
                />
                <div className="md:col-span-2">
                  <FieldLabel label="Footer blurb">
                    <AdminTextarea
                      value={draft.premium.footerBlurb}
                      onChange={(event) => patch((current) => { current.premium.footerBlurb = event.target.value })}
                      className="mt-2 w-full"
                      rows={3}
                    />
                  </FieldLabel>
                </div>
                <FieldLabel label="Footer button">
                  <AdminInput
                    value={draft.premium.footerCta}
                    onChange={(event) => patch((current) => { current.premium.footerCta = event.target.value })}
                    className="mt-2 w-full"
                  />
                </FieldLabel>
              </div>
            </AdminPanel>
          </div>
        )}

        {tab === 'collections' && (
          <div className="space-y-6">
            <AdminPanel className="p-6 sm:p-7">
              <h2 className="font-accent text-xl font-semibold text-ink">Homepage collections</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Pick live catalogue categories for the landing-page tiles, then upload each tile image.
                Order = display order (first tile is featured). Max {MAX_COLLECTION_TILES} for now.
              </p>
              {categoryOptions.length === 0 && (
                <p className="mt-4 text-sm text-amber-800">
                  No published categories found yet. Publish products in Catalogue first, then refresh this page.
                </p>
              )}
            </AdminPanel>

            {(draft.collections ?? []).map((item, index) => {
              const optionsForRow = categoryOptions.filter(
                (option) => option.key === item.categoryKey || !usedCategoryKeys.has(option.key),
              )
              return (
                <AdminPanel key={item.id} className="p-6 sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-accent text-xl font-semibold text-ink">
                      Tile {index + 1}
                      {index === 0 ? ' · Featured' : ''}
                    </h2>
                    <AdminButton
                      variant="danger"
                      onClick={() =>
                        patch((current) => {
                          current.collections.splice(index, 1)
                        })
                      }
                    >
                      Remove
                    </AdminButton>
                  </div>
                  <div className="mt-6 grid gap-5 md:grid-cols-2">
                    <FieldLabel label="Category (live)" hint={`Opens /${item.categoryKey} on the storefront.`}>
                      <AdminSelect
                        value={item.categoryKey}
                        onChange={(event) => {
                          const key = event.target.value
                          const match = categoryOptions.find((option) => option.key === key)
                          patch((current) => {
                            current.collections[index].categoryKey = key
                            if (match) current.collections[index].title = match.name
                          })
                        }}
                        className="mt-2 w-full"
                      >
                        {optionsForRow.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.name} ({option.productCount})
                          </option>
                        ))}
                      </AdminSelect>
                    </FieldLabel>
                    <FieldLabel label="Display title" hint="Defaults to the live category name; you can edit the label.">
                      <AdminInput
                        value={item.title}
                        onChange={(event) =>
                          patch((current) => {
                            current.collections[index].title = event.target.value
                          })
                        }
                        className="mt-2 w-full"
                      />
                    </FieldLabel>
                    <div className="md:col-span-2">
                      <FieldLabel label="Short description" hint="Shown on the homepage collection tile.">
                        <AdminTextarea
                          value={item.description}
                          onChange={(event) =>
                            patch((current) => {
                              current.collections[index].description = event.target.value
                            })
                          }
                          className="mt-2 w-full"
                          rows={3}
                        />
                      </FieldLabel>
                    </div>
                    <div className="md:col-span-2">
                      <ImagePicker
                        label="Tile image"
                        kind="banner"
                        value={item.imageUrl}
                        onChange={(url) =>
                          patch((current) => {
                            current.collections[index].imageUrl = url
                          })
                        }
                      />
                    </div>
                  </div>
                </AdminPanel>
              )
            })}

            {(draft.collections ?? []).length < MAX_COLLECTION_TILES && (
              <AdminButton
                disabled={availableCategories.length === 0}
                onClick={addCollection}
              >
                Add collection tile
              </AdminButton>
            )}
          </div>
        )}

        {tab === 'about' && (
          <AdminPanel className="p-6 sm:p-7">
            <h2 className="font-accent text-xl font-semibold text-ink">About page</h2>
            <p className="mt-1 text-sm text-ink-muted">Also feeds the “Our promise” block on the homepage.</p>
            <div className="mt-6 space-y-5">
              <ImagePicker
                label="About image"
                kind="portrait"
                value={draft.about.imageUrl}
                onChange={(url) => patch((current) => { current.about.imageUrl = url })}
              />
              <FieldLabel label="Intro">
                <AdminTextarea
                  value={draft.about.intro}
                  onChange={(event) => patch((current) => { current.about.intro = event.target.value })}
                  className="mt-2 w-full"
                  rows={4}
                />
              </FieldLabel>
              <FieldLabel label="Mission">
                <AdminTextarea
                  value={draft.about.mission}
                  onChange={(event) => patch((current) => { current.about.mission = event.target.value })}
                  className="mt-2 w-full"
                  rows={4}
                />
              </FieldLabel>
              <div className="grid gap-4 md:grid-cols-2">
                {draft.about.highlights.map((item, index) => (
                  <div key={`highlight-${index}`} className="rounded-2xl border border-ink/8 p-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Stat {index + 1}</p>
                    <AdminInput
                      value={item.title}
                      onChange={(event) =>
                        patch((current) => {
                          current.about.highlights[index].title = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                    <AdminInput
                      value={item.desc}
                      onChange={(event) =>
                        patch((current) => {
                          current.about.highlights[index].desc = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {draft.about.values.map((item, index) => (
                  <div key={`value-${index}`} className="rounded-2xl border border-ink/8 p-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Value {index + 1}</p>
                    <AdminInput
                      value={item.title}
                      onChange={(event) =>
                        patch((current) => {
                          current.about.values[index].title = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                    <AdminTextarea
                      value={item.desc}
                      onChange={(event) =>
                        patch((current) => {
                          current.about.values[index].desc = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                      rows={3}
                    />
                  </div>
                ))}
              </div>
            </div>
          </AdminPanel>
        )}

        {tab === 'testimonials' && (
          <div className="space-y-6">
            {draft.testimonials.map((item, index) => (
              <AdminPanel key={item.id} className="p-6 sm:p-7">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-accent text-xl font-semibold text-ink">Quote {index + 1}</h2>
                  <AdminButton
                    variant="danger"
                    onClick={() =>
                      patch((current) => {
                        current.testimonials.splice(index, 1)
                      })
                    }
                  >
                    Remove
                  </AdminButton>
                </div>
                <div className="mt-6 grid gap-5 md:grid-cols-2">
                  <FieldLabel label="Name">
                    <AdminInput
                      value={item.name}
                      onChange={(event) =>
                        patch((current) => {
                          current.testimonials[index].name = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                  <FieldLabel label="Role / city">
                    <AdminInput
                      value={item.role || ''}
                      onChange={(event) =>
                        patch((current) => {
                          current.testimonials[index].role = event.target.value
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </FieldLabel>
                  <div className="md:col-span-2">
                    <FieldLabel label="Quote">
                      <AdminTextarea
                        value={item.text}
                        onChange={(event) =>
                          patch((current) => {
                            current.testimonials[index].text = event.target.value
                          })
                        }
                        className="mt-2 w-full"
                        rows={5}
                      />
                    </FieldLabel>
                  </div>
                </div>
              </AdminPanel>
            ))}
            {draft.testimonials.length < 24 && (
              <AdminButton onClick={addTestimonial}>Add testimonial</AdminButton>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-ink/8 pt-5">
          <button
            type="submit"
            disabled={saving}
            className="btn-gloss btn-gloss-dark rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save content'}
          </button>
          {saved && <p className="text-sm text-emerald-700">{saved}</p>}
          {error && <p className="text-sm text-rose-700">{error}</p>}
        </div>
      </form>
    </section>
  )
}
