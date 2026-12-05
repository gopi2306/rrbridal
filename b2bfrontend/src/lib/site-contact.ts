import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import site from '@/data/site'
import { fetchSiteContact } from '@/lib/api'

export type WhatsAppNumberOption = {
  id: string
  label: string
  number: string
  enabled: boolean
}

export type SiteContact = {
  phone: string
  whatsapp: string
  whatsappNumbers: WhatsAppNumberOption[]
  applyGst?: boolean
  gstRate?: number
  /** When false, Request Quotation is hidden on the cart. */
  quotationsEnabled?: boolean
  minOrderAmount?: number
  quotationCtaNote?: string
}

export const DEFAULT_SITE_CONTACT: Required<SiteContact> = {
  phone: site.phone,
  whatsapp: site.whatsapp,
  whatsappNumbers: [
    {
      id: 'wa-primary',
      label: 'Sales',
      number: site.whatsapp,
      enabled: true,
    },
  ],
  applyGst: true,
  gstRate: 5,
  quotationsEnabled: true,
  minOrderAmount: 0,
  quotationCtaNote:
    'Ask for a discount or note any enquiry. Our team will reply with an offer on this quotation.',
}

let current: Required<SiteContact> = DEFAULT_SITE_CONTACT
const listeners = new Set<() => void>()

export function getSiteContact(): Required<SiteContact> {
  return current
}

export function getSiteWhatsApp(): string {
  return current.whatsappNumbers.find((item) => item.enabled)?.number || current.whatsapp
}

export function getEnabledWhatsAppNumbers(): WhatsAppNumberOption[] {
  const enabled = current.whatsappNumbers.filter((item) => item.enabled && item.number)
  if (enabled.length) return enabled
  return [
    {
      id: 'wa-primary',
      label: 'Sales',
      number: current.whatsapp,
      enabled: true,
    },
  ]
}

export function toE164(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const candidate = trimmed.startsWith('+') ? trimmed : `+${trimmed.replace(/\D/g, '')}`
  return parsePhoneNumberFromString(candidate)?.number ?? candidate
}

export function formatSitePhone(value: string) {
  const parsed = parsePhoneNumberFromString(toE164(value))
  return parsed?.formatInternational() || value.trim()
}

export function isValidSitePhone(value: string) {
  return Boolean(parsePhoneNumberFromString(toE164(value))?.isValid())
}

export function whatsappDigits(value: string) {
  return value.replace(/\D/g, '')
}

export function isValidWhatsAppNumber(value: string) {
  const digits = whatsappDigits(value)
  return /^\d{10,15}$/.test(digits) && isValidSitePhone(`+${digits}`)
}

export function setSiteContact(next: Partial<SiteContact>) {
  const phone = (next.phone ? formatSitePhone(next.phone) : null) || current.phone || DEFAULT_SITE_CONTACT.phone
  const whatsappNumbers = (next.whatsappNumbers?.length
    ? next.whatsappNumbers
    : current.whatsappNumbers || DEFAULT_SITE_CONTACT.whatsappNumbers
  ).map((item, index) => ({
    id: item.id || `wa-${index + 1}`,
    label: item.label || `WhatsApp ${index + 1}`,
    number: whatsappDigits(item.number),
    enabled: item.enabled !== false,
  }))
  const whatsapp =
    (next.whatsapp ? whatsappDigits(next.whatsapp) : null) ||
    whatsappNumbers.find((item) => item.enabled)?.number ||
    current.whatsapp ||
    DEFAULT_SITE_CONTACT.whatsapp
  const applyGst = next.applyGst ?? current.applyGst ?? DEFAULT_SITE_CONTACT.applyGst
  const gstRate = next.gstRate != null ? Number(next.gstRate) : (current.gstRate ?? DEFAULT_SITE_CONTACT.gstRate)
  const quotationsEnabled =
    next.quotationsEnabled != null
      ? Boolean(next.quotationsEnabled)
      : (current.quotationsEnabled ?? DEFAULT_SITE_CONTACT.quotationsEnabled)
  const minOrderAmount =
    next.minOrderAmount != null
      ? Math.max(0, Number(next.minOrderAmount) || 0)
      : (current.minOrderAmount ?? DEFAULT_SITE_CONTACT.minOrderAmount)
  const quotationCtaNote =
    next.quotationCtaNote != null
      ? next.quotationCtaNote.trim()
      : (current.quotationCtaNote || DEFAULT_SITE_CONTACT.quotationCtaNote)
  current = {
    phone,
    whatsapp,
    whatsappNumbers,
    applyGst,
    gstRate,
    quotationsEnabled,
    minOrderAmount,
    quotationCtaNote,
  }
  listeners.forEach((listener) => listener())
}

export function subscribeSiteContact(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/\s/g, '')}`
}

export function useSiteContact() {
  return useSyncExternalStore(subscribeSiteContact, getSiteContact, getSiteContact)
}

export function SiteContactProvider({ children }: { children: ReactNode }) {
  const refresh = useCallback(async () => {
    try {
      const next = await fetchSiteContact()
      setSiteContact({
        phone: next.phone,
        whatsapp: next.whatsapp,
        whatsappNumbers: next.whatsappNumbers ?? [],
        applyGst: next.applyGst ?? true,
        gstRate: next.gstRate ?? 5,
        quotationsEnabled: next.quotationsEnabled !== false,
        minOrderAmount: next.minOrderAmount ?? 0,
        quotationCtaNote: next.quotationCtaNote,
      })
    } catch {
      // Keep last known / site.ts defaults when the API is unavailable.
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return children
}
