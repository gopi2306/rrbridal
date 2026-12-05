import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Product } from '@/types'
import type { RetailerProfile } from '@/types'
import { useCatalog } from '@/context/CatalogContext'
import { useAccess } from '@/context/AccessContext'
import {
  cartLineKey,
  clampOrderPieces,
  getMinOrderPieces,
  hasColours,
  scopeToColour,
} from '@/lib/quantity'

export interface CartLine {
  id: string
  quantity: number
  /** Picked colour for colour-tracked products. */
  colourId?: string
}

export interface CartProductLine {
  /** The product scoped to the line's colour: stock and bundles are that colour's. */
  product: Product
  quantity: number
  colourId?: string
  colourName?: string
  /** Unique per product and colour; use for remove / quantity updates. */
  lineKey: string
}

interface ShopContextValue {
  profile: RetailerProfile | null
  cart: CartLine[]
  wishlist: string[]
  cartCount: number
  wishlistCount: number
  saveProfile: (profile: RetailerProfile) => boolean
  clearProfile: () => void
  /** Colour-tracked products need a `colourId`. */
  addToCart: (product: Product, quantity?: number, colourId?: string) => void
  removeFromCart: (lineKey: string) => void
  updateCartQty: (lineKey: string, quantity: number) => void
  removeCartLines: (lineKeys: string[]) => void
  clearCart: () => void
  toggleWishlist: (id: string) => void
  isInWishlist: (id: string) => boolean
  getCartProducts: () => CartProductLine[]
  notifyOutOfStock: (items: Array<{ id: string; name: string; sku?: string }>) => void
}

const ShopContext = createContext<ShopContextValue | null>(null)

