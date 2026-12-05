import * as XLSX from 'xlsx'
import type { ColourInventoryFileRow } from '@/lib/api'

export type ParsedColourInventoryRow = {
  sku: string
  colour: string
  quantity: number
  pcsPerBundle?: number
}

const HEADER_SKU = new Set(['sku', 'skucode', 'itemsku', 'productsku'])
const HEADER_COLOUR = new Set(['colour', 'color', 'colourname', 'colorname'])
const HEADER_QTY = new Set(['quantity', 'qty', 'pieces', 'pcs', 'stock', 'quantitypcs'])
const HEADER_PCS = new Set([
  'pcsperbundle',
  'pcsbundle',
  'piecesperbundle',
  'bundlepieces',
  'bundle',
])

function normalizeHeader(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

function parseQuantity(value: unknown) {
  if (value === '' || value == null) return null
  const n = Math.round(Number(String(value).replace(/,/g, '')))
  if (!Number.isFinite(n) || n < 0) return null
  return Math.min(10_000_000, n)
}

function parsePcs(value: unknown) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 1) return undefined
  return Math.min(10_000, n)
}

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadColourInventoryCsv(filename: string, rows: ColourInventoryFileRow[]) {
  const lines = [
    'sku,name,pcsPerBundle,colour,quantity',
    ...rows.map((row) =>
      [
        csvEscape(row.sku),
        csvEscape(row.name),
        String(row.pcsPerBundle),
        csvEscape(row.colour),
        String(row.quantity),
      ].join(','),
    ),
  ]
  downloadBlob(filename, new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' }))
}

export function downloadColourInventoryXlsx(filename: string, rows: ColourInventoryFileRow[]) {
  const sheet = XLSX.utils.json_to_sheet(
    rows.map((row) => ({
      sku: row.sku,
      name: row.name,
      pcsPerBundle: row.pcsPerBundle,
      colour: row.colour,
      quantity: row.quantity,
    })),
  )
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'colour-inventory')
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  downloadBlob(
    filename,
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
}

/**
 * Read a csv or xlsx file with sku, colour and quantity columns (pcsPerBundle and name are optional).
 * Rows with an empty colour and quantity are ignored. Later rows win for the same SKU and colour.
 */
export async function parseColourInventoryFile(file: File): Promise<ParsedColourInventoryRow[]> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', raw: false })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error('File has no sheets.')
  const matrix = XLSX.utils.sheet_to_json<(string | number | null)[]>(workbook.Sheets[sheetName], {
    header: 1,
    defval: '',
    blankrows: false,
  })
  if (!matrix.length) throw new Error('File is empty.')

  const headers = (matrix[0] ?? []).map(normalizeHeader)
  const skuIndex = headers.findIndex((header) => HEADER_SKU.has(header))
  const colourIndex = headers.findIndex((header) => HEADER_COLOUR.has(header))
  const qtyIndex = headers.findIndex((header) => HEADER_QTY.has(header))
  const pcsIndex = headers.findIndex((header) => HEADER_PCS.has(header))
  if (skuIndex < 0 || colourIndex < 0 || qtyIndex < 0) {
    throw new Error('Could not find sku, colour and quantity columns.')
  }

  const rows = new Map<string, ParsedColourInventoryRow>()
  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? []
    const sku = String(row[skuIndex] ?? '').trim()
    const colour = String(row[colourIndex] ?? '').trim()
    const quantity = parseQuantity(row[qtyIndex])
    if (!sku || !colour || quantity == null) continue
    rows.set(`${sku.toLowerCase()}\u0000${colour.toLowerCase()}`, {
      sku,
      colour,
      quantity,
      pcsPerBundle: pcsIndex >= 0 ? parsePcs(row[pcsIndex]) : undefined,
    })
  }
  return [...rows.values()]
}

export type ColourInventoryMatch = {
  changed: {
    sku: string
    colour: string
    quantity: number
    previous: number
    pcsPerBundle?: number
  }[]
  unchanged: number
  /** SKU not in the inventory list. */
  unknownSku: string[]
  /** SKU known, but the colour is not mapped to it yet (the server maps it if the colour exists). */
  unknownColour: { sku: string; colour: string }[]
}

/** Compare imported rows with the current export so the preview can show what will change. */
export function matchColourInventoryImport(
  imported: ParsedColourInventoryRow[],
  existing: ColourInventoryFileRow[],
): ColourInventoryMatch {
  const bySkuColour = new Map<string, ColourInventoryFileRow>()
  const skus = new Set<string>()
  for (const row of existing) {
    bySkuColour.set(`${row.sku.trim().toLowerCase()}\u0000${row.colour.trim().toLowerCase()}`, row)
    skus.add(row.sku.trim().toLowerCase())
  }

  const result: ColourInventoryMatch = { changed: [], unchanged: 0, unknownSku: [], unknownColour: [] }
  for (const row of imported) {
    const skuKey = row.sku.trim().toLowerCase()
    if (!skus.has(skuKey)) {
      result.unknownSku.push(row.sku)
      continue
    }
    const hit = bySkuColour.get(`${skuKey}\u0000${row.colour.trim().toLowerCase()}`)
    if (!hit) {
      result.unknownColour.push({ sku: row.sku, colour: row.colour })
      continue
    }
    const bundleChanged = row.pcsPerBundle != null && row.pcsPerBundle !== hit.pcsPerBundle
    if (hit.quantity === row.quantity && !bundleChanged) {
      result.unchanged += 1
      continue
    }
    result.changed.push({
      sku: hit.sku,
      colour: hit.colour,
      quantity: row.quantity,
      previous: hit.quantity,
      pcsPerBundle: row.pcsPerBundle,
    })
  }
  return result
}
