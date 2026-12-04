import { useEffect, useRef, useState } from 'react'
import {
  adminBundleBulkUpdate,
  adminBundleExport,
  adminCatalogue,
  adminDatabases,
  adminMissingImages,
  adminToggleB2b,
  adminUnpublishMissingImages,
  adminUpdateAllBundlePieces,
  adminUpdateBundlePieces,
} from '@/lib/api'
import {
  downloadBundleCsv,
  downloadBundleXlsx,
  matchBundleImport,
  parseBundleImportFile,
} from '@/lib/bundle-import-export'
import { mediaSrc } from '@/lib/media'
import { formatPrice } from '@/lib/data'
import { useSiteContact } from '@/lib/site-contact'
import {
  AdminButton,
  AdminChip,
  AdminConfirmModal,
  AdminEmpty,
  AdminFilterBar,
  AdminInput,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
  AdminSelect,
} from './admin-ui'

type CatalogueRow = {
  id: string
  sku: string
  name: string
  category?: string
  imageUrl?: string | null
  hasImage: boolean
  isAddedInB2B: boolean
  price: number
  storePrice?: number | null
  sellingPrice?: number | null
  mrp?: number | null
  costPrice?: number | null
  gstPercent?: number | null
  bundlePieces: number
  stockPieces: number
  availableBundles: number
}

type PendingImport = {
  matched: { sku: string; pcsPerBundle: number; previous: number }[]
  unchanged: number
  unknown: number
}

function bundlesFromStock(stockPieces: number, bundlePieces: number) {
  if (bundlePieces <= 1) return Math.max(0, Math.round(stockPieces))
  return Math.max(0, Math.round(stockPieces / bundlePieces))
}

