import type { Product } from '@/types'
import { getRelatedProducts } from '@/lib/data'
import { ProductCard } from './ProductCard'
import { Stagger, StaggerItem } from '@/components/ui/FadeIn'
import { useCatalog } from '@/context/CatalogContext'
import { Link } from 'react-router-dom'

interface RelatedProductsProps {
  product: Product
}

export function RelatedProducts({ product }: RelatedProductsProps) {
  const { products } = useCatalog()
  const related = getRelatedProducts(product, 6, products)
  if (related.length === 0) return null

  return (
    <section className="border-t border-outline/70 bg-canvas-warm px-margin-mobile py-10 md:px-margin-desktop md:py-12">
      <div className="mx-auto max-w-container-max">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="label-caps text-brand">You may also like</p>
            <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-ink md:text-2xl">
              More from this collection
            </h2>
          </div>
          <Link
            to={`/${product.category.key}`}
            className="shrink-0 text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            View collection →
          </Link>
        </div>

        <Stagger className="mt-5 grid grid-cols-3 gap-x-2.5 gap-y-5 sm:grid-cols-4 sm:gap-x-3 md:grid-cols-5 lg:grid-cols-6 lg:gap-x-4">
          {related.map((item) => (
            <StaggerItem key={item.id}>
              <ProductCard product={item} variant="catalog" className="text-[12px] [&_h3]:text-xs [&_h3]:leading-snug" />
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  )
}
