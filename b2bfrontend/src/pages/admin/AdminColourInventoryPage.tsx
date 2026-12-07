import { useCallback, useEffect, useRef, useState } from 'react'
import {
  adminColourInventory,
  adminColourInventoryAdjust,
  adminColourInventoryCreateColour,
  adminColourInventoryExport,
  adminColourInventoryImport,
  adminColourInventoryMovements,
  adminColourInventoryRemoveColour,
  adminColourInventorySet,
  adminDatabases,
  type ColourInventoryColour,
  type ColourInventoryMovement,
  type ColourInventoryProduct,
} from '@/lib/api'
import {
  downloadColourInventoryCsv,
  downloadColourInventoryXlsx,
  matchColourInventoryImport,
  parseColourInventoryFile,
  type ColourInventoryMatch,
  type ParsedColourInventoryRow,
} from '@/lib/colour-inventory-import-export'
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

type PendingImport = {
  match: ColourInventoryMatch
  rows: ParsedColourInventoryRow[]
  parsed: number
}

type AdjustTarget = { product: ColourInventoryProduct; colour: ColourInventoryColour }
type RemoveTarget = { product: ColourInventoryProduct; colour: ColourInventoryColour }
type HistoryTarget = { product: ColourInventoryProduct; colour?: ColourInventoryColour }

const MAX_PIECES = 10_000_000

const NEW_COLOUR = '__new_colour__'

type ColourOption = { colourId: string; code: string; name: string; hexCode: string }

function coloursOf(product: ColourInventoryProduct, extras: Record<string, ColourInventoryColour[]>) {
  const known = new Set(product.colours.map((colour) => colour.colourId))
  return [...product.colours, ...(extras[product.id] ?? []).filter((colour) => !known.has(colour.colourId))]
}

function bundlesFrom(pieces: number, bundlePieces: number) {
  if (bundlePieces <= 1) return Math.max(0, Math.round(pieces))
  return Math.max(0, Math.floor(pieces / bundlePieces))
}

function draftKey(productId: string, colourId: string) {
  return `${productId}:${colourId}`
}

