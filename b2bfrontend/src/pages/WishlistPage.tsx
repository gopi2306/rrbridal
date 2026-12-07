import { AccountHeaderAction, AccountPageHeader } from '@/components/layout/AccountPageHeader'
import { Button } from '@/components/ui/Button'
import { ProductCard } from '@/components/product/ProductCard'
import { useShop } from '@/context/ShopContext'
import { useCatalog } from '@/context/CatalogContext'

export function WishlistPage() {
  const { wishlist } = useShop()
  const { products: catalogProducts, loading, error, retry } = useCatalog()
  const products = wishlist
    .map((id) => catalogProducts.find((product) => product.id === id))
    .filter((product) => product !== undefined)

  return (
    <div className="pb-16">
      <AccountPageHeader
        eyebrow="Saved"
        title="Wishlist"
        subtitle="Pieces saved for your next wholesale order."
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Wishlist' }]}
        actions={
          products.length > 0 ? (
            <AccountHeaderAction to="/collections">Browse more</AccountHeaderAction>
          ) : undefined
        }
      />

      <section className="mx-auto max-w-container-max px-margin-mobile py-8 md:px-margin-desktop md:py-10">
        {loading ? (
          <p className="text-center text-ink-muted">Loading saved products…</p>
        ) : error ? (
          <div className="text-center">
            <p className="text-rose-600">{error}</p>
            <Button className="mt-4" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-[1.35rem] border border-dashed border-outline bg-canvas-warm/40 px-6 py-14 text-center">
            <p className="font-accent text-2xl text-ink">No saved items yet</p>
            <p className="mt-2 text-sm text-ink-muted">Tap the heart on any style to keep it here.</p>
            <Button to="/collections" className="mt-6">
              Explore collections
            </Button>
          </div>
        ) : (
          <>
            <p className="mb-5 text-sm text-ink-muted">
              {products.length} saved {products.length === 1 ? 'style' : 'styles'}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} nameOverlay />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