export function AdminCataloguePage() {
  const siteContact = useSiteContact()
  const applyGst = siteContact.applyGst ?? true
  const defaultGstRate = applyGst ? Number(siteContact.gstRate ?? 5) : 0

  const [databases, setDatabases] = useState<{ key: string; label: string }[]>([])
  const [databaseKey, setDatabaseKey] = useState('')
  const [search, setSearch] = useState('')
  const [published, setPublished] = useState('all')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [rows, setRows] = useState<CatalogueRow[]>([])
  const [bundleDrafts, setBundleDrafts] = useState<Record<string, string>>({})
  const [globalBundle, setGlobalBundle] = useState('1')
  const [pendingGlobalBundle, setPendingGlobalBundle] = useState<number | null>(null)
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [missingImageCount, setMissingImageCount] = useState(0)
  const [missingImageModalOpen, setMissingImageModalOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const importInputRef = useRef<HTMLInputElement>(null)
  const pendingImportRef = useRef<PendingImport | null>(null)
  pendingImportRef.current = pendingImport

  useEffect(() => {
    void adminDatabases().then((list) => {
      setDatabases(list)
      setDatabaseKey((current) => current || list[0]?.key || '')
    })
  }, [])

  useEffect(() => {
    if (!databaseKey) return
    let cancelled = false
    void adminMissingImages(databaseKey)
      .then((result) => {
        if (cancelled) return
        setMissingImageCount(result.count)
        setMissingImageModalOpen(result.count > 0)
      })
      .catch(() => {
        if (cancelled) return
        setMissingImageCount(0)
        setMissingImageModalOpen(false)
      })
    return () => {
      cancelled = true
    }
  }, [databaseKey])

  useEffect(() => {
    if (!databaseKey) return
    let cancelled = false
    void adminCatalogue({ databaseKey, search, published, page }).then((result) => {
      if (cancelled) return
      const mapped = result.data.map((row) => {
        const bundlePieces = Math.max(1, Math.round(Number(row.bundlePieces) || 1))
        const stockPieces = Math.max(0, Math.round(Number(row.stockPieces) || 0))
        return {
          ...row,
          hasImage: Boolean(row.hasImage),
          imageUrl: row.imageUrl ?? null,
          bundlePieces,
          stockPieces,
          availableBundles:
            row.availableBundles != null
              ? Math.max(0, Math.round(Number(row.availableBundles) || 0))
              : bundlesFromStock(stockPieces, bundlePieces),
        }
      })
      if (published === 'all') {
        mapped.sort((a, b) => {
          if (a.isAddedInB2B === b.isAddedInB2B) return 0
          return a.isAddedInB2B ? -1 : 1
        })
      }
      setRows(mapped)
      if (!pendingImportRef.current) setBundleDrafts({})
      setTotalPages(result.totalPages)
      setTotal(result.total)
    })
    return () => {
      cancelled = true
    }
  }, [databaseKey, search, published, page])

  useEffect(() => {
    if (!pendingImport) return
    const bySku = new Map(
      pendingImport.matched.map((item) => [item.sku.trim().toLowerCase(), item.pcsPerBundle] as const),
    )
    setBundleDrafts((current) => {
      const next = { ...current }
      for (const row of rows) {
        const hit = bySku.get(row.sku.trim().toLowerCase())
        if (hit != null) next[row.id] = String(hit)
      }
      return next
    })
  }, [pendingImport, rows])

  const saveBundle = async (row: CatalogueRow) => {
    if (pendingImport) return
    const raw = bundleDrafts[row.id] ?? String(row.bundlePieces)
    const next = Math.max(1, Math.min(10_000, Math.round(Number(raw) || 1)))
    if (next === row.bundlePieces) {
      setBundleDrafts((current) => {
        const copy = { ...current }
        delete copy[row.id]
        return copy
      })
      return
    }
    setBusy(`bundle-${row.id}`)
    setError('')
    setNotice('')
    try {
      const result = await adminUpdateBundlePieces(row.id, databaseKey, next)
      setRows((current) =>
        current.map((item) =>
          item.id === row.id
            ? {
                ...item,
                bundlePieces: result.bundlePieces,
                availableBundles: bundlesFromStock(item.stockPieces, result.bundlePieces),
              }
            : item,
        ),
      )
      setBundleDrafts((current) => {
        const copy = { ...current }
        delete copy[row.id]
        return copy
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save bundle size.')
    } finally {
      setBusy('')
    }
  }

  const requestGlobalBundle = () => {
    if (!databaseKey) return
    const next = Math.max(1, Math.min(10_000, Math.round(Number(globalBundle) || 1)))
    setPendingGlobalBundle(next)
  }

  const applyGlobalBundle = async () => {
    if (!databaseKey || pendingGlobalBundle == null) return
    const next = pendingGlobalBundle
    setBusy('bundle-all')
    setError('')
    setNotice('')
    try {
      const result = await adminUpdateAllBundlePieces(databaseKey, next)
      setGlobalBundle(String(result.bundlePieces))
      setRows((current) =>
        current.map((item) => ({
          ...item,
          bundlePieces: result.bundlePieces,
          availableBundles: bundlesFromStock(item.stockPieces, result.bundlePieces),
        })),
      )
      setBundleDrafts({})
      setPendingGlobalBundle(null)
      setNotice(
        `Updated pcs/bundle to ${result.bundlePieces} on ${result.modified} of ${result.matched} products.`,
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to apply bundle size to all products.')
    } finally {
      setBusy('')
    }
  }

  const exportBundles = async (format: 'csv' | 'xlsx') => {
    if (!databaseKey) return
    setBusy(`export-${format}`)
    setError('')
    setNotice('')
    try {
      const result = await adminBundleExport(databaseKey)
      const stamp = new Date().toISOString().slice(0, 10)
      const filename = `pcs-bundle-${databaseKey}-${stamp}.${format}`
      if (format === 'csv') downloadBundleCsv(filename, result.data)
      else downloadBundleXlsx(filename, result.data)
      setNotice(`Exported ${result.data.length} products as ${format.toUpperCase()}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to export pcs/bundle file.')
    } finally {
      setBusy('')
    }
  }

  const onImportFile = async (file: File | undefined) => {
    if (!databaseKey || !file) return
    setBusy('import')
    setError('')
    setNotice('')
    try {
      const [parsed, catalogue] = await Promise.all([
        parseBundleImportFile(file),
        adminBundleExport(databaseKey),
      ])
      if (!parsed.length) throw new Error('No valid sku / pcsPerBundle rows found in the file.')

      const result = matchBundleImport(parsed, catalogue.data)
      if (!result.matched.length) {
        setNotice(
          `Import checked ${parsed.length} rows · ${result.unchanged.length} already up to date · ${result.unknown.length} unknown SKUs. Nothing to save.`,
        )
        return
      }

      setPendingImport({
        matched: result.matched,
        unchanged: result.unchanged.length,
        unknown: result.unknown.length,
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to import pcs/bundle file.')
    } finally {
      setBusy('')
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  const cancelImport = () => {
    if (busy === 'import-save') return
    setPendingImport(null)
    setBundleDrafts({})
  }

  const confirmImport = async () => {
    if (!databaseKey || !pendingImport?.matched.length) return
    setBusy('import-save')
    setError('')
    setNotice('')
    try {
      const result = await adminBundleBulkUpdate(
        databaseKey,
        pendingImport.matched.map((item) => ({
          sku: item.sku,
          pcsPerBundle: item.pcsPerBundle,
        })),
      )
      const updatedBySku = new Map(
        result.updated.map((item) => [item.sku.trim().toLowerCase(), item.pcsPerBundle]),
      )
      setRows((current) =>
        current.map((item) => {
          const next = updatedBySku.get(item.sku.trim().toLowerCase())
          if (next == null) return item
          return {
            ...item,
            bundlePieces: next,
            availableBundles: bundlesFromStock(item.stockPieces, next),
          }
        }),
      )
      setBundleDrafts({})
      setPendingImport(null)
      const skippedNote = result.skipped.length ? ` · ${result.skipped.length} skipped` : ''
      setNotice(
        `Saved pcs/bundle for ${result.matched} products${skippedNote}.`,
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save imported pcs/bundle values.')
    } finally {
      setBusy('')
    }
  }

  const refreshMissingImages = async (openModal: boolean) => {
    if (!databaseKey) return
    try {
      const result = await adminMissingImages(databaseKey)
      setMissingImageCount(result.count)
      if (openModal) setMissingImageModalOpen(result.count > 0)
      else if (result.count === 0) setMissingImageModalOpen(false)
    } catch {
      setMissingImageCount(0)
      setMissingImageModalOpen(false)
    }
  }

  const unpublishMissingImages = async () => {
    if (!databaseKey || missingImageCount <= 0) return
    setBusy('missing-images')
    setError('')
    setNotice('')
    try {
      const result = await adminUnpublishMissingImages(databaseKey)
      const idSet = new Set(result.ids)
      setRows((current) =>
        current.map((item) =>
          idSet.has(item.id) ? { ...item, isAddedInB2B: false } : item,
        ),
      )
      setMissingImageCount(0)
      setMissingImageModalOpen(false)
      setNotice(
        result.matched > 0
          ? `Unpublished ${result.modified} of ${result.matched} products without images.`
          : 'No published products without images.',
      )
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to unpublish products without images.',
      )
    } finally {
      setBusy('')
    }
  }

  const pendingLabel =
    databases.find((item) => item.key === databaseKey)?.label || databaseKey || 'this database'
  const ioBusy =
    busy.startsWith('export-') ||
    busy === 'import' ||
    busy === 'import-save' ||
    busy === 'missing-images'

  return (
    <section>
      <AdminPageHeader
        eyebrow="Catalogue"
        title="Publish"
        description="Publish products to the storefront and set pieces per bundle for wholesale ordering."
      />

      {missingImageCount > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-amber-950">
            <span className="font-semibold">{missingImageCount}</span> published{' '}
            {missingImageCount === 1 ? 'product has' : 'products have'} no image and should be hidden
            on the storefront.
          </p>
          <button
            type="button"
            onClick={() => setMissingImageModalOpen(true)}
            disabled={busy === 'missing-images'}
            className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
            aria-label="Fix products without images"
            title="Fix products without images"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M11.983 1.904a.75.75 0 0 0-1.292-.636l-7.25 8.5A.75.75 0 0 0 4 11h4.25v6.25a.75.75 0 0 0 1.292.636l7.25-8.5A.75.75 0 0 0 16 8.25h-4.25V1.904Z" />
            </svg>
            Fix
          </button>
        </div>
      )}

      <AdminFilterBar>
        {databases.map((item) => (
          <AdminChip
            key={item.key}
            active={databaseKey === item.key}
            onClick={() => {
              setDatabaseKey(item.key)
              setPage(1)
              setPendingImport(null)
              setBundleDrafts({})
            }}
          >
            {item.label}
          </AdminChip>
        ))}
      </AdminFilterBar>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-ink/[0.06] bg-surface px-4 py-4">
        <div className="min-w-[12rem] flex-1">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
            Default pcs / bundle
          </label>
          <p className="mb-2 text-xs text-ink-muted">
            Apply one value to every product in this database. Individual rows can still be edited after.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <AdminInput
              type="number"
              min={1}
              max={10000}
              value={globalBundle}
              onChange={(event) => setGlobalBundle(event.target.value)}
              className="w-28 text-right"
              aria-label="Default pieces per bundle for all products"
            />
            <AdminButton
              disabled={!databaseKey || busy === 'bundle-all' || ioBusy}
              onClick={requestGlobalBundle}
            >
              {busy === 'bundle-all' ? 'Applying…' : 'Apply to all'}
            </AdminButton>
          </div>
        </div>

        <div className="min-w-[14rem]">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
            Import / export
          </label>
          <p className="mb-2 text-xs text-ink-muted">
            Export all SKUs, edit pcs/bundle, then import. Save only after confirmation.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => void exportBundles('csv')}
            >
              {busy === 'export-csv' ? 'Exporting…' : 'Export CSV'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => void exportBundles('xlsx')}
            >
              {busy === 'export-xlsx' ? 'Exporting…' : 'Export Excel'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => importInputRef.current?.click()}
            >
              {busy === 'import' ? 'Importing…' : 'Import'}
            </AdminButton>
            <input
              ref={importInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="hidden"
              onChange={(event) => void onImportFile(event.target.files?.[0])}
            />
          </div>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-3">
        <AdminInput
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          placeholder="Search name or SKU"
          className="min-w-[14rem] flex-1"
        />
        <AdminSelect
          value={published}
          onChange={(event) => {
            setPublished(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">All products</option>
          <option value="published">Published</option>
          <option value="unpublished">Unpublished</option>
        </AdminSelect>
      </div>

      {error && <p className="mb-4 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mb-4 text-sm text-emerald-700">{notice}</p>}

      <div className="mb-3 flex items-center justify-between">
        {applyGst && defaultGstRate > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs text-emerald-900">
            <svg className="h-3.5 w-3.5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>Showing prices with <strong>{defaultGstRate}% GST included</strong> (base wholesale price displayed alongside)</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-stone-700">
            <svg className="h-3.5 w-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>GST calculation is currently <strong>disabled</strong> in Settings (prices shown without GST)</span>
          </span>
        )}
      </div>

      <AdminPanel>
        <div className="hidden border-b border-ink/[0.05] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint xl:grid xl:grid-cols-[3.2rem_minmax(0,1.2fr)_0.5fr_0.6fr_1fr_0.5fr_0.75fr_0.5fr_0.65fr] xl:gap-3">
          <span>Img</span>
          <span>Product</span>
          <span>SKU</span>
          <span>Category</span>
          <span className="text-right">Price details</span>
          <span className="text-right">In stock</span>
          <span>Pcs / bundle</span>
          <span className="text-right">Bundles</span>
          <span className="text-right">Storefront</span>
        </div>

        {rows.length === 0 ? (
          <AdminEmpty>No products match this filter.</AdminEmpty>
        ) : (
          <AdminScrollBody>
            <ul className="divide-y divide-ink/[0.05]">
              {rows.map((row) => {
                const draft = bundleDrafts[row.id]
                const dirty = draft != null && Number(draft) !== row.bundlePieces
                const thumb = mediaSrc(row.imageUrl)
                const publishBlocked = !row.hasImage && !row.isAddedInB2B
                const effectiveGstPercent = applyGst ? (row.gstPercent ?? defaultGstRate) : 0
                const gstRate = effectiveGstPercent / 100
                const priceWithGst = Math.round((row.price * (1 + gstRate) + Number.EPSILON) * 100) / 100
                const bundlePrice = row.price * row.bundlePieces
                const bundlePriceWithGst = Math.round((bundlePrice * (1 + gstRate) + Number.EPSILON) * 100) / 100
                return (
                  <li
                    key={row.id}
                    className="grid items-center gap-3 px-5 py-4 xl:grid-cols-[3.2rem_minmax(0,1.2fr)_0.5fr_0.6fr_1fr_0.5fr_0.75fr_0.5fr_0.65fr] xl:gap-3"
                  >
                    <div className="h-12 w-12 overflow-hidden rounded-lg bg-ink/[0.04] ring-1 ring-ink/[0.06]">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] font-medium uppercase tracking-wide text-ink-faint">
                          No img
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="font-medium leading-snug text-ink">{row.name}</p>
                      <p className="mt-1 text-xs text-ink-faint xl:hidden">
                        {row.sku}
                        {row.category ? ` · ${row.category}` : ''}
                        {` · ${row.stockPieces} pcs · ${row.availableBundles} bundles`}
                        <span className="font-semibold text-ink">
                          {' · '}
                          {applyGst && effectiveGstPercent > 0
                            ? `${formatPrice(priceWithGst)}/pc (incl. ${effectiveGstPercent}% GST)`
                            : `${formatPrice(row.price)}/pc`}
                        </span>
                        {applyGst && effectiveGstPercent > 0 && (
                          <span className="text-ink-faint"> [Base: {formatPrice(row.price)}]</span>
                        )}
                        {row.bundlePieces > 1 ? ` · ${formatPrice(applyGst ? bundlePriceWithGst : bundlePrice)}/bnd` : ''}
                        {row.mrp ? ` · MRP ${formatPrice(row.mrp)}` : ''}
                      </p>
                    </div>

                    <p className="hidden text-sm text-ink-muted xl:block">{row.sku}</p>
                    <p className="hidden text-sm text-ink-muted xl:block">{row.category || '—'}</p>

                    {/* Price details */}
                    <div className="hidden text-right xl:block">
                      <div className="font-semibold text-ink font-mono text-xs">
                        {applyGst && effectiveGstPercent > 0 ? (
                          <>
                            {formatPrice(priceWithGst)}
                            <span className="text-[10px] font-normal text-ink-muted"> / pc <span className="text-emerald-700 font-medium">(incl. {effectiveGstPercent}% GST)</span></span>
                          </>
                        ) : (
                          <>
                            {formatPrice(row.price)}
                            <span className="text-[10px] font-normal text-ink-muted"> / pc</span>
                          </>
                        )}
                      </div>
                      {applyGst && effectiveGstPercent > 0 && (
                        <div className="text-[10px] font-mono text-ink-faint">
                          Base: {formatPrice(row.price)} / pc
                        </div>
                      )}
                      {row.bundlePieces > 1 && (
                        <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                          <span className="text-emerald-800 font-medium">
                            {formatPrice(applyGst ? bundlePriceWithGst : bundlePrice)}
                          </span>
                          <span className="text-[10px] font-normal text-ink-faint"> / bnd ({row.bundlePieces} pcs{applyGst && effectiveGstPercent > 0 ? ' incl. GST' : ''})</span>
                        </div>
                      )}
                      {row.mrp != null && row.mrp > row.price && (
                        <div className="text-right text-[10px] text-ink-faint">
                          <span className="line-through">MRP {formatPrice(row.mrp)}</span>
                        </div>
                      )}
                    </div>

                    <p className="hidden text-right text-sm tabular-nums text-ink-muted xl:block">
                      {row.stockPieces}
                    </p>

                    <div className="flex items-center gap-2">
                      <AdminInput
                        type="number"
                        min={1}
                        max={10000}
                        value={draft ?? String(row.bundlePieces)}
                        onChange={(event) =>
                          setBundleDrafts((current) => ({ ...current, [row.id]: event.target.value }))
                        }
                        onBlur={() => void saveBundle(row)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.currentTarget.blur()
                          }
                        }}
                        className="w-24 text-right"
                        aria-label={`Pieces per bundle for ${row.name}`}
                        disabled={Boolean(pendingImport) || ioBusy}
                      />
                      {dirty && !pendingImport && (
                        <button
                          type="button"
                          disabled={busy === `bundle-${row.id}`}
                          onClick={() => void saveBundle(row)}
                          className="text-xs font-medium text-brand hover:text-brand-dark disabled:opacity-50"
                        >
                          {busy === `bundle-${row.id}` ? '…' : 'Save'}
                        </button>
                      )}
                    </div>

                    <p className="hidden text-right text-sm tabular-nums text-ink-muted xl:block">
                      {row.availableBundles}
                    </p>

                    <div className="flex justify-start xl:justify-end">
                      <span
                        className="inline-flex"
                        title={publishBlocked ? 'Image needed for publish' : undefined}
                      >
                        <button
                          type="button"
                          disabled={busy === row.id || publishBlocked || ioBusy}
                          onClick={async () => {
                            if (publishBlocked) return
                            setBusy(row.id)
                            setError('')
                            setNotice('')
                            try {
                              await adminToggleB2b(row.id, databaseKey, !row.isAddedInB2B)
                              setRows((current) => {
                                const nextState = !row.isAddedInB2B
                                const updated = current.map((item) =>
                                  item.id === row.id
                                    ? { ...item, isAddedInB2B: nextState }
                                    : item,
                                )
                                if (published === 'all') {
                                  updated.sort((a, b) => {
                                    if (a.isAddedInB2B === b.isAddedInB2B) return 0
                                    return a.isAddedInB2B ? -1 : 1
                                  })
                                }
                                return updated
                              })
                              void refreshMissingImages(false)
                            } catch (reason) {
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : 'Unable to update publish state.',
                              )
                            } finally {
                              setBusy('')
                            }
                          }}
                          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            row.isAddedInB2B
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-ink/[0.06] text-ink-muted hover:bg-ink/[0.1]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${row.isAddedInB2B ? 'bg-white' : 'bg-ink/30'}`}
                          />
                          {row.isAddedInB2B ? 'Published' : 'Hidden'}
                        </button>
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </AdminScrollBody>
        )}
      </AdminPanel>

      <div className="mt-5 flex items-center justify-between gap-3">
        <AdminButton disabled={page <= 1 || ioBusy} onClick={() => setPage((value) => value - 1)}>
          Previous
        </AdminButton>
        <p className="text-xs tracking-wide text-ink-faint">
          Page {page} of {totalPages} · {total} total · 20 / page
        </p>
        <AdminButton
          disabled={page >= totalPages || ioBusy}
          onClick={() => setPage((value) => value + 1)}
        >
          Next
        </AdminButton>
      </div>

      <AdminConfirmModal
        open={pendingGlobalBundle != null}
        title="Apply pcs / bundle to all?"
        description={
          pendingGlobalBundle != null ? (
            <p>
              Set pieces per bundle to <span className="font-semibold text-ink">{pendingGlobalBundle}</span>{' '}
              for every product in <span className="font-semibold text-ink">{pendingLabel}</span>. You can
              still change individual products after.
            </p>
          ) : null
        }
        confirmLabel="Apply to all"
        confirmVariant="primary"
        busy={busy === 'bundle-all'}
        onCancel={() => {
          if (busy !== 'bundle-all') setPendingGlobalBundle(null)
        }}
        onConfirm={() => void applyGlobalBundle()}
      />

      <AdminConfirmModal
        open={pendingImport != null}
        title="Save imported pcs / bundle?"
        description={
          pendingImport ? (
            <div className="space-y-2">
              <p>
                Save pcs/bundle for{' '}
                <span className="font-semibold text-ink">{pendingImport.matched.length}</span> products
                in <span className="font-semibold text-ink">{pendingLabel}</span>. Matching rows on this
                page are already filled as drafts.
              </p>
              <p className="text-xs text-ink-faint">
                {pendingImport.unchanged} already up to date
                {pendingImport.unknown ? ` · ${pendingImport.unknown} unknown SKUs skipped` : ''}
              </p>
            </div>
          ) : null
        }
        confirmLabel="Save imported"
        confirmVariant="primary"
        busy={busy === 'import-save'}
        onCancel={cancelImport}
        onConfirm={() => void confirmImport()}
      />

      <AdminConfirmModal
        open={missingImageModalOpen && missingImageCount > 0}
        title="Hide products without images?"
        description={
          <div className="space-y-2">
            <p>
              There {missingImageCount === 1 ? 'is' : 'are'}{' '}
              <span className="font-semibold text-ink">{missingImageCount}</span> published{' '}
              {missingImageCount === 1 ? 'product' : 'products'} with no image in{' '}
              <span className="font-semibold text-ink">{pendingLabel}</span>.
            </p>
            <p>
              Unpublish them now so they stay hidden on the storefront? You can cancel and fix this
              later with the Fix button.
            </p>
          </div>
        }
        confirmLabel="Unpublish all"
        cancelLabel="Cancel"
        confirmVariant="danger"
        busy={busy === 'missing-images'}
        onCancel={() => {
          if (busy !== 'missing-images') setMissingImageModalOpen(false)
        }}
        onConfirm={() => void unpublishMissingImages()}
      />
    </section>
  )
}
