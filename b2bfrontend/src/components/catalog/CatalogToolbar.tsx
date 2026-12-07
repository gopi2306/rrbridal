import type { ProductFiltersState, SortOption } from '@/lib/filters'
import { SORT_LABELS } from '@/lib/filters'

interface CatalogToolbarProps {
  total: number
  filtered: number
  activeFilters: number
  search: string
  onSearchChange: (value: string) => void
  sort: SortOption
  onSortChange: (sort: SortOption) => void
  onOpenFilters: () => void
}

export function CatalogToolbar({
  total,
  filtered,
  activeFilters,
  search,
  onSearchChange,
  sort,
  onSortChange,
  onOpenFilters,
}: CatalogToolbarProps) {
  return (
    <div className="mb-6 space-y-3">
      <p className="text-sm text-ink-muted">
        Showing <span className="font-semibold text-ink">{filtered}</span> of{' '}
        <span className="font-semibold text-ink">{total}</span> products
      </p>

      <div className="flex items-center gap-2 sm:gap-3">
        <label htmlFor="catalog-search" className="sr-only">
          Search by name
        </label>
        <div className="relative min-w-0 flex-1">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="catalog-search"
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search by name"
            className="h-11 w-full rounded-xl border border-ink/10 bg-white py-2.5 pl-10 pr-4 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </div>

        <button
          type="button"
          onClick={onOpenFilters}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-ink/10 bg-white px-3.5 text-sm font-medium text-ink transition-colors hover:border-brand hover:text-brand lg:hidden"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          <span className="hidden sm:inline">Filters</span>
          {activeFilters > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">
              {activeFilters}
            </span>
          )}
        </button>

        <label htmlFor="catalog-sort" className="sr-only">
          Sort products
        </label>
        <div className="relative shrink-0">
          <select
            id="catalog-sort"
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
            className="h-11 cursor-pointer appearance-none rounded-xl border border-ink/10 bg-white py-2.5 pl-3.5 pr-9 text-sm font-medium text-ink transition-colors hover:border-brand focus:border-brand focus:outline-none"
          >
            {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
          <svg
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </div>
    </div>
  )
}

interface ActiveFilterChipsProps {
  state: ProductFiltersState
  defaults: ProductFiltersState
  meta: import('@/lib/filters').FilterMeta
  onChange: (next: ProductFiltersState) => void
  onReset: () => void
}

export function ActiveFilterChips({ state, defaults, meta, onChange, onReset }: ActiveFilterChipsProps) {
  const chips: { key: string; label: string; onRemove: () => void }[] = []

  if (state.priceMin > defaults.priceMin || state.priceMax < defaults.priceMax) {
    chips.push({
      key: 'price',
      label: `₹${state.priceMin} – ₹${state.priceMax}`,
      onRemove: () => onChange({ ...state, priceMin: defaults.priceMin, priceMax: defaults.priceMax }),
    })
  }

  if (state.search.trim()) {
    chips.unshift({
      key: 'search',
      label: `“${state.search.trim()}”`,
      onRemove: () => onChange({ ...state, search: '' }),
    })
  }

  // MOQ chips disabled — restore with MOQ filter if needed.
  // state.moq.forEach((moq) => {
  //   chips.push({
  //     key: `moq-${moq}`,
  //     label: `MOQ ${moq}`,
  //     onRemove: () => onChange({ ...state, moq: state.moq.filter((m) => m !== moq) }),
  //   })
  // })

  state.subcategories.forEach((sub) => {
    const label = meta.subcategoryOptions.find((o) => o.value === sub)?.label ?? sub
    chips.push({
      key: `sub-${sub}`,
      label,
      onRemove: () =>
        onChange({ ...state, subcategories: state.subcategories.filter((s) => s !== sub) }),
    })
  })

  state.fabrics.forEach((fabric) => {
    chips.push({
      key: `fabric-${fabric}`,
      label: fabric,
      onRemove: () => onChange({ ...state, fabrics: state.fabrics.filter((f) => f !== fabric) }),
    })
  })

  state.colours.forEach((colour) => {
    const label = meta.colourOptions.find((o) => o.value === colour)?.label ?? colour
    chips.push({
      key: `colour-${colour}`,
      label,
      onRemove: () => onChange({ ...state, colours: state.colours.filter((c) => c !== colour) }),
    })
  })

  if (state.inStockOnly) {
    chips.push({
      key: 'in-stock',
      label: 'In stock',
      onRemove: () => onChange({ ...state, inStockOnly: false }),
    })
  }

  state.highlights.forEach((highlight) => {
    const labels = { summer: 'Summer picks', month: 'Product of the month', new: 'New arrivals' }
    chips.push({
      key: `highlight-${highlight}`,
      label: labels[highlight],
      onRemove: () =>
        onChange({ ...state, highlights: state.highlights.filter((h) => h !== highlight) }),
    })
  })

  if (!chips.length) return null

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.onRemove}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft/60 px-3 py-1.5 text-xs font-medium text-brand-dark transition-colors hover:bg-brand-soft"
        >
          {chip.label}
          <span aria-hidden>×</span>
        </button>
      ))}
      <button
        type="button"
        onClick={onReset}
        className="cursor-pointer text-xs font-semibold text-ink-muted hover:text-brand"
      >
        Clear all
      </button>
    </div>
  )
}
