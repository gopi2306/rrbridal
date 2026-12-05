export function clampQuantity(value: number, min: number, max: number) {
  const lo = Math.max(1, Math.round(min) || 1)
  const hi = Math.max(lo, Math.round(max) || lo)
  if (!Number.isFinite(value)) return lo
  return Math.min(hi, Math.max(lo, Math.round(value)))
}

export function parseQuantityDraft(raw: string) {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '-' || trimmed === '+') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export type BundleProductLike = {
  moq: number
  bundlePieces?: number
  minBundles?: number
  availableBundles?: number
  stock: { total: number; available: boolean }
}

export type ColourStockLike = {
  colourId: string
  name: string
  hexCode?: string
  qtyPieces: number
  availableBundles: number
}

/** True when the product is tracked by colour and a colour must be chosen to order it. */
export function hasColours(product: { colours?: ColourStockLike[] }) {
  return (product.colours?.length ?? 0) > 0
}

export function cartLineKey(id: string, colourId?: string) {
  return colourId ? `${id}#${colourId}` : id
}

/**
 * The product as seen for one colour: sellable bundles and stock are that colour's (never above the
 * product's own). Returns the product unchanged when no matching colour is given.
 */
export function scopeToColour<T extends BundleProductLike & { colours?: ColourStockLike[] }>(
  product: T,
  colourId?: string,
): T {
  const colour = colourId ? product.colours?.find((item) => item.colourId === colourId) : undefined
  if (!colour) return product
  const availableBundles = Math.max(
    0,
    Math.min(product.availableBundles ?? colour.availableBundles, colour.availableBundles),
  )
  return {
    ...product,
    availableBundles,
    stock: {
      ...product.stock,
      total: Math.max(0, Math.min(product.stock.total, colour.qtyPieces)),
      available: product.stock.available && availableBundles > 0,
    },
  }
}

export function getBundlePieces(product: BundleProductLike) {
  const n = Math.round(Number(product.bundlePieces ?? 1))
  return Number.isFinite(n) && n > 1 ? Math.min(10_000, n) : 1
}

export function isBundledProduct(product: BundleProductLike) {
  return getBundlePieces(product) > 1
}

export function getMinOrderUnits(_product: BundleProductLike) {
  // Per-product MOQ disabled — always 1 unit (1 bundle when pcs/bundle > 1, else 1 piece).
  // Restore if business brings MOQ back:
  // if (!isBundledProduct(product)) return Math.max(1, product.moq)
  // if (product.minBundles != null) return Math.max(1, Math.round(product.minBundles))
  // return Math.max(1, Math.round(product.moq / getBundlePieces(product)))
  return 1
}

export function getMaxOrderUnits(product: BundleProductLike) {
  if (!isBundledProduct(product)) return Math.max(0, product.stock.total)
  if (product.availableBundles != null) return Math.max(0, Math.round(product.availableBundles))
  return Math.max(0, Math.round(product.stock.total / getBundlePieces(product)))
}

export function getMinOrderPieces(product: BundleProductLike) {
  return getMinOrderUnits(product) * getBundlePieces(product)
}

export function getMaxOrderPieces(product: BundleProductLike) {
  return getMaxOrderUnits(product) * getBundlePieces(product)
}

export function isProductOrderable(product: BundleProductLike) {
  const max = getMaxOrderUnits(product)
  const min = getMinOrderUnits(product)
  return product.stock.available && max >= min && max > 0
}

export function orderUnitsToPieces(units: number, product: BundleProductLike) {
  return clampQuantity(units, getMinOrderUnits(product), getMaxOrderUnits(product)) * getBundlePieces(product)
}

export function piecesToOrderUnits(pieces: number, product: BundleProductLike) {
  const bundle = getBundlePieces(product)
  if (bundle <= 1) return clampQuantity(pieces, getMinOrderUnits(product), getMaxOrderUnits(product))
  return clampQuantity(Math.round(pieces / bundle), getMinOrderUnits(product), getMaxOrderUnits(product))
}

export function clampOrderPieces(pieces: number, product: BundleProductLike) {
  return orderUnitsToPieces(piecesToOrderUnits(pieces, product), product)
}

export function formatBundleBreakdown(units: number, product: BundleProductLike) {
  const bundle = getBundlePieces(product)
  const safeUnits = Math.max(0, Math.round(units))
  if (bundle <= 1) {
    return `${safeUnits} piece${safeUnits === 1 ? '' : 's'}`
  }
  const pieces = safeUnits * bundle
  return `${safeUnits} bundle${safeUnits === 1 ? '' : 's'} × ${bundle} pcs = ${pieces} pieces`
}

/** When rounded bundles need more pieces than ledger stock. */
export function getBundleStockOverrun(units: number, product: BundleProductLike) {
  if (!isBundledProduct(product)) return null
  const pieces = Math.max(0, Math.round(units)) * getBundlePieces(product)
  const stock = Math.max(0, Math.round(product.stock.total))
  if (pieces <= stock) return null
  return { pieces, stock, extra: pieces - stock }
}

export function formatBundleStockOverrunNote(units: number, product: BundleProductLike) {
  const overrun = getBundleStockOverrun(units, product)
  if (!overrun) return null
  return `This order is ${overrun.pieces} pieces (${overrun.extra} above the ${overrun.stock} currently in stock). Extra pieces will be arranged against your order.`
}

export function formatMinOrderLabel(product: BundleProductLike) {
  // MOQ labels disabled — restore if per-product MOQ returns:
  // const min = getMinOrderUnits(product)
  // if (!isBundledProduct(product)) return `MOQ ${min}`
  // return `Min ${min} bundle${min === 1 ? '' : 's'}`
  if (!isBundledProduct(product)) return 'From 1 piece'
  return 'Min 1 bundle'
}

export function cartLineStockError(quantityPieces: number, product: BundleProductLike) {
  const minUnits = getMinOrderUnits(product)
  const maxUnits = getMaxOrderUnits(product)
  const bundle = getBundlePieces(product)
  const units = bundle > 1 ? Math.round(quantityPieces / bundle) : quantityPieces

  if (maxUnits <= 0) {
    return 'Out of stock.'
  }
  if (units > maxUnits) {
    return isBundledProduct(product)
      ? `Only ${maxUnits} bundle${maxUnits === 1 ? '' : 's'} available.`
      : `Only ${maxUnits} units available.`
  }
  if (units < minUnits) {
    return isBundledProduct(product)
      ? 'Minimum order is 1 bundle.'
      : 'Minimum order is 1 piece.'
  }
  if (bundle > 1 && quantityPieces % bundle !== 0) {
    return `Quantity must be whole bundles of ${bundle} pieces.`
  }
  return null
}
