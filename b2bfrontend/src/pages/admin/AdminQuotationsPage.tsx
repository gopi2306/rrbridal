import { useEffect, useMemo, useState } from 'react'
import {
  adminDownloadQuotationPdf,
  adminQuotations,
  adminReplyQuotation,
  type AdminQuotation,
  type QuoteStatus,
} from '@/lib/api'
import { formatPrice } from '@/lib/data'
import {
  AdminButton,
  AdminChip,
  AdminEmpty,
  AdminFilterBar,
  AdminInput,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
} from './admin-ui'

const PAGE_SIZE = 10

const STATUS_FILTERS: { key: 'all' | QuoteStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'requested', label: 'New' },
  { key: 'quoted', label: 'Quoted' },
  { key: 'offered', label: 'Discount offered' },
  { key: 'declined', label: 'Declined' },
  { key: 'converted', label: 'Paid' },
]

type LineDraft = { quantity: number; unitPrice: number }
type ReplyDraft = { offerNote: string; declineReason: string }

function statusLabel(status: QuoteStatus | string) {
  switch (status) {
    case 'requested':
      return 'New request'
    case 'quoted':
      return 'Quoted'
    case 'offered':
      return 'Discount offered'
    case 'declined':
      return 'Declined'
    case 'converted':
      return 'Paid / converted'
    default:
      return status
  }
}

