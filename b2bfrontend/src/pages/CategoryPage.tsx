import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ProductCard } from '@/components/product/ProductCard'
import { ActiveFilterChips, CatalogToolbar } from '@/components/catalog/CatalogToolbar'
import { ProductFilters } from '@/components/catalog/ProductFilters'
import { BreadcrumbBar } from '@/components/layout/BreadcrumbBar'
import { Button } from '@/components/ui/Button'
import { categories, getCategoryById, getCategoryImage } from '@/lib/data'
import { useCatalog } from '@/context/CatalogContext'
import {
  applyProductFilters,
  buildFilterMeta,
  countActiveFilters,
  createDefaultFilters,
  type ProductFiltersState,
  type SortOption,
} from '@/lib/filters'
import type { NavChild } from '@/types'

const EMPTY_CHILDREN: NavChild[] = []
const SHELL = 'mx-auto w-full max-w-[1680px] px-4 sm:px-6 lg:px-8'

function ChevronIcon({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
    </svg>
  )
}

export function CategoryPage() {
  const { categoryId, '*': subPath } = useParams()
  const { products: catalogProducts, categories: storeCategories, loading, error, retry } = useCatalog()
  const sub = subPath?.replace(/^\//, '') || undefined
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const categoryScrollRef = useRef<HTMLDivElement>(null)

  const scrollCategories = (dir: -1 | 1) => {
    categoryScrollRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' })
  }

  const category = useMemo(() => {
    if (!categoryId) return undefined
    const staticCategory = getCategoryById(categoryId)
    if (staticCategory) return staticCategory

    const liveCategory = storeCategories.find((item) => item.key === categoryId)
    const productCategory = catalogProducts.find((item) => item.category.key === categoryId)?.category
    const discovered = liveCategory ?? (productCategory
      ? {
          key: productCategory.key,
          name: productCategory.name,
          productCount: catalogProducts.filter((item) => item.category.key === productCategory.key).length,
        }
      : undefined)
    if (!discovered) return undefined

    return {
      id: discovered.key,
      title: discovered.name,
      href: `/${discovered.key}`,
      image: getCategoryImage(discovered.key),
      description: `${discovered.productCount} wholesale styles`,
      children: EMPTY_CHILDREN,
    }
  }, [categoryId, catalogProducts, storeCategories])

  const products = useMemo(
    () => catalogProducts.filter((product) => {
      if (!categoryId || product.category.key !== categoryId) return false
      if (!sub) return true
      const subKey = typeof product.subCategory === 'string'
        ? product.subCategory
        : product.subCategory?.key
      return subKey === sub
    }),
    [catalogProducts, categoryId, sub],
  )

  const meta = useMemo(
    () => buildFilterMeta(products, sub ? undefined : category?.children),
    [products, sub, category?.children],
  )

  const defaults = useMemo(() => createDefaultFilters(meta), [meta])
  const [filters, setFilters] = useState<ProductFiltersState>(() => createDefaultFilters(meta))

  useEffect(() => {
    setFilters(defaults)
  }, [categoryId, sub, defaults.priceMin, defaults.priceMax])

  const filteredProducts = useMemo(() => applyProductFilters(products, filters), [products, filters])
  const activeCount = countActiveFilters(filters, defaults)

  const resetFilters = () => setFilters(defaults)
  const handleSortChange = (sort: SortOption) => setFilters((prev) => ({ ...prev, sort }))

  if (loading && catalogProducts.length === 0) {
    return <div className={`${SHELL} py-24 text-center text-ink-muted`}>Loading catalogue…</div>
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24 text-center">
        <p className="font-display text-2xl text-ink">Catalogue unavailable</p>
        <p className="mt-3 text-sm text-ink-muted">{error}</p>
        <Button className="mt-6" onClick={retry}>Try again</Button>
      </div>
    )
  }

  if (!category) {
    const liveByKey = new Map(storeCategories.map((item) => [item.key, item]))
    const collectionCategories = [
      ...categories.map((cat) => ({
        id: cat.id,
        title: cat.title,
        href: cat.href,
        image: cat.image,
        productCount: liveByKey.get(cat.id)?.productCount,
      })),
      ...storeCategories
        .filter((item) => !categories.some((cat) => cat.id === item.key))
        .map((item, index) => ({
          id: item.key,
          title: item.name,
          href: `/${item.key}`,
          image: getCategoryImage(item.key, index),
          productCount: item.productCount,
        })),
    ]

    return (
      <div>
        <section className="bg-obsidian">
          <div className={`${SHELL} flex items-end justify-between gap-3 py-5 md:py-6`}>
            <div>
              <p className="label-caps text-brand">Catalogue</p>
              <h1 className="mt-1 font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                Collections
              </h1>
            </div>
            <p className="pb-0.5 text-xs text-white/45">
              {collectionCategories.length} categor{collectionCategories.length === 1 ? 'y' : 'ies'}
            </p>
          </div>
        </section>

        <section className={`${SHELL} py-5 md:py-6`}>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            {collectionCategories.map((cat, index) => (
              <Link
                key={cat.id}
                to={cat.href}
                className="group relative block overflow-hidden rounded-xl transition-transform duration-300 hover:-translate-y-0.5"
              >
                <img
                  src={cat.image}
                  alt={cat.title}
                  className="aspect-[16/8] w-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-[1.03] sm:p-2"
                  loading={index < 3 ? 'eager' : 'lazy'}
                />
                {cat.productCount !== undefined && (
                  <span className="absolute bottom-2 right-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-medium text-ink shadow-sm backdrop-blur-sm">
                    {cat.productCount} styles
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      </div>
    )
  }

  const subLabel = sub
    ? category.children.find((c) => c.href.endsWith(sub))?.label
    : undefined

  const breadcrumbItems = [
    { label: 'Home', href: '/' },
    { label: 'All categories', href: '/collections' },
    ...(subLabel
      ? [
          { label: category.title, href: category.href },
          { label: subLabel },
        ]
      : [{ label: category.title }]),
  ]

  return (
    <>
      <BreadcrumbBar items={breadcrumbItems} />
      <section className="border-b border-outline/60 bg-canvas-warm/50">
        <div className={`${SHELL} py-5 md:py-6`}>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:gap-8">
            <img
              src={category.image}
              alt=""
              className="h-[88px] w-[210px] shrink-0 object-contain md:h-[108px] md:w-[250px]"
            />
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink md:text-3xl">
                {subLabel ?? category.title}
              </h1>
              <p className="mt-1 text-sm text-ink-muted md:text-base">
                {products.length > 0
                  ? `${products.length} style${products.length === 1 ? '' : 's'} in stock · shop by look`
                  : 'New styles coming soon — explore other collections meanwhile'}
              </p>
            </div>
          </div>

          <div className="relative mt-6">
            <div
              ref={categoryScrollRef}
              className="hide-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto py-1 md:gap-4"
            >
              {categories.map((item) => {
                const selected = item.id === categoryId
                return (
                  <Link
                    key={item.id}
                    to={item.href}
                    className={`block h-[84px] w-[190px] shrink-0 snap-start transition-transform md:h-[96px] md:w-[220px] ${
                      selected ? 'scale-[1.03]' : 'opacity-80 hover:opacity-100 hover:-translate-y-0.5'
                    }`}
                  >
                    <img
                      src={item.image}
                      alt={item.title}
                      className={`h-full w-full object-contain ${
                        selected ? 'drop-shadow-md' : 'drop-shadow-sm'
                      }`}
                    />
                  </Link>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollCategories(-1)}
              aria-label="Scroll categories left"
              className="absolute left-0 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-outline bg-white text-ink shadow-md transition-colors hover:text-brand md:flex"
            >
              <ChevronIcon dir="left" />
            </button>
            <button
              type="button"
              onClick={() => scrollCategories(1)}
              aria-label="Scroll categories right"
              className="absolute right-0 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-outline bg-white text-ink shadow-md transition-colors hover:text-brand md:flex"
            >
              <ChevronIcon dir="right" />
            </button>
          </div>

          {(category.children.length > 0 || sub) && (
            <div className="mt-5 rounded-2xl bg-obsidian px-4 py-3.5 md:px-5">
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                Shop by type
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={category.href}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    !sub
                      ? 'bg-brand text-white shadow-sm'
                      : 'border border-white/15 bg-white/5 text-inverse-muted hover:border-white/35 hover:text-white'
                  }`}
                >
                  All
                </Link>
                {category.children.map((child) => {
                  const active = Boolean(sub && child.href.endsWith(sub))
                  return (
                    <Link
                      key={child.href}
                      to={child.href}
                      className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                        active
                          ? 'bg-brand text-white shadow-sm'
                          : 'border border-white/15 bg-white/5 text-inverse-muted hover:border-white/35 hover:text-white'
                      }`}
                    >
                      {child.label}
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className={`${SHELL} py-8 md:py-10`}>
        {products.length > 0 ? (
          <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[260px_minmax(0,1fr)] xl:gap-10">
            <aside className="hidden lg:block lg:self-start">
              <div className="sticky top-[calc(var(--header-height)+1rem)] flex max-h-[calc(100dvh-var(--header-height)-2rem)] flex-col overflow-hidden rounded-2xl border border-outline bg-white">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-outline px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide text-ink">Filters</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {activeCount > 0 ? `${activeCount} active` : 'Refine catalogue'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="shrink-0 cursor-pointer text-xs font-semibold text-brand hover:text-brand-dark"
                  >
                    Clear all
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-3">
                  <ProductFilters
                    meta={meta}
                    state={filters}
                    defaults={defaults}
                    onChange={setFilters}
                    onReset={resetFilters}
                    showHeader={false}
                  />
                </div>
              </div>
            </aside>

            <div>
              <CatalogToolbar
                total={products.length}
                filtered={filteredProducts.length}
                activeFilters={activeCount}
                search={filters.search}
                onSearchChange={(search) => setFilters((prev) => ({ ...prev, search }))}
                sort={filters.sort}
                onSortChange={handleSortChange}
                onOpenFilters={() => setMobileFiltersOpen(true)}
              />

              <ActiveFilterChips
                state={filters}
                defaults={defaults}
                meta={meta}
                onChange={setFilters}
                onReset={resetFilters}
              />

              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4 xl:gap-x-6 xl:gap-y-10">
                  {filteredProducts.map((product) => (
                    <ProductCard key={product.id} product={product} variant="catalog" />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-ink/15 bg-canvas-warm/40 px-8 py-16 text-center">
                  <p className="font-display text-2xl text-ink">No products match your filters</p>
                  <p className="mt-3 text-ink-muted">Try adjusting colour, price, or clearing filters.</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-6 cursor-pointer text-sm font-semibold text-brand hover:text-brand-dark"
                  >
                    Clear all filters
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-ink/15 bg-canvas-warm/40 px-8 py-20 text-center">
            <p className="font-display text-2xl text-ink">No products in this collection yet</p>
            <p className="mt-3 text-ink-muted">
              Published styles for this category will appear here once they go live.
            </p>
            <Link to="/contact" className="mt-6 inline-block text-sm font-semibold text-brand hover:text-brand-dark">
              Contact us →
            </Link>
          </div>
        )}
      </section>

      <AnimatePresence>
        {mobileFiltersOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close filters"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 cursor-pointer bg-ink/50 lg:hidden"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col bg-surface shadow-elevated lg:hidden"
            >
              <div className="flex items-center justify-between border-b border-ink/8 px-5 py-4">
                <h2 className="font-display text-xl font-semibold text-ink">Filters</h2>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-ink/10 text-ink-muted hover:text-brand"
                >
                  ×
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-4">
                <ProductFilters
                  idPrefix="mobile"
                  meta={meta}
                  state={filters}
                  defaults={defaults}
                  onChange={setFilters}
                  onReset={resetFilters}
                />
              </div>
              <div className="border-t border-ink/8 p-5">
                <Button className="w-full" onClick={() => setMobileFiltersOpen(false)}>
                  Show {filteredProducts.length} results
                </Button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
