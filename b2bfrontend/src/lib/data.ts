import { categories, getCategoryImage } from '@/data/categories'
import type { Category, Product } from '@/types'

const products: Product[] = []
export { categories, getCategoryImage, products }

export function getProductBySlug(slug: string): Product | undefined {
  return products.find((p) => p.slug === slug)
}

export function getProductsByFeatured(featured: Product['featured'], source = products): Product[] {
  return source.filter((p) => p.featured === featured)
}

export function getProductsByCategory(categoryId: string, subPath?: string, source = products): Product[] {
  const prefix = subPath ? `${categoryId}/${subPath}` : categoryId
  return source.filter((p) =>
    subPath ? p.categoryPath === prefix : p.categoryPath.startsWith(categoryId),
  )
}

export function getCategoryById(id: string): Category | undefined {
  return categories.find((c) => c.id === id)
}

export function formatPrice(inr: number | null | undefined): string {
  if (inr == null || Number.isNaN(Number(inr))) return 'Price on request'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(inr)
}

function isPremiumLineProduct(product: Product): boolean {
  const path = product.categoryPath
  return (
    path.startsWith('party-wear-suits') ||
    path.startsWith('party-wear-frocks') ||
    path.startsWith('half-saree') ||
    path.startsWith('premium/') ||
    path.includes('premium-party') ||
    path.startsWith('partywear/')
  )
}

/** Premium, partywear, and occasion pieces for the homepage premium line section */
export function getPremiumLineProducts(limit = 6, source = products): Product[] {
  const primary = source.filter(isPremiumLineProduct)
  const primaryIds = new Set(primary.map((p) => p.id))

  const secondary = source
    .filter((p) => !primaryIds.has(p.id) && p.moq <= 3 && (p.price ?? 0) >= 2295)
    .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))

  return [...primary, ...secondary]
    .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
    .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
    .slice(0, limit)
}

export function getRelatedProducts(product: Product, limit = 4, source = products): Product[] {
  const categoryId = product.categoryPath.split('/')[0]
  return source
    .filter((p) => p.id !== product.id && p.categoryPath.startsWith(categoryId))
    .slice(0, limit)
}

export function getFeaturedCategories(limit = 4): Category[] {
  return categories.slice(0, limit)
}

/** Six categories for the homepage collage grid */
export function getHomeCollageCategories(): Category[] {
  return categories.slice(0, 6)
}
