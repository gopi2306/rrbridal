import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAccess } from '@/context/AccessContext'
import { ApiRequestError, fetchCategories, fetchProducts, type ApiError } from '@/lib/api'
import type { Product, StorefrontCategory, StorefrontOffer } from '@/types'

interface CatalogContextValue {
  products: Product[]
  categories: StorefrontCategory[]
  loading: boolean
  error: string | null
  sourceErrors: ApiError[]
  retry: () => void
  getProduct: (id: string) => Product | undefined
}

const CatalogContext = createContext<CatalogContextValue | null>(null)

function normalizeProduct(product: StorefrontOffer, index: number): Product {
  const subKey =
    typeof product.subCategory === 'string'
      ? product.subCategory
      : product.subCategory?.key || product.subCategory?.name
  const bundlePieces = Math.max(1, Math.round(Number(product.bundlePieces) || 1))
  const moq = Math.max(1, Math.round(Number(product.moq) || 1))
  // MOQ-derived minBundles disabled — storefront minimum is always 1.
  // const minBundles =
  //   product.minBundles != null
  //     ? Math.max(1, Math.round(product.minBundles))
  //     : bundlePieces > 1
  //       ? Math.max(1, Math.round(moq / bundlePieces))
  //       : moq
  const minBundles = 1
  const availableBundles =
    product.availableBundles != null
      ? Math.max(0, Math.round(product.availableBundles))
      : bundlePieces > 1
        ? Math.max(0, Math.round((product.stock?.total ?? 0) / bundlePieces))
        : Math.max(0, product.stock?.total ?? 0)
  return {
    ...product,
    id: product.id || `${product.databaseKey}:${product.productId}`,
    images: product.images ?? [],
    specifications: product.specifications ?? {},
    moq,
    bundlePieces,
    minBundles,
    availableBundles,
    stock: {
      total: product.stock?.total ?? 0,
      warehouse: product.stock?.warehouse ?? 0,
      store: product.stock?.store ?? 0,
      inTransit: product.stock?.inTransit ?? 0,
      available: product.stock?.available ?? availableBundles > 0,
    },
    views: 0,
    categoryPath: [product.category.key, subKey].filter(Boolean).join('/'),
    featured: index < 8 ? 'new' : index < 16 ? 'month' : 'summer',
  }
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { ready, session, refresh } = useAccess()
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<StorefrontCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sourceErrors, setSourceErrors] = useState<ApiError[]>([])
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  const sessionKey = session?.authenticated ? `${session.email}:${session.accessLevel}` : ''
  const hasCatalogRef = useRef(false)

  useEffect(() => {
    if (!ready) return
    if (!sessionKey) {
      hasCatalogRef.current = false
      setProducts([])
      setCategories([])
      setLoading(false)
      setError(null)
      return
    }

    const controller = new AbortController()
    if (!hasCatalogRef.current) setLoading(true)
    setError(null)

    Promise.all([fetchProducts(controller.signal), fetchCategories(controller.signal)])
      .then(([productResponse, categoryResponse]) => {
        setProducts(productResponse.data.map(normalizeProduct))
        setCategories(categoryResponse.data)
        setSourceErrors([...(productResponse.errors ?? []), ...(categoryResponse.errors ?? [])])
        hasCatalogRef.current = true
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        if (reason instanceof ApiRequestError && (reason.code === 'ACCESS_REVOKED' || reason.status === 401)) {
          void refresh()
          return
        }
        setError(reason instanceof Error ? reason.message : 'Unable to load the catalogue.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [attempt, ready, sessionKey, refresh])

  const getProduct = useCallback(
    (id: string) => products.find((product) => product.id === id),
    [products],
  )

  const value = useMemo(
    () => ({ products, categories, loading, error, sourceErrors, retry, getProduct }),
    [products, categories, loading, error, sourceErrors, retry, getProduct],
  )

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const value = useContext(CatalogContext)
  if (!value) throw new Error('useCatalog must be used within CatalogProvider')
  return value
}
