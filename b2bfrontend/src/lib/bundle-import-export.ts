import * as XLSX from 'xlsx'

export type BundleExportRow = {
  sku: string
  name: string
  pcsPerBundle: number
}

export type ParsedBundleImportRow = {
  sku: string
  pcsPerBundle: number
}

const HEADER_SKU = new Set(['sku', 'skucode', 'itemsku', 'productsku'])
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

function clampPcs(value: unknown) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 1) return null
  return Math.min(10_000, n)
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadBundleCsv(filename: string, rows: BundleExportRow[]) {
  const lines = [
    'sku,name,pcsPerBundle',
    ...rows.map((row) =>
      [csvEscape(row.sku), csvEscape(row.name), String(row.pcsPerBundle)].join(','),
    ),
  ]
  downloadBlob(filename, new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' }))
}

export function downloadBundleXlsx(filename: string, rows: BundleExportRow[]) {
  const sheet = XLSX.utils.json_to_sheet(
    rows.map((row) => ({
      sku: row.sku,
      name: row.name,
      pcsPerBundle: row.pcsPerBundle,
    })),
  )
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'pcs-bundle')
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  downloadBlob(
    filename,
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
}

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export async function parseBundleImportFile(file: File): Promise<ParsedBundleImportRow[]> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', raw: false })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error('File has no sheets.')
  const sheet = workbook.Sheets[sheetName]
  const matrix = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  })
  if (!matrix.length) throw new Error('File is empty.')

  const headers = (matrix[0] ?? []).map(normalizeHeader)
  let skuIndex = headers.findIndex((header) => HEADER_SKU.has(header))
  let pcsIndex = headers.findIndex((header) => HEADER_PCS.has(header))

  // Fallback for plain 2-column files without headers.
  if (skuIndex < 0 || pcsIndex < 0) {
    if (headers.length >= 2 && clampPcs(matrix[0]?.[1]) != null) {
      skuIndex = 0
      pcsIndex = 1
      const rows: ParsedBundleImportRow[] = []
      for (const row of matrix) {
        const sku = String(row?.[skuIndex] ?? '').trim()
        const pcsPerBundle = clampPcs(row?.[pcsIndex])
        if (!sku || pcsPerBundle == null) continue
        rows.push({ sku, pcsPerBundle })
      }
      return dedupeBySku(rows)
    }
    throw new Error('Could not find sku and pcsPerBundle columns.')
  }

  const rows: ParsedBundleImportRow[] = []
  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? []
    const sku = String(row[skuIndex] ?? '').trim()
    const pcsPerBundle = clampPcs(row[pcsIndex])
    if (!sku || pcsPerBundle == null) continue
    rows.push({ sku, pcsPerBundle })
  }
  return dedupeBySku(rows)
}

function dedupeBySku(rows: ParsedBundleImportRow[]) {
  const map = new Map<string, number>()
  for (const row of rows) map.set(row.sku, row.pcsPerBundle)
  return [...map.entries()].map(([sku, pcsPerBundle]) => ({ sku, pcsPerBundle }))
}

export function matchBundleImport(
  imported: ParsedBundleImportRow[],
  existing: { sku: string; pcsPerBundle: number }[],
) {
  const bySku = new Map(
    existing.map((row) => [row.sku.trim().toLowerCase(), row] as const),
  )
  const matched: { sku: string; pcsPerBundle: number; previous: number }[] = []
  const unchanged: string[] = []
  const unknown: string[] = []

  for (const row of imported) {
    const hit = bySku.get(row.sku.trim().toLowerCase())
    if (!hit) {
      unknown.push(row.sku)
      continue
    }
    if (hit.pcsPerBundle === row.pcsPerBundle) {
      unchanged.push(row.sku)
      continue
    }
    matched.push({
      sku: hit.sku,
      pcsPerBundle: row.pcsPerBundle,
      previous: hit.pcsPerBundle,
    })
  }

  return { matched, unchanged, unknown }
}