function formatWhen(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

const DEFAULT_NEW_COLOUR_HEX = '#c8a2c8'

/** Resolve a CSS colour name or #hex into #rrggbb for the colour picker. */
function resolveColourToHex(input: string): string | null {
  const value = input.trim()
  if (!value) return null

  const shortHex = value.match(/^#([0-9a-f]{3})$/i)
  if (shortHex) {
    const [r, g, b] = shortHex[1]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase()

  if (typeof document === 'undefined') return null

  const probe = document.createElement('span')
  probe.style.color = 'rgb(1, 2, 3)'
  probe.style.color = value
  // Browser leaves the sentinel when the name is not a valid CSS colour.
  if (probe.style.color === 'rgb(1, 2, 3)') return null

  document.body.appendChild(probe)
  const computed = getComputedStyle(probe).color
  document.body.removeChild(probe)

  const match = computed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i)
  if (!match) return null
  const toHex = (part: string) => Number(part).toString(16).padStart(2, '0')
  return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`
}

export function AdminColourInventoryPage() {
  const [databases, setDatabases] = useState<{ key: string; label: string }[]>([])
  const [databaseKey, setDatabaseKey] = useState('')
  const [search, setSearch] = useState('')
  const [colourId, setColourId] = useState('')
  const [colourOptions, setColourOptions] = useState<ColourOption[]>([])
  const [mapping, setMapping] = useState<'all' | 'mapped' | 'unmapped'>('all')
  const [stockFilter, setStockFilter] = useState<'in_stock' | 'all'>('in_stock')
  // Colours picked for a product that have no stock saved yet (they become real on first save).
  const [extraColours, setExtraColours] = useState<Record<string, ColourInventoryColour[]>>({})
  const [newColourFor, setNewColourFor] = useState<ColourInventoryProduct | null>(null)
  const [newColourName, setNewColourName] = useState('')
  const [newColourHex, setNewColourHex] = useState(DEFAULT_NEW_COLOUR_HEX)
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [products, setProducts] = useState<ColourInventoryProduct[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [replaceMissing, setReplaceMissing] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null)
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustNote, setAdjustNote] = useState('')
  const [history, setHistory] = useState<HistoryTarget | null>(null)
  const [movements, setMovements] = useState<ColourInventoryMovement[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void adminDatabases().then((list) => {
      setDatabases(list)
      setDatabaseKey((current) => current || list[0]?.key || '')
    })
  }, [])

  const load = useCallback(async () => {
    if (!databaseKey) return
    const result = await adminColourInventory({
      databaseKey,
      search,
      colourId,
      mapping,
      stock: stockFilter,
      page,
    })
    setProducts(result.data)
    setTotalPages(result.totalPages)
    setTotal(result.total)
    setDrafts({})
    setExtraColours({})
    setColourOptions(result.colourOptions)
  }, [databaseKey, search, colourId, mapping, stockFilter, page])

  useEffect(() => {
    let cancelled = false
    void load().catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Unable to load colour inventory.')
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const replaceProduct = (next: ColourInventoryProduct) => {
    setProducts((current) => current.map((item) => (item.id === next.id ? next : item)))
    setDrafts((current) => {
      const copy = { ...current }
      for (const colour of next.colours) delete copy[draftKey(next.id, colour.colourId)]
      return copy
    })
    setExtraColours((current) => {
      const saved = new Set(next.colours.map((colour) => colour.colourId))
      return { ...current, [next.id]: (current[next.id] ?? []).filter((colour) => !saved.has(colour.colourId)) }
    })
  }

  const saveQuantity = async (product: ColourInventoryProduct, colour: ColourInventoryColour) => {
    const key = draftKey(product.id, colour.colourId)
    const raw = drafts[key]
    if (raw == null) return
    const next = Math.round(Number(raw))
    if (!Number.isFinite(next) || next < 0 || next > MAX_PIECES) {
      setError('Quantity must be a whole number of 0 or more.')
      return
    }
    if (next === colour.qtyPieces && colour.hasRow) {
      setDrafts((current) => {
        const copy = { ...current }
        delete copy[key]
        return copy
      })
      return
    }
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const result = await adminColourInventorySet(product.id, databaseKey, [
        { colourId: colour.colourId, qtyPieces: next },
      ])
      replaceProduct(result.product)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save quantity.')
    } finally {
      setBusy('')
    }
  }

  const mapColour = (product: ColourInventoryProduct, colour: ColourOption) => {
    setExtraColours((current) => {
      if (coloursOf(product, current).some((item) => item.colourId === colour.colourId)) return current
      return {
        ...current,
        [product.id]: [
          ...(current[product.id] ?? []),
          { ...colour, qtyPieces: 0, availableBundles: 0, hasRow: false },
        ],
      }
    })
  }

  const resetNewColourForm = () => {
    setNewColourName('')
    setNewColourHex(DEFAULT_NEW_COLOUR_HEX)
  }

  const confirmNewColour = async () => {
    if (!newColourFor) return
    const name = newColourName.trim()
    if (!name) {
      setError('Enter a colour name.')
      return
    }
    const hex = newColourHex.trim()
    if (hex && !/^#[0-9a-fA-F]{6}$/.test(hex)) {
      setError('Hex code must look like #aabbcc.')
      return
    }
    setBusy('new-colour')
    setError('')
    setNotice('')
    try {
      const result = await adminColourInventoryCreateColour(databaseKey, name, hex || undefined)
      setColourOptions((current) =>
        current.some((item) => item.colourId === result.colour.colourId)
          ? current
          : [...current, result.colour].sort((a, b) => a.name.localeCompare(b.name)),
      )
      mapColour(newColourFor, result.colour)
      setNotice(
        result.created
          ? `Created colour ${result.colour.name}. Enter its pieces for ${newColourFor.sku}.`
          : `${result.colour.name} already exists; mapped it to ${newColourFor.sku}.`,
      )
      setNewColourFor(null)
      resetNewColourForm()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create the colour.')
    } finally {
      setBusy('')
    }
  }

  const unmapColourLocal = (productId: string, colourId: string) => {
    setExtraColours((current) => ({
      ...current,
      [productId]: (current[productId] ?? []).filter((colour) => colour.colourId !== colourId),
    }))
    setDrafts((current) => {
      const copy = { ...current }
      delete copy[draftKey(productId, colourId)]
      return copy
    })
  }

  const confirmRemoveColour = async () => {
    if (!removeTarget) return
    const { product, colour } = removeTarget
    if (!colour.hasRow) {
      unmapColourLocal(product.id, colour.colourId)
      setRemoveTarget(null)
      setNotice(`Removed ${colour.name} from ${product.sku}.`)
      return
    }
    setBusy('remove-colour')
    setError('')
    setNotice('')
    try {
      const updated = await adminColourInventoryRemoveColour({
        databaseKey,
        productId: product.id,
        colourId: colour.colourId,
      })
      replaceProduct(updated)
      unmapColourLocal(product.id, colour.colourId)
      setNotice(`Removed ${colour.name} from ${product.sku}.`)
      setRemoveTarget(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to remove the colour.')
    } finally {
      setBusy('')
    }
  }

  const openAdjust = (product: ColourInventoryProduct, colour: ColourInventoryColour) => {
    setAdjustTarget({ product, colour })
    setAdjustDelta('')
    setAdjustNote('')
  }

  const confirmAdjust = async () => {
    if (!adjustTarget) return
    const delta = Math.round(Number(adjustDelta))
    if (!Number.isFinite(delta) || delta === 0) {
      setError('Enter a number of pieces to add (positive) or remove (negative).')
      return
    }
    setBusy('adjust')
    setError('')
    setNotice('')
    try {
      const updated = await adminColourInventoryAdjust({
        databaseKey,
        productId: adjustTarget.product.id,
        colourId: adjustTarget.colour.colourId,
        delta,
        note: adjustNote.trim() || undefined,
      })
      replaceProduct(updated)
      setAdjustTarget(null)
      setNotice(`${delta > 0 ? 'Added' : 'Removed'} ${Math.abs(delta)} pcs of ${adjustTarget.colour.name}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to adjust stock.')
    } finally {
      setBusy('')
    }
  }

  const openHistory = async (product: ColourInventoryProduct, colour?: ColourInventoryColour) => {
    setHistory({ product, colour })
    setMovements([])
    setHistoryLoading(true)
    try {
      const result = await adminColourInventoryMovements({
        databaseKey,
        sku: product.sku,
        colourId: colour?.colourId,
      })
      setMovements(result.data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load history.')
    } finally {
      setHistoryLoading(false)
    }
  }

  const exportFile = async (format: 'csv' | 'xlsx') => {
    if (!databaseKey) return
    setBusy(`export-${format}`)
    setError('')
    setNotice('')
    try {
      const result = await adminColourInventoryExport(databaseKey)
      const stamp = new Date().toISOString().slice(0, 10)
      const filename = `colour-inventory-${databaseKey}-${stamp}.${format}`
      if (format === 'csv') downloadColourInventoryCsv(filename, result.data)
      else downloadColourInventoryXlsx(filename, result.data)
      setNotice(`Exported ${result.data.length} SKU and colour rows as ${format.toUpperCase()}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to export colour inventory.')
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
      const [rows, current] = await Promise.all([
        parseColourInventoryFile(file),
        adminColourInventoryExport(databaseKey),
      ])
      if (!rows.length) throw new Error('No valid sku / colour / quantity rows found in the file.')
      const match = matchColourInventoryImport(rows, current.data)
      if (!match.changed.length && !match.unknownColour.length) {
        setNotice(
          `Checked ${rows.length} rows: ${match.unchanged} already up to date, ${match.unknownSku.length} unknown SKUs. Nothing to save.`,
        )
        return
      }
      setReplaceMissing(false)
      setPendingImport({ match, rows, parsed: rows.length })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to read the import file.')
    } finally {
      setBusy('')
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  const confirmImport = async () => {
    if (!pendingImport) return
    setBusy('import-save')
    setError('')
    setNotice('')
    try {
      // Colours the preview could not match by name are still sent; the server also matches by colour code.
      const sendKeys = new Set(
        [
          ...pendingImport.match.changed.map((item) => `${item.sku}\u0000${item.colour}`),
          ...pendingImport.match.unknownColour.map((item) => `${item.sku}\u0000${item.colour}`),
        ].map((key) => key.toLowerCase()),
      )
      const items = pendingImport.rows
        .filter((row) => sendKeys.has(`${row.sku}\u0000${row.colour}`.toLowerCase()) || replaceMissing)
        .map((row) => ({
          sku: row.sku,
          colour: row.colour,
          quantity: row.quantity,
          pcsPerBundle: row.pcsPerBundle,
        }))
      const result = await adminColourInventoryImport(databaseKey, items, replaceMissing)
      setPendingImport(null)
      const skipped = result.skipped.length ? ` · ${result.skipped.length} skipped` : ''
      const created = result.createdColours.length
        ? ` · created ${result.createdColours.length} new colour${result.createdColours.length === 1 ? '' : 's'} (${result.createdColours.join(', ')})`
        : ''
      setNotice(`Saved ${result.updated.length} colour quantities${created}${skipped}.`)
      if (result.skipped.length) {
        setError(
          result.skipped
            .slice(0, 5)
            .map((item) => `${item.sku} / ${item.colour}: ${item.reason}`)
            .join(' · ') + (result.skipped.length > 5 ? ' …' : ''),
        )
      }
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the import.')
    } finally {
      setBusy('')
    }
  }

  const ioBusy = busy.startsWith('export-') || busy === 'import' || busy === 'import-save'
  const dbLabel = databases.find((item) => item.key === databaseKey)?.label || databaseKey || 'this database'

  return (
    <section>
      <AdminPageHeader
        eyebrow="Inventory"
        title="Colour inventory"
        description="Your real inventory, split by colour. Each SKU shows its actual stock; map that stock to colours here. Customers order a colour and that colour's stock goes down."
      />

      <AdminFilterBar>
        {databases.map((item) => (
          <AdminChip
            key={item.key}
            active={databaseKey === item.key}
            onClick={() => {
              setDatabaseKey(item.key)
              setPage(1)
              setColourId('')
              setColourOptions([])
              setPendingImport(null)
            }}
          >
            {item.label}
          </AdminChip>
        ))}
      </AdminFilterBar>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-ink/[0.06] bg-surface px-4 py-4">
        <div className="min-w-[16rem] flex-1">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
            Import / export
          </label>
          <p className="mb-2 text-xs text-ink-muted">
            One row per SKU and colour: <span className="font-mono">sku, name, pcsPerBundle, colour, quantity</span>.
            Quantity is in pieces. Export gives you a fill-in template.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => void exportFile('csv')}
            >
              {busy === 'export-csv' ? 'Exporting…' : 'Export CSV'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => void exportFile('xlsx')}
            >
              {busy === 'export-xlsx' ? 'Exporting…' : 'Export Excel'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              disabled={!databaseKey || ioBusy}
              onClick={() => importInputRef.current?.click()}
            >
              {busy === 'import' ? 'Reading…' : 'Import'}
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
          value={colourId}
          onChange={(event) => {
            setColourId(event.target.value)
            setPage(1)
          }}
          aria-label="Filter by colour"
        >
          <option value="">All colours</option>
          {colourOptions.map((colour) => (
            <option key={colour.colourId} value={colour.colourId}>
              {colour.name}
            </option>
          ))}
        </AdminSelect>
        <AdminSelect
          value={mapping}
          onChange={(event) => {
            setMapping(event.target.value as typeof mapping)
            setPage(1)
          }}
          aria-label="Filter by colour mapping"
        >
          <option value="all">All SKUs</option>
          <option value="mapped">Mapped to colours</option>
          <option value="unmapped">Not mapped yet</option>
        </AdminSelect>
        <AdminSelect
          value={stockFilter}
          onChange={(event) => {
            setStockFilter(event.target.value as typeof stockFilter)
            setPage(1)
          }}
          aria-label="Filter by stock"
        >
          <option value="in_stock">In stock only</option>
          <option value="all">Include zero stock</option>
        </AdminSelect>
      </div>

      {error && <p className="mb-4 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mb-4 text-sm text-emerald-700">{notice}</p>}

      <AdminPanel>
        <div className="hidden border-b border-ink/[0.05] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint md:grid md:grid-cols-[minmax(0,1.4fr)_8rem_8rem_minmax(0,1fr)] md:gap-3">
          <span>SKU / colour</span>
          <span className="text-right">Pieces</span>
          <span className="text-right">Bundles</span>
          <span className="text-right">Actions</span>
        </div>

        {products.length === 0 ? (
          <AdminEmpty>No inventory matches this filter.</AdminEmpty>
        ) : (
          <AdminScrollBody>
            <ul className="divide-y divide-ink/[0.08]">
              {products.map((product) => {
                const over = product.unallocatedPieces < 0
                return (
                  <li key={product.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-ink/[0.025] px-5 py-3">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug text-ink">{product.name}</p>
                        <p className="mt-0.5 text-xs text-ink-faint">
                          {product.sku} · {product.bundlePieces} pcs / bundle
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-ink-muted">
                          Stock {product.stockPieces} · In colours {product.allocatedPieces}
                        </span>
                        {!product.tracked ? (
                          <span className="rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
                            Not tracked by colour
                          </span>
                        ) : over ? (
                          <span className="rounded-full bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
                            Over by {-product.unallocatedPieces}
                          </span>
                        ) : product.unallocatedPieces > 0 ? (
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                            {product.unallocatedPieces} unallocated
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                            Fully allocated
                          </span>
                        )}
                        <AdminSelect
                          value=""
                          onChange={(event) => {
                            if (event.target.value === NEW_COLOUR) {
                              resetNewColourForm()
                              setNewColourFor(product)
                              return
                            }
                            const picked = colourOptions.find((option) => option.colourId === event.target.value)
                            if (picked) mapColour(product, picked)
                          }}
                          aria-label={`Map a colour to ${product.sku}`}
                        >
                          <option value="">+ Map colour</option>
                          <option value={NEW_COLOUR}>+ Create new colour…</option>
                          {colourOptions
                            .filter((option) => !coloursOf(product, extraColours).some((c) => c.colourId === option.colourId))
                            .map((option) => (
                              <option key={option.colourId} value={option.colourId}>
                                {option.name}
                              </option>
                            ))}
                        </AdminSelect>
                        <AdminButton variant="ghost" onClick={() => void openHistory(product)}>
                          History
                        </AdminButton>
                      </div>
                    </div>

                    {coloursOf(product, extraColours).length === 0 && (
                      <p className="px-5 py-3 text-xs text-ink-faint">
                        No colours mapped yet. Use “+ Map colour”, then enter the pieces of each colour.
                      </p>
                    )}
                    <ul className="divide-y divide-ink/[0.05]">
                      {coloursOf(product, extraColours).map((colour) => {
                        const key = draftKey(product.id, colour.colourId)
                        const draft = drafts[key]
                        const dirty = draft != null && Number(draft) !== colour.qtyPieces
                        const pieces = draft != null ? Math.max(0, Math.round(Number(draft) || 0)) : colour.qtyPieces
                        return (
                          <li
                            key={colour.colourId}
                            className="grid items-center gap-3 px-5 py-3 md:grid-cols-[minmax(0,1.4fr)_8rem_8rem_minmax(0,1fr)]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="h-5 w-5 shrink-0 rounded-full ring-1 ring-ink/15"
                                style={{ backgroundColor: colour.hexCode || '#e7e0d5' }}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-sm text-ink">{colour.name}</p>
                                <p className="truncate text-[11px] text-ink-faint">
                                  {colour.hexCode || 'No hex'}
                                  {!colour.hasRow ? ' · not set' : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2">
                              <AdminInput
                                type="number"
                                min={0}
                                max={MAX_PIECES}
                                value={draft ?? String(colour.qtyPieces)}
                                onChange={(event) =>
                                  setDrafts((current) => ({ ...current, [key]: event.target.value }))
                                }
                                onBlur={() => void saveQuantity(product, colour)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') event.currentTarget.blur()
                                }}
                                disabled={busy === key || ioBusy}
                                className="w-24 text-right"
                                aria-label={`Pieces of ${colour.name} for ${product.sku}`}
                              />
                            </div>

                            <p className="text-right text-sm tabular-nums text-ink-muted">
                              {bundlesFrom(pieces, product.bundlePieces)}
                              {dirty && <span className="ml-1 text-[11px] text-amber-700">unsaved</span>}
                            </p>

                            <div className="flex flex-wrap justify-end gap-1">
                              <AdminButton
                                variant="secondary"
                                disabled={ioBusy}
                                onClick={() => openAdjust(product, colour)}
                              >
                                Add / remove
                              </AdminButton>
                              <AdminButton variant="ghost" onClick={() => void openHistory(product, colour)}>
                                History
                              </AdminButton>
                              <AdminButton
                                variant="danger"
                                disabled={ioBusy || busy === 'remove-colour'}
                                onClick={() => setRemoveTarget({ product, colour })}
                              >
                                Remove
                              </AdminButton>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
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
          Page {page} of {totalPages} · {total} products · 20 / page
        </p>
        <AdminButton disabled={page >= totalPages || ioBusy} onClick={() => setPage((value) => value + 1)}>
          Next
        </AdminButton>
      </div>

      <AdminConfirmModal
        open={newColourFor != null}
        title="Create a new colour"
        description={
          newColourFor ? (
            <div className="space-y-3">
              <p>
                Add a colour that is not in the list yet and map it to{' '}
                <span className="font-semibold text-ink">{newColourFor.sku}</span>.
              </p>
              <AdminInput
                value={newColourName}
                onChange={(event) => {
                  const nextName = event.target.value
                  setNewColourName(nextName)
                  const resolved = resolveColourToHex(nextName)
                  if (resolved) setNewColourHex(resolved)
                }}
                placeholder="Colour name, e.g. Teal"
                maxLength={60}
                className="w-full"
                aria-label="Colour name"
              />
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(newColourHex) ? newColourHex : DEFAULT_NEW_COLOUR_HEX}
                  onChange={(event) => setNewColourHex(event.target.value)}
                  className="h-9 w-12 cursor-pointer rounded border border-ink/15 bg-transparent p-0.5"
                  aria-label="Colour swatch picker"
                />
                <AdminInput
                  value={newColourHex}
                  onChange={(event) => setNewColourHex(event.target.value)}
                  onBlur={() => {
                    const resolved = resolveColourToHex(newColourHex)
                    if (resolved) setNewColourHex(resolved)
                  }}
                  placeholder="Hex code, e.g. #008080"
                  maxLength={7}
                  className="w-full"
                  aria-label="Hex code"
                />
              </div>
              <p className="text-xs text-ink-muted">Hex is the swatch shown to customers.</p>
            </div>
          ) : null
        }
        confirmLabel="Create and map"
        confirmVariant="primary"
        busy={busy === 'new-colour'}
        onCancel={() => {
          if (busy !== 'new-colour') setNewColourFor(null)
        }}
        onConfirm={() => void confirmNewColour()}
      />

      <AdminConfirmModal
        open={removeTarget != null}
        title="Remove this colour?"
        description={
          removeTarget ? (
            <p>
              Remove <span className="font-semibold text-ink">{removeTarget.colour.name}</span> from{' '}
              <span className="font-semibold text-ink">{removeTarget.product.sku}</span>
              {removeTarget.colour.hasRow && removeTarget.colour.qtyPieces > 0
                ? `. Its ${removeTarget.colour.qtyPieces} pieces will be cleared from colour stock.`
                : '.'}
            </p>
          ) : null
        }
        confirmLabel="Remove colour"
        confirmVariant="danger"
        busy={busy === 'remove-colour'}
        onCancel={() => {
          if (busy !== 'remove-colour') setRemoveTarget(null)
        }}
        onConfirm={() => void confirmRemoveColour()}
      />

      <AdminConfirmModal
        open={adjustTarget != null}
        title="Add or remove pieces"
        description={
          adjustTarget ? (
            <div className="space-y-3">
              <p>
                <span className="font-semibold text-ink">{adjustTarget.product.sku}</span> ·{' '}
                {adjustTarget.colour.name} · now{' '}
                <span className="font-semibold text-ink">{adjustTarget.colour.qtyPieces}</span> pcs
              </p>
              <AdminInput
                type="number"
                value={adjustDelta}
                onChange={(event) => setAdjustDelta(event.target.value)}
                placeholder="e.g. 24 to add, -12 to remove"
                className="w-full"
                aria-label="Pieces to add or remove"
              />
              <AdminInput
                value={adjustNote}
                onChange={(event) => setAdjustNote(event.target.value)}
                placeholder="Note (optional)"
                maxLength={300}
                className="w-full"
                aria-label="Note"
              />
            </div>
          ) : null
        }
        confirmLabel="Save"
        confirmVariant="primary"
        busy={busy === 'adjust'}
        onCancel={() => {
          if (busy !== 'adjust') setAdjustTarget(null)
        }}
        onConfirm={() => void confirmAdjust()}
      />

      <AdminConfirmModal
        open={pendingImport != null}
        title="Save imported colour quantities?"
        description={
          pendingImport ? (
            <div className="space-y-3">
              <p>
                Update <span className="font-semibold text-ink">{pendingImport.match.changed.length}</span>{' '}
                colour quantities in <span className="font-semibold text-ink">{dbLabel}</span>.
              </p>
              {pendingImport.match.changed.length > 0 && (
                <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-xl border border-ink/10 bg-canvas-warm px-3 py-2 text-xs">
                  {pendingImport.match.changed.slice(0, 50).map((item) => (
                    <li key={`${item.sku}-${item.colour}`} className="flex justify-between gap-2">
                      <span>
                        {item.sku} · {item.colour}
                      </span>
                      <span className="tabular-nums">
                        {item.previous} → <span className="font-semibold text-ink">{item.quantity}</span>
                      </span>
                    </li>
                  ))}
                  {pendingImport.match.changed.length > 50 && (
                    <li className="text-ink-faint">…and {pendingImport.match.changed.length - 50} more</li>
                  )}
                </ul>
              )}
              <p className="text-xs text-ink-faint">
                {pendingImport.match.unchanged} already up to date
                {pendingImport.match.unknownSku.length
                  ? ` · ${pendingImport.match.unknownSku.length} unknown SKUs skipped`
                  : ''}
                {pendingImport.match.unknownColour.length
                  ? ` · ${pendingImport.match.unknownColour.length} new colour mappings (colours that do not exist yet are created)`
                  : ''}
              </p>
              <label className="flex items-start gap-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={replaceMissing}
                  onChange={(event) => setReplaceMissing(event.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Replace all colours for these SKUs. Colours of a listed SKU that are not in the file are
                  set to 0.
                </span>
              </label>
            </div>
          ) : null
        }
        confirmLabel="Save imported"
        confirmVariant="primary"
        busy={busy === 'import-save'}
        onCancel={() => {
          if (busy !== 'import-save') setPendingImport(null)
        }}
        onConfirm={() => void confirmImport()}
      />

      {history && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/50 p-4 sm:items-center">
          <button
            type="button"
            aria-label="Close history"
            className="absolute inset-0 cursor-default"
            onClick={() => setHistory(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 flex max-h-[80vh] w-full max-w-2xl flex-col rounded-3xl border border-ink/10 bg-surface p-6 shadow-elevated"
          >
            <h2 className="font-accent text-2xl font-semibold text-ink">History</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {history.product.sku}
              {history.colour ? ` · ${history.colour.name}` : ' · all colours'}
            </p>
            <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
              {historyLoading ? (
                <p className="py-8 text-center text-sm text-ink-muted">Loading…</p>
              ) : movements.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-muted">No movements yet.</p>
              ) : (
                <ul className="divide-y divide-ink/[0.05] text-sm">
                  {movements.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-ink">
                          {item.colourName} ·{' '}
                          <span className="capitalize">{item.type}</span>
                          {item.orderNo ? ` · ${item.orderNo}` : ''}
                        </p>
                        <p className="text-xs text-ink-faint">
                          {formatWhen(item.createdAt)}
                          {item.actor ? ` · ${item.actor}` : ''}
                          {item.note ? ` · ${item.note}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className={item.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                          {item.delta >= 0 ? '+' : ''}
                          {item.delta}
                        </p>
                        {item.balanceAfter != null && (
                          <p className="text-xs text-ink-faint">= {item.balanceAfter}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <AdminButton variant="secondary" onClick={() => setHistory(null)}>
                Close
              </AdminButton>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
