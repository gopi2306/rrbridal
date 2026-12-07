import { useMemo } from 'react'
import { logWhatsAppEnquiry } from '@/lib/api'
import { getEnabledWhatsAppNumbers, getSiteWhatsApp, useSiteContact } from '@/lib/site-contact'

export type WhatsAppEnquiryMeta = {
  source: 'product' | 'cart' | 'general'
  databaseKey?: string
  productId?: string
  productName?: string
  note?: string
}

export function buildWhatsAppUrl(message: string, number?: string): string {
  const target = (number || getSiteWhatsApp()).replace(/\D/g, '')
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`
}

/** Opens WhatsApp’s call flow for the given number (voice/video in the app UI). */
export function buildWhatsAppVideoCallUrl(number?: string): string {
  const target = (number || getSiteWhatsApp()).replace(/\D/g, '')
  return `https://wa.me/call/${target}`
}

export function trackWhatsAppEnquiry(meta: WhatsAppEnquiryMeta) {
  void logWhatsAppEnquiry(meta).catch(() => undefined)
}

export function generalEnquiryMessage(): string {
  return 'Hi, I want to inquiry for your catalogue.'
}

export function generalEnquiryUrl(number?: string): string {
  return buildWhatsAppUrl(generalEnquiryMessage(), number)
}

export function productEnquiryMessage(productName: string, productUrl: string, outOfStock = false): string {
  if (outOfStock) {
    return `Hi, I want to inquiry for this product. It is currently out of stock, but we still need this item:\n\n*${productName}*\n${productUrl}`
  }
  return `Hi, I want to inquiry for this product:\n\n*${productName}*\n${productUrl}`
}

export function productEnquiryUrl(
  productName: string,
  productUrl: string,
  outOfStock = false,
  number?: string,
): string {
  return buildWhatsAppUrl(productEnquiryMessage(productName, productUrl, outOfStock), number)
}

export function getProductShareUrl(path: string): string {
  const productPath = path.startsWith('/') ? path : `/product/${path}`
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${productPath}`
  }
  return productPath
}

export interface CartLineForWhatsApp {
  name: string
  quantity: number
  price?: number | null
  slug: string
  bundlePieces?: number
}

export function cartEnquiryMessage(
  lines: CartLineForWhatsApp[],
  includePrices = true,
  quotation?: { quoteNo: string; subtotal: number; gstAmount: number; grandTotal: number } | null,
): string {
  if (lines.length === 0) return generalEnquiryMessage()

  const items = lines
    .map((line, i) => {
      const url = getProductShareUrl(line.slug)
      const priceBit = includePrices && line.price != null ? ` @ ₹${line.price}` : ''
      const bundle = Math.max(1, Math.round(Number(line.bundlePieces) || 1))
      const qtyLabel =
        bundle > 1
          ? `${Math.round(line.quantity / bundle)} bundles (${line.quantity} pcs)`
          : `Qty ${line.quantity}`
      return `${i + 1}. *${line.name}* — ${qtyLabel}${priceBit}\n   ${url}`
    })
    .join('\n\n')

  const total = lines.reduce((sum, l) => sum + (l.price ?? 0) * l.quantity, 0)
  let totalLine = includePrices
    ? `\n\n*Estimated total:* ₹${total.toLocaleString('en-IN')}\n\nPlease share availability and bulk pricing.`
    : '\n\nPlease share availability and bulk pricing.'

  if (quotation) {
    totalLine = `\n\n*Quotation ${quotation.quoteNo}*\nSubtotal: ₹${quotation.subtotal.toLocaleString('en-IN')}\nGST (5%): ₹${quotation.gstAmount.toLocaleString('en-IN')}\n*Grand total: ₹${quotation.grandTotal.toLocaleString('en-IN')}*\n\nQuotation PDF has been emailed. Please confirm stock and payment against bank details.`
  }

  return `Hi, I would like to enquire about the following wholesale order:\n\n${items}${totalLine}`
}

export function cartEnquiryUrl(
  lines: CartLineForWhatsApp[],
  includePrices = true,
  number?: string,
  quotation?: { quoteNo: string; subtotal: number; gstAmount: number; grandTotal: number } | null,
): string {
  return buildWhatsAppUrl(cartEnquiryMessage(lines, includePrices, quotation), number)
}

export function useGeneralEnquiryUrl() {
  const { whatsapp } = useSiteContact()
  return useMemo(() => generalEnquiryUrl(), [whatsapp])
}

export function useProductEnquiryUrl(productName: string, productUrl: string, outOfStock = false) {
  const { whatsapp } = useSiteContact()
  return useMemo(
    () => productEnquiryUrl(productName, productUrl, outOfStock),
    [whatsapp, productName, productUrl, outOfStock],
  )
}

export function useCartEnquiryUrl(lines: CartLineForWhatsApp[], includePrices = true) {
  const { whatsapp } = useSiteContact()
  return useMemo(() => cartEnquiryUrl(lines, includePrices), [whatsapp, lines, includePrices])
}

export function useWhatsAppMessageUrl(message: string) {
  const { whatsapp } = useSiteContact()
  return useMemo(() => buildWhatsAppUrl(message), [whatsapp, message])
}

export function useWhatsAppOptions() {
  const contact = useSiteContact()
  return useMemo(() => getEnabledWhatsAppNumbers(), [contact])
}
