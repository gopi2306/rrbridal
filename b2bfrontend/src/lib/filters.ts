import type { Product } from '@/types'

export type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'popular' | 'newest'

export type HighlightFilter = NonNullable<Product['featured']>

export interface ProductFiltersState {
  search: string
  priceMin: number
  priceMax: number
  moq: number[]
  fabrics: string[]
  bottoms: string[]
  dupattas: string[]
  colours: string[]
  inStockOnly: boolean
  subcategories: string[]
  highlights: HighlightFilter[]
  sort: SortOption
}

export interface ColourOption {
  value: string
  label: string
  hexCode: string
}

export interface FilterMeta {
  priceMin: number
  priceMax: number
  moqOptions: number[]
  fabricOptions: string[]
  bottomOptions: string[]
  dupattaOptions: string[]
  colourOptions: ColourOption[]
  subcategoryOptions: { value: string; label: string }[]
  highlightOptions: { value: HighlightFilter; label: string }[]
}

const HIGHLIGHT_LABELS: Record<HighlightFilter, string> = {
  summer: 'Summer picks',
  month: 'Product of the month',
  new: 'New arrivals',
}

export function buildFilterMeta(products: Product[], categoryChildren?: { label: string; href: string }[]): FilterMeta {
  const prices = products.map((p) => p.price).filter((price): price is number => price != null)
  const subcategoryOptions =
    categoryChildren?.map((child) => ({
      value: child.href.split('/').pop() ?? '',
      label: child.label,
    })) ?? []

  const highlightValues = [...new Set(products.map((p) => p.featured).filter(Boolean))] as HighlightFilter[]

  const colourMap = new Map<string, ColourOption>()
  for (const product of products) {
    for (const colour of product.colours ?? []) {
      const value = (colour.colourId || colour.code || colour.name).trim()
      if (!value || colourMap.has(value)) continue
      colourMap.set(value, {
        value,
        label: colour.name || colour.code || value,
        hexCode: colour.hexCode || '#e7e0d5',
      })
    }
  }

  return {
    priceMin: prices.length ? Math.min(...prices) : 0,
    priceMax: prices.length ? Math.max(...prices) : 0,
    moqOptions: [...new Set(products.map((p) => p.moq))].sort((a, b) => a - b),
    fabricOptions: [...new Set(products.map((p) => p.specifications.fabric).filter(Boolean))].sort(),
    bottomOptions: [...new Set(products.map((p) => p.specifications.bottom).filter(Boolean))].sort(),
    dupattaOptions: [...new Set(products.map((p) => p.specifications.dupatta).filter(Boolean))].sort(),
    colourOptions: [...colourMap.values()].sort((a, b) => a.label.localeCompare(b.label)),
    subcategoryOptions,
    highlightOptions: highlightValues.map((value) => ({
      value,
      label: HIGHLIGHT_LABELS[value],
    })),
  }
}

export function createDefaultFilters(meta: FilterMeta): ProductFiltersState {
  return {
    search: '',
    priceMin: meta.priceMin,
    priceMax: meta.priceMax,
    moq: [],
    fabrics: [],
    bottoms: [],
    dupattas: [],
    colours: [],
    inStockOnly: false,
    subcategories: [],
    highlights: [],
    sort: 'featured',
  }
}

export function countActiveFilters(state: ProductFiltersState, defaults: ProductFiltersState): number {
  let count = 0
  if (state.search.trim()) count++
  if (state.priceMin > defaults.priceMin || state.priceMax < defaults.priceMax) count++
  // if (state.moq.length) count++
  if (state.fabrics.length) count++
  if (state.bottoms.length) count++
  if (state.dupattas.length) count++
  if (state.colours.length) count++
  if (state.inStockOnly) count++
  if (state.subcategories.length) count++
  if (state.highlights.length) count++
  return count
}

function sortProducts(list: Product[], sort: SortOption): Product[] {
  const copy = [...list]
  switch (sort) {
    case 'price-asc':
      return copy.sort((a, b) => (a.price ?? 0) - (b.price ?? 0))
    case 'price-desc':
      return copy.sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
    case 'popular':
      return copy.sort((a, b) => b.views - a.views)
    case 'newest':
      return copy.reverse()
    case 'featured':
    default:
      return copy.sort((a, b) => {
        const af = a.featured ? 1 : 0
        const bf = b.featured ? 1 : 0
        if (bf !== af) return bf - af
        return b.views - a.views
      })
  }
}

export function applyProductFilters(products: Product[], state: ProductFiltersState): Product[] {
  const needle = state.search.trim().toLowerCase()
  const filtered = products.filter((product) => {
    if (needle) {
      const haystack = [
        product.name,
        product.sku,
        product.category?.name,
        typeof product.subCategory === 'string' ? product.subCategory : product.subCategory?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    if (product.price != null && (product.price < state.priceMin || product.price > state.priceMax)) return false
    // if (state.moq.length && !state.moq.includes(product.moq)) return false
    if (state.fabrics.length && !state.fabrics.includes(product.specifications.fabric)) return false
    if (state.bottoms.length && !state.bottoms.includes(product.specifications.bottom)) return false
    if (state.dupattas.length && !state.dupattas.includes(product.specifications.dupatta)) return false
    if (state.colours.length) {
      const productColours = product.colours ?? []
      const matchesColour = productColours.some((colour) => {
        const keys = [colour.colourId, colour.code, colour.name].filter(Boolean)
        return keys.some((key) => state.colours.includes(key))
      })
      if (!matchesColour) return false
    }
    if (state.inStockOnly && !product.stock?.available) return false
    if (state.subcategories.length) {
      const sub = product.categoryPath.split('/')[1]
      if (!sub || !state.subcategories.includes(sub)) return false
    }
    if (state.highlights.length && (!product.featured || !state.highlights.includes(product.featured))) {
      return false
    }
    return true
  })

  return sortProducts(filtered, state.sort)
}

export const SORT_LABELS: Record<SortOption, string> = {
  featured: 'Featured',
  'price-asc': 'Price: Low to High',
  'price-desc': 'Price: High to Low',
  popular: 'Most Popular',
  newest: 'Newest',
}
