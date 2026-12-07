export type FlyToCartRequest = {
  id: string
  imageUrl: string
  from: DOMRect
  /** Optional bag spawn near the product; defaults beside `from`. */
  bagOrigin?: { x: number; y: number }
  /** 'fly' = card/PDP path into header; 'drop' = rail garment into rising bag. */
  mode?: 'fly' | 'drop'
}

export type BadgePopRequest = {
  id: string
}

type FlyListener = (payload: FlyToCartRequest) => void
type BadgeListener = (payload: BadgePopRequest) => void

const flyListeners = new Set<FlyListener>()
const badgeListeners = new Set<BadgeListener>()

export function subscribeFlyToCart(listener: FlyListener) {
  flyListeners.add(listener)
  return () => {
    flyListeners.delete(listener)
  }
}

export function emitFlyToCart(payload: Omit<FlyToCartRequest, 'id'> & { id?: string }) {
  const event: FlyToCartRequest = {
    ...payload,
    id: payload.id ?? `fly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    mode: payload.mode ?? 'fly',
  }
  flyListeners.forEach((listener) => listener(event))
  return event.id
}

export function subscribeBadgePop(listener: BadgeListener) {
  badgeListeners.add(listener)
  return () => {
    badgeListeners.delete(listener)
  }
}

export function emitBadgePop() {
  const event: BadgePopRequest = {
    id: `badge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  }
  badgeListeners.forEach((listener) => listener(event))
}

export function getCartTargetRect(): DOMRect | null {
  const el = document.querySelector<HTMLElement>('[data-cart-target]')
  return el?.getBoundingClientRect() ?? null
}
