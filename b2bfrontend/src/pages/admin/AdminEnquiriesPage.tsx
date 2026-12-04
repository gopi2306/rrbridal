import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  adminEnquiries,
  adminUpdateEnquiry,
  type AdminEnquiry,
  type EnquiryAdminStatus,
} from '@/lib/api'
import {
  AdminButton,
  AdminChip,
  AdminEmpty,
  AdminFilterBar,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
  AdminStatus,
} from './admin-ui'

const PAGE_SIZE = 10

const FILTERS: { key: 'all' | EnquiryAdminStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'received', label: 'Received' },
  { key: 'not_received', label: 'Not received' },
  { key: 'closed', label: 'Closed' },
]

export function AdminEnquiriesPage() {
  const [rows, setRows] = useState<AdminEnquiry[]>([])
  const [filter, setFilter] = useState<'all' | EnquiryAdminStatus>('all')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [notesRow, setNotesRow] = useState<AdminEnquiry | null>(null)
  const [modalNote, setModalNote] = useState('')

  const load = () => void adminEnquiries().then(setRows)

  useEffect(() => {
    load()
  }, [])

  const filtered = useMemo(
    () => rows.filter((row) => filter === 'all' || (row.status ?? 'new') === filter),
    [rows, filter],
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filtered.slice(start, start + PAGE_SIZE)
  }, [filtered, page])

  useEffect(() => {
    setPage(1)
  }, [filter])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const run = async (id: string, status: EnquiryAdminStatus) => {
    setBusy(id)
    try {
      const updated = await adminUpdateEnquiry(id, status)
      setRows((current) => current.map((row) => (row._id === id ? { ...row, ...updated } : row)))
    } finally {
      setBusy('')
    }
  }

  const openNotes = (row: AdminEnquiry) => {
    setNotesRow(row)
    setModalNote(row.adminNote ?? '')
  }

  const saveModalNote = async () => {
    if (!notesRow) return
    setBusy(`note-${notesRow._id}`)
    try {
      const status = (notesRow.status ?? 'new') as EnquiryAdminStatus
      const updated = await adminUpdateEnquiry(notesRow._id, status, modalNote.trim() || undefined)
      setRows((current) =>
        current.map((r) =>
          r._id === notesRow._id ? { ...r, ...updated, adminNote: modalNote.trim() } : r,
        ),
      )
      setNotesRow(null)
    } finally {
      setBusy('')
    }
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Enquiries"
        title="Storefront Enquiries"
        description="WhatsApp clicks and Cart enquiry submissions logged across sources. Triage and update customer leads here."
      />

      <AdminFilterBar>
        {FILTERS.map((item) => (
          <AdminChip key={item.key} active={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label}
            {item.key !== 'all' && (
              <span className="ml-1 text-ink-faint">
                ({rows.filter((row) => (row.status ?? 'new') === item.key).length})
              </span>
            )}
          </AdminChip>
        ))}
        <AdminButton variant="ghost" onClick={load} className="ml-auto inline-flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          <span>Refresh</span>
        </AdminButton>
      </AdminFilterBar>

      <AdminScrollBody>
        <AdminPanel className="overflow-hidden">
          {pageRows.length === 0 ? (
            <AdminEmpty>No enquiries found in this view.</AdminEmpty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-3">Customer / Retailer</th>
                    <th className="py-3 px-3">Channel</th>
                    <th className="py-3 px-3">Source / Database</th>
                    <th className="py-3 px-3 text-center">Enquired Items</th>
                    <th className="py-3 px-3">Notes</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {pageRows.map((row) => {
                    const channel = row.channel === 'whatsapp' ? 'WhatsApp' : 'Cart'
                    const status = (row.status ?? 'new') as EnquiryAdminStatus
                    const isExpanded = expandedId === row._id
                    const itemsList = row.lines?.length
                      ? row.lines
                      : row.productName
                      ? [{ name: row.productName, productId: row.productId || '', quantity: 1, databaseKey: row.databaseKey || '' }]
                      : []
                    const itemCount = itemsList.length

                    return (
                      <Fragment key={row._id}>
                        <tr className="hover:bg-stone-50/60 transition align-top">
                          {/* Date */}
                          <td className="py-3 px-4 whitespace-nowrap text-stone-500 text-[11px]">
                            {new Date(row.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>

                          {/* Customer */}
                          <td className="py-3 px-3 min-w-[160px]">
                            <div className="font-semibold text-stone-900">
                              {row.retailer?.businessName || row.email}
                            </div>
                            {row.retailer?.contactName && (
                              <div className="text-[11px] text-stone-600">{row.retailer.contactName}</div>
                            )}
                            <div className="text-[11px] text-stone-500">{row.email}</div>
                            {row.retailer?.phone && (
                              <div className="text-[10px] text-stone-400 font-mono">{row.retailer.phone}</div>
                            )}
                          </td>

                          {/* Channel */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                                row.channel === 'whatsapp'
                                  ? 'bg-emerald-50 text-emerald-800 ring-emerald-200/80'
                                  : 'bg-sky-50 text-sky-800 ring-sky-200/80'
                              }`}
                            >
                              {channel}
                            </span>
                          </td>

                          {/* Database Source */}
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1">
                              {(row.results ?? []).map((item) => (
                                <span
                                  key={`${item.databaseKey}-${item.enquiryId}`}
                                  className="inline-flex items-center rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700"
                                >
                                  {item.databaseLabel}
                                </span>
                              ))}
                              {row.databaseKey && !(row.results?.length) && (
                                <span className="inline-flex items-center rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700">
                                  {row.databaseKey}
                                </span>
                              )}
                              {(row.errors ?? []).map((item, index) => (
                                <span
                                  key={`${item.databaseKey}-${index}`}
                                  className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700"
                                >
                                  {item.databaseLabel || item.databaseKey}: Err
                                </span>
                              ))}
                            </div>
                          </td>

                          {/* Enquired Items */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            {itemCount > 0 ? (
                              <AdminButton
                                variant="ghost"
                                onClick={() => setExpandedId((curr) => (curr === row._id ? null : row._id))}
                                className="text-[11px] px-2.5 py-1 inline-flex items-center gap-1 font-medium"
                              >
                                <span>{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
                                <span className="text-stone-400 font-normal">({isExpanded ? 'Hide' : 'Items'})</span>
                              </AdminButton>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>

                          {/* Notes */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <AdminButton
                              variant="ghost"
                              onClick={() => openNotes(row)}
                              className="text-[11px] px-2.5 py-1 inline-flex items-center gap-1.5"
                            >
                              <svg className="w-3.5 h-3.5 text-stone-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                              </svg>
                              <span>{row.adminNote ? 'View Note' : row.note ? 'Customer Note' : 'Add Note'}</span>
                              {(row.adminNote || row.note) && (
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                              )}
                            </AdminButton>
                          </td>

                          {/* Status */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <AdminStatus status={status} />
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {itemCount > 0 && (
                                <AdminButton
                                  variant="ghost"
                                  onClick={() => setExpandedId((curr) => (curr === row._id ? null : row._id))}
                                  className="text-[11px] px-2.5 py-1"
                                >
                                  {isExpanded ? 'Hide' : 'Items'}
                                </AdminButton>
                              )}
                              <select
                                value={status}
                                disabled={busy === row._id}
                                onChange={(e) => run(row._id, e.target.value as EnquiryAdminStatus)}
                                className="rounded border border-stone-200 bg-white px-2 py-1 text-[11px] text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-400"
                              >
                                <option value="new">New</option>
                                <option value="received">Received</option>
                                <option value="not_received">Not received</option>
                                <option value="closed">Closed</option>
                              </select>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && itemCount > 0 && (
                          <tr className="bg-stone-50/80">
                            <td colSpan={8} className="px-6 py-3.5 border-y border-stone-200/50">
                              <div className="rounded-xl border border-stone-200/60 bg-white p-3.5 shadow-sm">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-2.5">
                                  Enquired Line Items ({itemCount})
                                </p>
                                <div className="space-y-2 divide-y divide-stone-100">
                                  {itemsList.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="pt-2 first:pt-0 flex flex-wrap items-center justify-between text-xs text-stone-800"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-stone-900">{item.name || 'Product'}</span>
                                        {item.sku && (
                                          <span className="text-stone-400 font-mono text-[11px]">· SKU: {item.sku}</span>
                                        )}
                                        {item.databaseKey && (
                                          <span className="text-[10px] text-stone-600 bg-stone-100 px-1.5 py-0.5 rounded font-medium">
                                            {item.databaseKey}
                                          </span>
                                        )}
                                      </div>
                                      <div className="font-medium text-stone-700 bg-stone-50 px-2.5 py-1 rounded border border-stone-200/60 text-xs">
                                        Quantity: <span className="font-bold text-stone-900">{item.quantity}</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      </AdminScrollBody>

      <div className="mt-5 flex items-center justify-between gap-3">
        <AdminButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
          Previous
        </AdminButton>
        <p className="text-xs tracking-wide text-ink-faint">
          Page {page} of {totalPages} · {filtered.length} shown · 10 / page
        </p>
        <AdminButton disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
          Next
        </AdminButton>
      </div>

      {/* Notes Modal */}
      {notesRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-stone-200 p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-accent text-xl font-bold text-stone-900">Enquiry Notes</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {notesRow.retailer?.businessName || notesRow.email} ·{' '}
                  {new Date(notesRow.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotesRow(null)}
                className="text-stone-400 hover:text-stone-700 text-lg p-1 transition"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {notesRow.note && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 p-3.5 text-xs text-amber-950">
                <div className="font-semibold text-amber-900 mb-1 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                  </svg>
                  <span>Customer Note / Enquiry Message</span>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{notesRow.note}</p>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-600 mb-1.5">
                Internal Admin Note
              </label>
              <textarea
                rows={4}
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                placeholder="Write internal notes about this retailer, follow-up status, customer requirements…"
                className="w-full rounded-xl border border-stone-300 p-3 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <AdminButton variant="ghost" onClick={() => setNotesRow(null)}>
                Cancel
              </AdminButton>
              <AdminButton
                variant="primary"
                disabled={busy === `note-${notesRow._id}`}
                onClick={saveModalNote}
              >
                {busy === `note-${notesRow._id}` ? 'Saving…' : 'Save Note'}
              </AdminButton>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
