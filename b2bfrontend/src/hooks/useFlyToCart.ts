import { useCallback, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Product } from '@/types'
import { useShop } from '@/context/ShopContext'
import { isTactileCartEnabled } from '@/lib/featureFlags'
import { getProductImage } from '@/lib/images'
import {
  hasColours,
  scopeToColour,
  getMinOrderPieces,
} from '@/lib/quantity'
import {
  emitBadgePop,
  emitFlyToCart,
} from '@/components/tactile-cart/flyToCartBus'

export type FlyAddResult = 'added' | 'blocked'

function wouldAddSucceed(product: Product, colourId?: string): boolean {
  const colour = colourId ? product.colours?.find((item) => item.colourId === colourId) : undefined
  if (hasColours(product) && !colour) return false
  const scoped = scopeToColour(product, colour?.colourId)
  if (
    scoped.stock.total <= 0 ||
    (scoped.availableBundles != null && scoped.availableBundles <= 0) ||
    !scoped.stock.available
  ) {
    return false
  }
  return true
}

function resolveImageRect(
  imageRef?: RefObject<HTMLElement | null>,
  fallbackSelector?: string,
): DOMRect | null {
  const fromRef = imageRef?.current?.getBoundingClientRect()
  if (fromRef && fromRef.width > 0) return fromRef
  if (fallbackSelector) {
    const el = document.querySelector<HTMLElement>(fallbackSelector)
    const rect = el?.getBoundingClientRect()
    if (rect && rect.width > 0) return rect
  }
  return null
}

/**
 * Wraps existing `addToCart` with optional fly-to-bag animation.
 * Cart logic stays in ShopContext — this only animates on success.
 */
export function useFlyToCart(options?: {
  imageRef?: RefObject<HTMLElement | null>
  /** CSS selector used when imageRef is missing (e.g. PDP gallery). */
  imageSelector?: string
}) {
  const { addToCart } = useShop()
  const [shakeKey, setShakeKey] = useState(0)
  const busyRef = useRef(false)

  const flyAdd = useCallback(
    (
      product: Product,
      quantity?: number,
      colourId?: string,
      anim?: {
        imageUrl?: string
        mode?: 'fly' | 'drop'
        from?: DOMRect | null
        bagOrigin?: { x: number; y: number }
        /** Add without launching another fly (e.g. extra colour lines). */
        skipAnimation?: boolean
        /** Allow overlapping flies (e.g. staggered “add complete look”). */
        allowOverlap?: boolean
      },
    ): FlyAddResult => {
      const ok = wouldAddSucceed(product, colourId)
      // Always call the real cart API first — OOS modal / clamps stay unchanged.
      addToCart(product, quantity ?? getMinOrderPieces(product), colourId)

      if (!ok) {
        setShakeKey((n) => n + 1)
        return 'blocked'
      }

      if (anim?.skipAnimation || !isTactileCartEnabled || (busyRef.current && !anim?.allowOverlap)) {
        if (!anim?.skipAnimation) emitBadgePop()
        return 'added'
      }

      const from =
        anim?.from ??
        resolveImageRect(options?.imageRef, options?.imageSelector ?? '[data-fly-image]')
      const imageUrl = anim?.imageUrl ?? getProductImage(product)

      if (!from) {
        emitBadgePop()
        return 'added'
      }

      if (!anim?.allowOverlap) {
        busyRef.current = true
        window.setTimeout(() => {
          busyRef.current = false
        }, 2000)
      }
      emitFlyToCart({
        imageUrl,
        from,
        mode: anim?.mode ?? 'fly',
        bagOrigin: anim?.bagOrigin,
      })

      return 'added'
    },
    [addToCart, options?.imageRef, options?.imageSelector],
  )

  return { flyAdd, shakeKey, tactileEnabled: isTactileCartEnabled }
}