const CART_KEY = 'bilal_cart'
const WISH_KEY = 'bilal_wishlist'
const PROFILE_KEY = 'bilal_retailer_profile'

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function ShopProvider({ children }: { children: ReactNode }) {
  const { getProduct, loading: catalogLoading, products } = useCatalog()
  const { session } = useAccess()
  const [cart, setCart] = useState<CartLine[]>(() =>
    loadJson<unknown[]>(CART_KEY, []).filter(
      (line): line is CartLine =>
        typeof line === 'object' &&
        line !== null &&
        typeof (line as CartLine).id === 'string' &&
        typeof (line as CartLine).quantity === 'number',
    ),
  )
  const [wishlist, setWishlist] = useState<string[]>(() =>
    loadJson<unknown[]>(WISH_KEY, []).filter((id): id is string => typeof id === 'string' && id.includes(':')),
  )
  const [profile, setProfile] = useState<RetailerProfile | null>(() => loadJson(PROFILE_KEY, null))
  const [outOfStockModalItems, setOutOfStockModalItems] = useState<Array<{ id: string; name: string; sku?: string }>>([])

  const notifyOutOfStock = useCallback((items: Array<{ id: string; name: string; sku?: string }>) => {
    if (!items.length) return
    setOutOfStockModalItems((prev) => {
      const existingIds = new Set(prev.map((p) => p.id))
      const brandNew = items.filter((u) => !existingIds.has(u.id))
      return brandNew.length > 0 ? [...prev, ...brandNew] : prev
    })
  }, [])

  // Automatically sweep cart for out-of-stock items whenever catalog loads or updates
  useEffect(() => {
    if (catalogLoading || products.length === 0 || cart.length === 0) return
    const unavailable: Array<{ id: string; name: string; sku?: string }> = []
    for (const line of cart) {
      const product = getProduct(line.id)
      if (!product) continue
      const colour = line.colourId ? product.colours?.find((item) => item.colourId === line.colourId) : undefined
      // A colour-tracked product needs a valid colour (old cart lines have none).
      const missingColour = hasColours(product) && !colour
      const scoped = scopeToColour(product, line.colourId)
      if (
        missingColour ||
        scoped.stock.total <= 0 ||
        (scoped.availableBundles != null && scoped.availableBundles <= 0) ||
        !scoped.stock.available
      ) {
        unavailable.push({
          id: cartLineKey(line.id, line.colourId),
          name: colour ? `${product.name} (${colour.name})` : product.name,
          sku: product.sku,
        })
      }
    }
    if (unavailable.length > 0) {
      const removedKeys = new Set(unavailable.map((u) => u.id))
      setCart((prev) => prev.filter((line) => !removedKeys.has(cartLineKey(line.id, line.colourId))))
      notifyOutOfStock(unavailable)
    }
  }, [catalogLoading, products, getProduct, cart, notifyOutOfStock])

  useEffect(() => {
    if (!session?.authenticated || !session.email) return
    setProfile({
      businessName: session.businessName || '',
      contactName: session.contactName || '',
      email: session.email,
      phone: session.phone || '',
      city: session.city || '',
    })
  }, [session])

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
  }, [cart])

  useEffect(() => {
    localStorage.setItem(WISH_KEY, JSON.stringify(wishlist))
  }, [wishlist])

  useEffect(() => {
    if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
    else localStorage.removeItem(PROFILE_KEY)
  }, [profile])

  const addToCart = useCallback(
    (baseProduct: Product, quantity = getMinOrderPieces(baseProduct), colourId?: string) => {
      const colour = colourId ? baseProduct.colours?.find((item) => item.colourId === colourId) : undefined
      // Colour-tracked products are ordered per colour.
      if (hasColours(baseProduct) && !colour) return
      const product = scopeToColour(baseProduct, colour?.colourId)
      const label = colour ? `${baseProduct.name} (${colour.name})` : baseProduct.name
      if (
        product.stock.total <= 0 ||
        (product.availableBundles != null && product.availableBundles <= 0) ||
        !product.stock.available
      ) {
        notifyOutOfStock([{ id: cartLineKey(product.id, colour?.colourId), name: label, sku: product.sku }])
        return
      }
      setCart((prev) => {
        const existing = prev.find((l) => l.id === product.id && l.colourId === colour?.colourId)
        const addQty = clampOrderPieces(quantity, product)
        if (existing) {
          const next = clampOrderPieces(existing.quantity + addQty, product)
          return prev.map((l) => (l === existing ? { ...l, quantity: next } : l))
        }
        return [
          ...prev,
          { id: product.id, quantity: addQty, ...(colour ? { colourId: colour.colourId } : {}) },
        ]
      })
    },
    [notifyOutOfStock],
  )

  const removeFromCart = useCallback((lineKey: string) => {
    setCart((prev) => prev.filter((l) => cartLineKey(l.id, l.colourId) !== lineKey))
  }, [])

  const updateCartQty = useCallback(
    (lineKey: string, quantity: number) => {
      setCart((prev) =>
        prev.map((l) => {
          if (cartLineKey(l.id, l.colourId) !== lineKey) return l
          const product = getProduct(l.id)
          if (!product) return { ...l, quantity: Math.max(1, quantity) }
          return { ...l, quantity: clampOrderPieces(quantity, scopeToColour(product, l.colourId)) }
        }),
      )
    },
    [getProduct],
  )

  const removeCartLines = useCallback((lineKeys: string[]) => {
    const removed = new Set(lineKeys)
    setCart((prev) => prev.filter((line) => !removed.has(cartLineKey(line.id, line.colourId))))
  }, [])

  const clearCart = useCallback(() => setCart([]), [])

  const toggleWishlist = useCallback((id: string) => {
    setWishlist((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }, [])

  const isInWishlist = useCallback((id: string) => wishlist.includes(id), [wishlist])

  const saveProfile = useCallback((next: RetailerProfile) => {
    if (!next.businessName.trim() || !next.contactName.trim() || !next.email.trim() || !next.phone.trim()) return false
    setProfile(next)
    return true
  }, [])

  const clearProfile = useCallback(() => setProfile(null), [])

  const getCartProducts = useCallback((): CartProductLine[] => {
    return cart
      .map((line): CartProductLine | null => {
        const product = getProduct(line.id)
        if (!product) return null
        const colour = line.colourId ? product.colours?.find((item) => item.colourId === line.colourId) : undefined
        return {
          product: scopeToColour(product, line.colourId),
          quantity: line.quantity,
          colourId: colour?.colourId,
          colourName: colour?.name,
          lineKey: cartLineKey(line.id, line.colourId),
        }
      })
      .filter((x): x is CartProductLine => x !== null)
  }, [cart, getProduct])

  const value = useMemo<ShopContextValue>(
    () => ({
      profile,
      cart,
      wishlist,
      cartCount: cart.reduce((n, l) => n + l.quantity, 0),
      wishlistCount: wishlist.length,
      saveProfile,
      clearProfile,
      addToCart,
      removeFromCart,
      updateCartQty,
      removeCartLines,
      clearCart,
      toggleWishlist,
      isInWishlist,
      getCartProducts,
      notifyOutOfStock,
    }),
    [
      profile,
      cart,
      wishlist,
      saveProfile,
      clearProfile,
      addToCart,
      removeFromCart,
      updateCartQty,
      removeCartLines,
      clearCart,
      toggleWishlist,
      isInWishlist,
      getCartProducts,
      notifyOutOfStock,
    ],
  )

  return (
    <ShopContext.Provider value={value}>
      {children}
      {outOfStockModalItems.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="rounded-full bg-amber-100 p-2.5 text-amber-700 shrink-0">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="font-accent text-lg font-bold text-stone-900 leading-tight">
                  Item(s) Out of Stock
                </h3>
                <p className="text-xs text-stone-500">Removed from your cart</p>
              </div>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              The following item(s) are currently out of stock and have been removed from your cart:
            </p>

            <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 max-h-48 overflow-y-auto space-y-2 text-xs">
              {outOfStockModalItems.map((item) => (
                <li key={item.id} className="pt-2 first:pt-0 flex flex-col">
                  <span className="font-semibold text-stone-900">{item.name}</span>
                  {item.sku && (
                    <span className="text-[11px] font-mono text-stone-400">SKU: {item.sku}</span>
                  )}
                </li>
              ))}
            </ul>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setOutOfStockModalItems([])}
                className="w-full sm:w-auto rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-stone-800 transition"
              >
                Okay, got it
              </button>
            </div>
          </div>
        </div>
      )}
    </ShopContext.Provider>
  )
}

export function useShop() {
  const ctx = useContext(ShopContext)
  if (!ctx) throw new Error('useShop must be used within ShopProvider')
  return ctx
}