export function AdminQuotationsPage() {
  const [rows, setRows] = useState<AdminQuotation[]>([])
  const [filter, setFilter] = useState<'all' | QuoteStatus>('all')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [revising, setRevising] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(true)
  const [replyDrafts, setReplyDrafts] = useState<Record<string, ReplyDraft>>({})
  const [lineDrafts, setLineDrafts] = useState<Record<string, LineDraft[]>>({})

  const seedDrafts = (data: AdminQuotation[]) => {
    const lines: Record<string, LineDraft[]> = {}
    const replies: Record<string, ReplyDraft> = {}
    data.forEach((row) => {
      lines[row.id] = row.lines.map((line) => ({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      }))
      replies[row.id] = {
        offerNote: row.offerNote || '',
        declineReason: row.declineReason || '',
      }
    })
    setLineDrafts(lines)
    setReplyDrafts(replies)
  }

  const load = () => {
    setLoading(true)
    setError('')
    void adminQuotations()
      .then((data) => {
        setRows(data)
        seedDrafts(data)
      })
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : 'Unable to load quotations.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  const filtered = useMemo(
    () => rows.filter((row) => filter === 'all' || (row.status || 'quoted') === filter),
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

  const download = async (row: AdminQuotation) => {
    setBusy(row.id)
    setError('')
    try {
      await adminDownloadQuotationPdf(row.id, row.quoteNo)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download PDF.')
    } finally {
      setBusy('')
    }
  }

  const updateLine = (rowId: string, index: number, patch: Partial<LineDraft>, fallback: LineDraft) => {
    setLineDrafts((current) => {
      const next = [...(current[rowId] || [])]
      next[index] = { ...(next[index] || fallback), ...patch }
      return { ...current, [rowId]: next }
    })
    setFormError('')
  }

  const updateReply = (rowId: string, patch: Partial<ReplyDraft>) => {
    setReplyDrafts((current) => ({
      ...current,
      [rowId]: {
        offerNote: current[rowId]?.offerNote || '',
        declineReason: current[rowId]?.declineReason || '',
        ...patch,
      },
    }))
    setFormError('')
  }

  const draftTotals = (row: AdminQuotation) => {
    const drafts = lineDrafts[row.id] || []
    const subtotal = row.lines.reduce((sum, line, index) => {
      const unitPrice = drafts[index]?.unitPrice ?? line.unitPrice
      return sum + line.quantity * unitPrice
    }, 0)
    const gstRate = Number(row.gstRate || 0) / 100
    const gstAmount = gstRate > 0 ? Math.round(subtotal * gstRate) : 0
    return { subtotal, gstAmount, grandTotal: subtotal + gstAmount }
  }

  const validate = (row: AdminQuotation, action: 'offer' | 'decline') => {
    const drafts = lineDrafts[row.id] || []
    const reply = replyDrafts[row.id] || { offerNote: '', declineReason: '' }

    if (action === 'decline') {
      if (reply.declineReason.trim().length < 3) {
        return 'Decline message is required (tell the customer why).'
      }
      return ''
    }

    for (let i = 0; i < row.lines.length; i += 1) {
      const original = row.lines[i].originalUnitPrice ?? row.lines[i].unitPrice
      const price = Number(drafts[i]?.unitPrice ?? row.lines[i].unitPrice)
      if (!Number.isFinite(price) || price <= 0) {
        return `Enter a unit price (₹) for ${row.lines[i].name}.`
      }
      if (price > original) {
        return `Unit price for ${row.lines[i].name} cannot be above ₹${original} (the requested quote price).`
      }
    }

    const lowered = row.lines.some((line, index) => {
      const original = line.originalUnitPrice ?? line.unitPrice
      const price = Number(drafts[index]?.unitPrice ?? line.unitPrice)
      return price < original
    })

    if (action === 'offer') {
      if (!lowered) {
        return 'Lower at least one unit price before sending the offer.'
      }
      if (reply.offerNote.trim().length < 3) {
        return 'Add a discount note for the customer.'
      }
    }

    return ''
  }

  const reply = async (row: AdminQuotation, action: 'offer' | 'decline') => {
    const message = validate(row, action)
    if (message) {
      setFormError(message)
      return
    }

    setBusy(row.id)
    setError('')
    setFormError('')
    try {
      const drafts = lineDrafts[row.id] || row.lines
      const replyFields = replyDrafts[row.id] || { offerNote: '', declineReason: '' }
      const updated = await adminReplyQuotation(row.id, {
        action,
        lines: row.lines.map((line, index) => ({
          name: line.name,
          sku: line.sku,
          quantity: line.quantity,
          unitPrice: Math.min(
            drafts[index]?.unitPrice ?? line.unitPrice,
            line.originalUnitPrice ?? line.unitPrice,
          ),
        })),
        offerNote: action === 'offer' ? replyFields.offerNote.trim() : undefined,
        declineReason: action === 'decline' ? replyFields.declineReason.trim() : undefined,
      })
      setRows((current) => current.map((item) => (item.id === row.id ? { ...item, ...updated } : item)))
      setLineDrafts((current) => ({
        ...current,
        [row.id]: (updated.lines || row.lines).map((line) => ({
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        })),
      }))
      setReplyDrafts((current) => ({
        ...current,
        [row.id]: {
          offerNote: updated.offerNote || '',
          declineReason: updated.declineReason || '',
        },
      }))
      setRevising(null)
      setExpanded(null)
      if (action !== 'decline' && updated.emailedCustomer === false) {
        setError(
          `Quote ${updated.quoteNo} was saved, but the customer email failed (SMTP login). Fix SMTP settings and use Edit again.`,
        )
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reply to quotation.')
    } finally {
      setBusy('')
    }
  }

  const openEditor = (rowId: string, mode: 'reply' | 'revise') => {
    setFormError('')
    setExpanded(rowId)
    setRevising(mode === 'revise' ? rowId : null)
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Quotations"
        title="Quotation requests"
        description="Customers ask for a discount or raise an enquiry on the cart. Lower a unit price, add your reply note, then Send quote with offer — or Decline. Quantity stays as they requested."
      />

      <AdminFilterBar>
        {STATUS_FILTERS.map((item) => (
          <AdminChip key={item.key} active={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label}
            {item.key !== 'all' && (
              <span className="ml-1 text-ink-faint">
                ({rows.filter((row) => (row.status || 'quoted') === item.key).length})
              </span>
            )}
          </AdminChip>
        ))}
        <AdminButton variant="ghost" onClick={load} className="ml-auto">
          Refresh
        </AdminButton>
      </AdminFilterBar>

      {error && <p className="mb-4 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <AdminPanel>
          <AdminEmpty>Loading quotations…</AdminEmpty>
        </AdminPanel>
      ) : pageRows.length === 0 ? (
        <AdminPanel>
          <AdminEmpty>No quotations in this view.</AdminEmpty>
        </AdminPanel>
      ) : (
        <AdminScrollBody className="space-y-3 pr-1">
          {pageRows.map((row) => {
            const open = expanded === row.id
            const status = (row.status || 'quoted') as QuoteStatus
            const drafts = lineDrafts[row.id] || []
            const replyFields = replyDrafts[row.id] || { offerNote: '', declineReason: '' }
            const pending = status === 'requested'
            const sent = status === 'quoted' || status === 'offered'
            const locked = status === 'declined' || status === 'converted'
            const editing = open && (pending || revising === row.id)
            const totals = draftTotals(row)

            return (
              <article
                key={row.id}
                className="rounded-2xl border border-ink/[0.06] bg-surface p-5 shadow-[0_1px_0_rgba(28,25,23,0.04)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{row.quoteNo}</p>
                      <span className="inline-flex rounded-full bg-canvas-warm px-2.5 py-1 text-[11px] font-semibold text-ink ring-1 ring-inset ring-ink/10">
                        {statusLabel(status)}
                      </span>
                      <span className="inline-flex rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 ring-1 ring-inset ring-sky-200/80">
                        {row.channel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink">
                      {row.retailer.businessName}
                      {row.retailer.contactName ? ` · ${row.retailer.contactName}` : ''}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {row.retailer.email}
                      {row.retailer.phone ? ` · ${row.retailer.phone}` : ''}
                    </p>
                    <p className="mt-2 text-sm text-ink-muted">
                      {row.lineCount} item{row.lineCount === 1 ? '' : 's'} · Subtotal{' '}
                      {formatPrice(row.subtotal)} · GST {formatPrice(row.gstAmount)} ·{' '}
                      <span className="font-semibold text-ink">{formatPrice(row.grandTotal)}</span>
                    </p>
                    {row.customerNote && (
                      <p className="mt-2 text-sm text-ink">Customer note · {row.customerNote}</p>
                    )}
                    {row.offerNote && <p className="mt-1 text-sm text-amber-800">Offer · {row.offerNote}</p>}
                    {(status === 'quoted' || status === 'offered') && row.emailedCustomer === false && (
                      <p className="mt-1 text-sm text-rose-700">
                        Customer email failed — fix SMTP, then Edit again to resend.
                      </p>
                    )}
                    {row.declineReason && status === 'declined' && (
                      <p className="mt-1 text-sm text-rose-700">Declined · {row.declineReason}</p>
                    )}
                    {row.orderNo && (
                      <p className="mt-1 text-sm text-emerald-700">Order · {row.orderNo}</p>
                    )}
                  </div>
                  <p className="text-xs text-ink-faint">{new Date(row.createdAt).toLocaleString()}</p>
                </div>

                {open && (
                  <div className="mt-4 space-y-4 rounded-xl border border-ink/[0.06] bg-canvas-warm/50 px-4 py-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                        {editing ? 'Adjust prices (optional)' : 'Line items'}
                      </p>
                      {editing && (
                        <p className="mt-1 text-xs text-ink-muted">
                          Qty is fixed. You may only lower Unit price for an offer — not raise it.
                        </p>
                      )}
                    </div>

                    {editing && (
                      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_7rem_7rem] gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                        <span>Product</span>
                        <span>Qty</span>
                        <span>Unit price (₹)</span>
                        <span className="text-right">Line total</span>
                      </div>
                    )}

                    <ul className="space-y-3">
                      {row.lines.map((line, index) => {
                        const cap = line.originalUnitPrice ?? line.unitPrice
                        const price = drafts[index]?.unitPrice ?? line.unitPrice
                        const amount = line.quantity * price
                        return (
                          <li
                            key={`${line.sku}-${index}`}
                            className="grid gap-2 rounded-lg border border-ink/[0.04] bg-surface/80 p-3 text-sm text-ink sm:grid-cols-[minmax(0,1fr)_4.5rem_7rem_7rem] sm:items-center"
                          >
                            <div>
                              <p className="font-medium">{line.name}</p>
                              {line.sku ? <p className="text-xs text-ink-faint">{line.sku}</p> : null}
                              {editing && cap > price && (
                                <p className="text-[11px] text-amber-800">
                                  Was {formatPrice(cap)} · saved {formatPrice(cap - price)}/piece
                                </p>
                              )}
                            </div>
                            {editing ? (
                              <>
                                <p className="text-sm text-ink-muted">{line.quantity}</p>
                                <AdminInput
                                  type="number"
                                  min={1}
                                  max={cap}
                                  aria-label="Unit price"
                                  value={price}
                                  onChange={(event) =>
                                    updateLine(
                                      row.id,
                                      index,
                                      {
                                        quantity: line.quantity,
                                        unitPrice: Math.max(0, Number(event.target.value) || 0),
                                      },
                                      { quantity: line.quantity, unitPrice: line.unitPrice },
                                    )
                                  }
                                  className="w-full"
                                />
                                <p className="text-right text-xs font-medium text-ink">
                                  {formatPrice(amount)}
                                </p>
                              </>
                            ) : (
                              <p className="text-xs text-ink-muted sm:col-span-3 sm:text-right">
                                Qty {line.quantity} × {formatPrice(line.unitPrice)} ={' '}
                                {formatPrice(line.amount)}
                                {(line.originalUnitPrice ?? line.unitPrice) > line.unitPrice && (
                                  <span className="block text-amber-800">
                                    Was {formatPrice(line.originalUnitPrice ?? line.unitPrice)}
                                  </span>
                                )}
                              </p>
                            )}
                          </li>
                        )
                      })}
                    </ul>

                    {editing && (
                      <p className="text-sm text-ink-muted">
                        Draft total · Subtotal {formatPrice(totals.subtotal)}
                        {totals.gstAmount > 0 ? ` · GST ${formatPrice(totals.gstAmount)}` : ''} ·{' '}
                        <span className="font-semibold text-ink">{formatPrice(totals.grandTotal)}</span>
                      </p>
                    )}

                    {editing && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-medium text-ink">
                          Discount note <span className="text-rose-600">* for offer</span>
                          <AdminInput
                            value={replyFields.offerNote}
                            onChange={(event) => updateReply(row.id, { offerNote: event.target.value })}
                            className="mt-1.5 w-full"
                            placeholder="e.g. ₹50 off per unit for this order"
                          />
                        </label>
                        <label className="block text-xs font-medium text-ink">
                          Decline message <span className="text-rose-600">* to decline</span>
                          <AdminInput
                            value={replyFields.declineReason}
                            onChange={(event) =>
                              updateReply(row.id, { declineReason: event.target.value })
                            }
                            className="mt-1.5 w-full"
                            placeholder="e.g. This SKU is out of stock"
                          />
                        </label>
                      </div>
                    )}

                    {formError && open && <p className="text-sm text-rose-700">{formError}</p>}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  {open ? (
                    <AdminButton
                      variant="ghost"
                      onClick={() => {
                        setExpanded(null)
                        setRevising(null)
                        setFormError('')
                      }}
                    >
                      Close
                    </AdminButton>
                  ) : pending ? (
                    <AdminButton onClick={() => openEditor(row.id, 'reply')}>Open & reply</AdminButton>
                  ) : (
                    <AdminButton
                      variant="ghost"
                      onClick={() => {
                        setFormError('')
                        setRevising(null)
                        setExpanded(row.id)
                      }}
                    >
                      View
                    </AdminButton>
                  )}

                  {row.hasPdf && (
                    <AdminButton
                      variant="success"
                      disabled={busy === row.id}
                      onClick={() => void download(row)}
                    >
                      {busy === row.id ? '…' : 'Download PDF'}
                    </AdminButton>
                  )}

                  {sent && !locked && revising !== row.id && (
                    <AdminButton onClick={() => openEditor(row.id, 'revise')}>Edit again</AdminButton>
                  )}

                  {editing && (
                    <>
                      <AdminButton
                        variant="success"
                        disabled={busy === row.id}
                        onClick={() => void reply(row, 'offer')}
                      >
                        Send quote with offer
                      </AdminButton>
                      <AdminButton
                        variant="danger"
                        disabled={busy === row.id}
                        onClick={() => void reply(row, 'decline')}
                      >
                        Decline
                      </AdminButton>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </AdminScrollBody>
      )}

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
    </section>
  )
}
