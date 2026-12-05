import type { Product } from '@/types'
import { getRelatedProducts } from '@/lib/data'
import { ProductCard } from './ProductCard'
import { Stagger, StaggerItem } from '@/components/ui/FadeIn'
import { ShopHeading } from '@/components/home/ShopHeading'
import { useCatalog } from '@/context/CatalogContext'

interface RelatedProductsProps {
  product: Product
}

export function RelatedProducts({ product }: RelatedProductsProps) {
  const { products } = useCatalog()
  const related = getRelatedProducts(product, 4, products)
  if (related.length === 0) return null

  return (
    <section className="border-t border-outline/70 bg-canvas-warm px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto max-w-container-max">
        <ShopHeading
          eyebrow="You may also like"
          title="More from this collection"
          href={`/${product.category.key}`}
          linkLabel="View collection"
        />
        <Stagger className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4 lg:gap-x-6">
          {related.map((item) => (
            <StaggerItem key={item.id}>
              <ProductCard product={item} />
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  )
}
