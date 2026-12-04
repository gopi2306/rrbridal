import { formatPrice } from '@/lib/data'

export type PricedItem = {
  price?: number | null
  mrp?: number | null
}

/** Per-piece save when MRP is above selling price. */
export function getUnitSave(item: PricedItem) {
  const price = Number(item.price)
  const mrp = Number(item.mrp)
  if (!Number.isFinite(price) || !Number.isFinite(mrp) || mrp <= price || price < 0) return 0
  return Math.round(mrp - price)
}

export function hasDiscount(item: PricedItem) {
  return getUnitSave(item) > 0
}

/** Total save for a line: unit save × piece quantity. */
export function getLineSave(item: PricedItem, pieces: number) {
  const qty = Math.max(0, Math.round(Number(pieces) || 0))
  return getUnitSave(item) * qty
}

export function formatYouSave(amount: number) {
  if (amount <= 0) return null
  return `You save ${formatPrice(amount)}`
}
