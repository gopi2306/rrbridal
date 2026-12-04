import { formatPrice } from '@/lib/data'
import { formatYouSave, getLineSave, getUnitSave, hasDiscount, type PricedItem } from '@/lib/pricing'

type ProductPriceProps = {
  item: PricedItem
  /** Piece quantity for order/cart savings. Defaults to 1 (per-piece on cards). */
  pieces?: number
  /** Hide real prices (catalogue-only access). */
  visible?: boolean
  size?: 'sm' | 'md' | 'lg'
  /** Show live “you save” for current qty (detail / cart). */
  showOrderSave?: boolean
  className?: string
}

const priceSize = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-2xl',
} as const

const mrpSize = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
} as const

export function ProductPrice({
  item,
  pieces = 1,
  visible = true,
  size = 'md',
  showOrderSave = false,
  className = '',
}: ProductPriceProps) {
  if (!visible) {
    return <p className={`font-semibold text-ink-muted ${priceSize[size]} ${className}`}>Price on request</p>
  }

  const price = item.price
  const discounted = hasDiscount(item)
  const unitSave = getUnitSave(item)
  const orderSave = showOrderSave ? getLineSave(item, pieces) : unitSave
  const saveLabel = formatYouSave(showOrderSave ? orderSave : unitSave)

  return (
    <div className={`space-y-0.5 ${className}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={`font-semibold tabular-nums ${discounted ? 'text-emerald-700' : 'text-ink'} ${priceSize[size]}`}>
          {formatPrice(price)}
        </span>
        {discounted && item.mrp != null && (
          <span className={`tabular-nums text-ink-faint line-through ${mrpSize[size]}`}>
            {formatPrice(item.mrp)}
          </span>
        )}
      </div>
      {saveLabel && (
        <p className={`font-medium text-emerald-700 ${size === 'lg' ? 'text-sm' : 'text-xs'}`}>
          {saveLabel}
          {showOrderSave && pieces > 1 ? ' on this order' : ''}
        </p>
      )}
    </div>
  )
}
