import { useEffect, useMemo, useState } from 'react'
import {
  adminDownloadInvoicePdf,
  adminDownloadReceiptPdf,
  adminOrder,
  adminOrders,
  adminResendInvoiceEmail,
  adminRetryStockSync,
  adminUpdateOrderStatus,
  type AdminOrderSummary,
  type OrderDetail,
} from '@/lib/api'
import { formatPrice } from '@/lib/data'
import { getEnabledWhatsAppNumbers } from '@/lib/site-contact'
import { buildWhatsAppUrl } from '@/lib/whatsapp'
import {
  AdminButton,
  AdminChip,
  AdminEmpty,
  AdminFilterBar,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
} from './admin-ui'

const PAGE_SIZE = 10

const PREDEFINED_REMARKS = [
  'Item out of stock / stock count mismatch',
  'Delivery pincode unserviceable by our express courier',
  'Commercial price revision or catalog update',
  'Customer requested order cancellation',
  'Duplicate order placed',
  'Other / Custom reason',
] as const

export function AdminOrdersPage() {
  const [rows, setRows] = useState<AdminOrderSummary[]>([])
  const [filter, setFilter] = useState<'all' | 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled'>('all')
  const [page, setPage] = useState(1)
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalLoading, setModalLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [loading, setLoading] = useState(true)

  // Status transition state (for rejection / dispatch modal)
  const [actionModal, setActionModal] = useState<{
    orderId: string
    action: 'reject' | 'dispatch' | 'confirm'
  } | null>(null)
  const [selectedRemark, setSelectedRemark] = useState<string>(PREDEFINED_REMARKS[0])
  const [customRemark, setCustomRemark] = useState('')
  const [courierName, setCourierName] = useState('DTDC Express')
  const [trackingNumber, setTrackingNumber] = useState('')
  const [trackingUrl, setTrackingUrl] = useState('')
  const [dispatchErrors, setDispatchErrors] = useState<{ courier?: string; tracking?: string; url?: string }>({})

  const load = () => {
    setLoading(true)
    setError('')
    void adminOrders(200)
      .then(setRows)
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : 'Unable to load orders.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  const filtered = useMemo(
    () => rows.filter((row) => filter === 'all' || row.status === filter),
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

  const downloadInvoice = async (row: { id: string; invoiceNo: string }) => {
    setBusy(`dl-${row.id}`)
    setError('')
    try {
      await adminDownloadInvoicePdf(row.id, row.invoiceNo)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download invoice PDF.')
    } finally {
      setBusy('')
    }
  }

  const downloadReceipt = async (row: { id: string; orderNo: string }) => {
    setBusy(`receipt-${row.id}`)
    setError('')
    try {
      await adminDownloadReceiptPdf(row.id, row.orderNo)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download receipt PDF.')
    } finally {
      setBusy('')
    }
  }

  const retryStockSync = async (row: AdminOrderSummary) => {
    setBusy(`stock-${row.id}`)
    setError('')
    setSuccessMsg('')
    try {
      const result = await adminRetryStockSync(row.id)
      if (result.ok) setSuccessMsg(`Stock synced for ${row.orderNo}.`)
      else if (result.skipped) setSuccessMsg(`Stock sync for ${row.orderNo} is already running or complete.`)
      else setError(`Stock sync still failing for ${row.orderNo}: ${result.failed.join(', ')}`)
      load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to retry stock sync.')
    } finally {
      setBusy('')
    }
  }

  const resendEmail = async (row: AdminOrderSummary) => {
    setBusy(`email-${row.id}`)
    setError('')
    setSuccessMsg('')
    try {
      await adminResendInvoiceEmail(row.id)
      setSuccessMsg(`Invoice re-emailed to ${row.customer.email || 'customer'}.`)
      load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to send email.')
    } finally {
      setBusy('')
    }
  }

  const viewDetails = async (id: string) => {
    setModalLoading(true)
    setModalOpen(true)
    try {
      const data = await adminOrder(id)
      setSelectedOrder(data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load order details.')
      setModalOpen(false)
    } finally {
      setModalLoading(false)
    }
  }

  const handleQuickStatusChange = async (orderId: string, nextStatus: any) => {
    if (nextStatus === 'cancelled') {
      setActionModal({ orderId, action: 'reject' })
      return
    }
    if (nextStatus === 'dispatched') {
      setDispatchErrors({})
      setActionModal({ orderId, action: 'dispatch' })
      return
    }
    if (nextStatus === 'confirmed') {
      setActionModal({ orderId, action: 'confirm' })
      return
    }

    setBusy(`status-${orderId}`)
    try {
      const res = await adminUpdateOrderStatus(orderId, { status: nextStatus, sendEmail: true })
      setRows((prev) =>
        prev.map((r) => (r.id === orderId ? { ...r, status: nextStatus, invoiceNo: res.invoiceNo || r.invoiceNo } : r)),
      )
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder({ ...selectedOrder, status: nextStatus, invoiceNo: res.invoiceNo || selectedOrder.invoiceNo })
      }
      setSuccessMsg(`Order updated to ${nextStatus}. Customer notification email sent.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update status.')
    } finally {
      setBusy('')
    }
  }

  const submitActionModal = async () => {
    if (!actionModal) return
    const { orderId, action } = actionModal
    setBusy('action-modal')
    setError('')
    try {
      if (action === 'confirm') {
        const res = await adminUpdateOrderStatus(orderId, {
          status: 'confirmed',
          sendEmail: true,
        })
        setRows((prev) =>
          prev.map((r) => (r.id === orderId ? { ...r, status: 'confirmed', invoiceNo: res.invoiceNo || r.invoiceNo } : r)),
        )
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder({ ...selectedOrder, status: 'confirmed', invoiceNo: res.invoiceNo || selectedOrder.invoiceNo })
        }
        setSuccessMsg(`Order confirmed! Tax Invoice ${res.invoiceNo || ''} generated and confirmation email sent.`)
      } else if (action === 'reject') {
        const remark = (selectedRemark === 'Other / Custom reason' ? customRemark : selectedRemark).trim()
        if (selectedRemark === 'Other / Custom reason') {
          if (!remark) {
            setError('Please enter a cancellation reason.')
            setBusy('')
            return
          }
          if (remark.length < 5 || remark.length > 250) {
            setError('Cancellation note must be between 5 and 250 characters.')
            setBusy('')
            return
          }
        }
        await adminUpdateOrderStatus(orderId, {
          status: 'cancelled',
          statusRemarks: remark || 'Order cancelled by administration',
          sendEmail: true,
        })
        setRows((prev) =>
          prev.map((r) => (r.id === orderId ? { ...r, status: 'cancelled', statusRemarks: remark } : r)),
        )
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder({ ...selectedOrder, status: 'cancelled', statusRemarks: remark })
        }
        setSuccessMsg(`Order marked as cancelled. Cancellation email with reason sent to customer.`)
      } else if (action === 'dispatch') {
        const courier = courierName.trim()
        const tracking = trackingNumber.trim()
        const url = trackingUrl.trim()
        const errors: { courier?: string; tracking?: string; url?: string } = {}

        if (!courier) {
          errors.courier = 'Courier service name is required.'
        } else if (courier.length < 2 || courier.length > 50) {
          errors.courier = 'Courier name must be between 2 and 50 characters.'
        }

        if (!tracking) {
          errors.tracking = 'Tracking / AWB number is required.'
        } else if (tracking.length < 4 || tracking.length > 40) {
          errors.tracking = 'Tracking / AWB number must be between 4 and 40 characters.'
        }

        if (url) {
          if (url.length > 300) {
            errors.url = 'Tracking URL cannot exceed 300 characters.'
          } else if (!/^https?:\/\/.+/i.test(url)) {
            errors.url = 'Tracking URL must start with http:// or https://'
          }
        }

        if (Object.keys(errors).length > 0) {
          setDispatchErrors(errors)
          setBusy('')
          return
        }

        await adminUpdateOrderStatus(orderId, {
          status: 'dispatched',
          courierName: courier,
          trackingNumber: tracking,
          trackingUrl: url || undefined,
          sendEmail: true,
        })
        setRows((prev) =>
          prev.map((r) =>
            r.id === orderId
              ? {
                  ...r,
                  status: 'dispatched',
                  dispatchDetails: { courierName: courier, trackingNumber: tracking, trackingUrl: url || undefined },
                }
              : r,
          ),
        )
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder({
            ...selectedOrder,
            status: 'dispatched',
            dispatchDetails: { courierName: courier, trackingNumber: tracking, trackingUrl: url || undefined },
          })
        }
        setSuccessMsg(`Consignment dispatched! Shipping email with tracking details sent to customer.`)
      }
      setActionModal(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Action failed.')
    } finally {
      setBusy('')
    }
  }

  const sendWhatsAppNotificationToAdmins = (row: AdminOrderSummary) => {
    const enabledNumbers = getEnabledWhatsAppNumbers()
    const msg = [
      `🛍️ *ORDER UPDATE: ${row.orderNo}*`,
      `Customer: ${row.customer.name} (${row.customer.phone})`,
      `City: ${row.customer.city}`,
      `Items: ${row.itemCount} item(s)`,
      `Total: ${formatPrice(row.grandTotal)}`,
      `Status: *${row.status.toUpperCase()}*`,
      row.invoiceNo ? `Invoice: ${row.invoiceNo}` : '',
      `Ref: ${row.payment.paymentId || '—'}`,
    ]
      .filter(Boolean)
      .join('\n')

    enabledNumbers.forEach((adminWa) => {
      const url = buildWhatsAppUrl(msg, adminWa.number)
      window.open(url, '_blank', 'noopener,noreferrer')
    })
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Orders"
        title="Wholesale Orders & Invoices"
        description="Review customer payments, confirm wholesale orders, trigger dispatch updates, and manage Tax Invoices."
      />

      {error && (
        <div className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-600">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-700">
          {successMsg}
        </div>
      )}

      <AdminFilterBar>
        {(
          [
            { key: 'all', label: `All Orders` },
            { key: 'paid', label: 'Under Review (Paid)' },
            { key: 'confirmed', label: 'Confirmed' },
            { key: 'processing', label: 'Processing' },
            { key: 'dispatched', label: 'Dispatched' },
            { key: 'completed', label: 'Delivered' },
            { key: 'cancelled', label: 'Cancelled' },
          ] as const
        ).map((item) => (
          <AdminChip key={item.key} active={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label}
            {item.key !== 'all' && (
              <span className="ml-1 text-ink-faint">
                ({rows.filter((row) => row.status === item.key).length})
              </span>
            )}
          </AdminChip>
        ))}
        <AdminButton variant="ghost" onClick={load} className="ml-auto">
          Refresh
        </AdminButton>
      </AdminFilterBar>

      <AdminScrollBody>
        <AdminPanel className="p-5">
          <div className="mb-4 flex items-center justify-between border-b border-stone-200/60 pb-3">
            <h3 className="font-accent text-base font-semibold text-ink">
              Orders ({filtered.length})
            </h3>
          </div>
          {loading ? (
            <div className="py-8 text-center text-xs text-ink-faint">Loading orders…</div>
          ) : filtered.length === 0 ? (
            <AdminEmpty>
              No orders found in this category.
            </AdminEmpty>
          ) : (
            <div className="divide-y divide-stone-200/60">
              {pageRows.map((row) => (
                <div key={row.id} className="py-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between hover:bg-stone-50/50 px-2 rounded-xl transition">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-ink">{row.orderNo}</span>
                      {row.invoiceNo ? (
                        <span className="font-mono text-xs text-stone-600">[{row.invoiceNo}]</span>
                      ) : (
                        <span className="text-[11px] italic text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">Invoice Pending Confirm</span>
                      )}
                      <span className="text-[11px] text-ink-faint">·</span>
                      <span className="text-xs font-medium text-ink">{row.customer.name}</span>
                      {row.customer.businessName && (
                        <span className="text-[11px] text-ink-faint">({row.customer.businessName})</span>
                      )}
                      <span className="text-[11px] text-ink-faint">· {row.customer.city}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${
                          row.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'dispatched'
                            ? 'bg-blue-100 text-blue-800'
                            : row.status === 'confirmed'
                            ? 'bg-indigo-100 text-indigo-800'
                            : row.status === 'processing'
                            ? 'bg-purple-100 text-purple-800'
                            : row.status === 'cancelled'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {row.status === 'paid' ? 'Under Review' : row.status}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-faint">
                      <span>{row.itemCount} item(s)</span>
                      <span>Subtotal: {formatPrice(row.subtotal)}</span>
                      <span>GST (5%): {formatPrice(row.taxTotal)}</span>
                      <span className="font-semibold text-ink">Total: {formatPrice(row.grandTotal)}</span>
                      <span>Ref: {row.payment.paymentId || '—'}</span>
                      <span>
                        {new Date(row.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {row.statusRemarks && (
                      <p className="mt-1 text-xs text-rose-600">
                        Reason: {row.statusRemarks}
                      </p>
                    )}

                    {(row.stockSyncFailed?.length ?? 0) > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <span className="min-w-0 flex-1">
                          Stock was not updated in: <strong>{row.stockSyncFailed!.join(', ')}</strong>. Payment is
                          unaffected; retry to deduct inventory.
                        </span>
                        <AdminButton
                          variant="ghost"
                          disabled={busy === `stock-${row.id}`}
                          onClick={() => void retryStockSync(row)}
                          className="text-xs"
                        >
                          {busy === `stock-${row.id}` ? 'Retrying…' : 'Retry stock sync'}
                        </AdminButton>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Status Dropdown */}
                    <select
                      value={row.status}
                      disabled={busy === `status-${row.id}`}
                      onChange={(e) => handleQuickStatusChange(row.id, e.target.value)}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-stone-400 cursor-pointer font-medium"
                    >
                      <option value="paid">Under Review (Paid)</option>
                      <option value="confirmed">Confirm Order</option>
                      <option value="processing">Processing & Packing</option>
                      <option value="dispatched">Dispatch / Ship</option>
                      <option value="completed">Delivered</option>
                      <option value="cancelled">Reject / Cancel</option>
                    </select>

                    {/* Fast Confirm Button if still paid */}
                    {row.status === 'paid' && (
                      <AdminButton
                        variant="primary"
                        onClick={() => setActionModal({ orderId: row.id, action: 'confirm' })}
                        className="text-xs bg-emerald-700 hover:bg-emerald-800"
                      >
                        ✓ Confirm Order
                      </AdminButton>
                    )}

                    <AdminButton
                      variant="ghost"
                      onClick={() => viewDetails(row.id)}
                      className="text-xs"
                    >
                      Details
                    </AdminButton>

                    {/* WhatsApp Notify Admins */}
                    <button
                      type="button"
                      onClick={() => sendWhatsAppNotificationToAdmins(row)}
                      title="Send WhatsApp update to all admin numbers"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1.5 text-xs font-semibold text-[#128C7E] hover:bg-[#25D366]/20 transition cursor-pointer"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
                      </svg>
                      Owner WA
                    </button>

                    <AdminButton
                      variant="ghost"
                      disabled={busy === `receipt-${row.id}`}
                      onClick={() => downloadReceipt(row)}
                      className="text-xs"
                    >
                      {busy === `receipt-${row.id}` ? '…' : 'Receipt (PDF)'}
                    </AdminButton>

                    {/* Tax Invoice button (available once confirmed) */}
                    {row.invoiceNo && (
                      <AdminButton
                        variant="ghost"
                        disabled={busy === `dl-${row.id}`}
                        onClick={() => downloadInvoice(row)}
                        className="text-xs font-semibold text-stone-900 border border-stone-300"
                      >
                        {busy === `dl-${row.id}` ? '…' : 'Tax Invoice'}
                      </AdminButton>
                    )}

                    {row.invoiceNo && (
                      <AdminButton
                        variant="ghost"
                        disabled={busy === `email-${row.id}`}
                        onClick={() => resendEmail(row)}
                        className="text-xs"
                      >
                        {busy === `email-${row.id}` ? '…' : 'Email Invoice'}
                      </AdminButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-stone-200/60 pt-3 text-xs text-ink-faint">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-1">
                <AdminButton variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </AdminButton>
                <AdminButton variant="ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </AdminButton>
              </div>
            </div>
          )}
        </AdminPanel>
      </AdminScrollBody>

      {/* Action / Remarks Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-6">
            <h3 className="font-bold text-stone-900 text-base mb-2">
              {actionModal.action === 'confirm'
                ? 'Confirm Wholesale Order'
                : actionModal.action === 'reject'
                ? 'Cancel Order with Reason'
                : 'Enter Dispatch & Courier Details'}
            </h3>

            {actionModal.action === 'confirm' && (
              <p className="text-xs text-stone-600 mb-4">
                Confirming this order will allocate an official <strong>Tax Invoice Number</strong>, generate the GST PDF, and send an official Order Confirmation email to the customer.
              </p>
            )}

            {actionModal.action === 'reject' && (
              <div className="space-y-3 mb-4 text-xs">
                <p className="text-stone-600">
                  Select a predefined reason. This will be included in the cancellation email sent to the customer:
                </p>
                <select
                  value={selectedRemark}
                  onChange={(e) => setSelectedRemark(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs text-stone-900 outline-none"
                >
                  {PREDEFINED_REMARKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                {selectedRemark === 'Other / Custom reason' && (
                  <div>
                    <div className="flex justify-between items-center mb-1 text-[10px] text-stone-400">
                      <span>Reason description</span>
                      <span>Min 5, Max 250 chars</span>
                    </div>
                    <textarea
                      rows={3}
                      minLength={5}
                      maxLength={250}
                      placeholder="Type custom cancellation note (5 to 250 characters)..."
                      value={customRemark}
                      onChange={(e) => setCustomRemark(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 p-2 text-xs text-stone-900 outline-none focus:border-stone-900"
                    />
                  </div>
                )}
              </div>
            )}

            {actionModal.action === 'dispatch' && (
              <div className="space-y-3 mb-4 text-xs">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-stone-600 font-medium">
                      Courier Service <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-stone-400">Min 2, Max 50 chars</span>
                  </div>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={50}
                    value={courierName}
                    onChange={(e) => {
                      setCourierName(e.target.value)
                      if (dispatchErrors.courier) setDispatchErrors((prev) => ({ ...prev, courier: undefined }))
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-xs outline-none transition ${
                      dispatchErrors.courier
                        ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                        : 'border-stone-200 focus:border-stone-900'
                    }`}
                    placeholder="e.g. DTDC, Professional Couriers, Delhivery"
                  />
                  {dispatchErrors.courier && (
                    <p className="mt-1 text-[11px] text-red-600">{dispatchErrors.courier}</p>
                  )}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-stone-600 font-medium">
                      Tracking Number / AWB <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-stone-400">Min 4, Max 40 chars</span>
                  </div>
                  <input
                    type="text"
                    minLength={4}
                    maxLength={40}
                    value={trackingNumber}
                    onChange={(e) => {
                      setTrackingNumber(e.target.value)
                      if (dispatchErrors.tracking) setDispatchErrors((prev) => ({ ...prev, tracking: undefined }))
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-xs font-mono outline-none transition ${
                      dispatchErrors.tracking
                        ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                        : 'border-stone-200 focus:border-stone-900'
                    }`}
                    placeholder="e.g. D12345678"
                  />
                  {dispatchErrors.tracking && (
                    <p className="mt-1 text-[11px] text-red-600">{dispatchErrors.tracking}</p>
                  )}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-stone-600 font-medium">Tracking URL (Optional)</label>
                    <span className="text-[10px] text-stone-400">Max 300 chars</span>
                  </div>
                  <input
                    type="url"
                    maxLength={300}
                    value={trackingUrl}
                    onChange={(e) => {
                      setTrackingUrl(e.target.value)
                      if (dispatchErrors.url) setDispatchErrors((prev) => ({ ...prev, url: undefined }))
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-xs outline-none transition ${
                      dispatchErrors.url
                        ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                        : 'border-stone-200 focus:border-stone-900'
                    }`}
                    placeholder="https://track.dtdc.com/..."
                  />
                  {dispatchErrors.url && (
                    <p className="mt-1 text-[11px] text-red-600">{dispatchErrors.url}</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <AdminButton variant="ghost" onClick={() => setActionModal(null)}>
                Cancel
              </AdminButton>
              <AdminButton
                variant="primary"
                disabled={busy === 'action-modal'}
                onClick={submitActionModal}
                className={actionModal.action === 'reject' ? 'bg-rose-700 hover:bg-rose-800' : ''}
              >
                {busy === 'action-modal'
                  ? 'Saving…'
                  : actionModal.action === 'confirm'
                  ? 'Yes, Confirm Order'
                  : actionModal.action === 'reject'
                  ? 'Send Cancellation'
                  : 'Save & Notify Customer'}
              </AdminButton>
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-2xl w-full bg-white rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div>
                <h3 className="font-bold text-stone-900 text-base">
                  {selectedOrder ? `Order ${selectedOrder.orderNo}` : 'Order Details'}
                </h3>
                {selectedOrder?.invoiceNo && (
                  <p className="text-xs text-stone-500 font-mono">Invoice: {selectedOrder.invoiceNo}</p>
                )}
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-sm">
              {modalLoading || !selectedOrder ? (
                <div className="py-12 text-center text-xs text-stone-500">Loading details…</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-4 bg-stone-50 p-4 rounded-xl border border-stone-100 text-xs">
                    <div>
                      <span className="text-stone-400 block">Customer</span>
                      <span className="font-bold text-stone-900 block">{selectedOrder.customer.name}</span>
                      {selectedOrder.customer.businessName && <span>{selectedOrder.customer.businessName}<br /></span>}
                      <span>Phone: {selectedOrder.customer.phone}</span><br />
                      <span>Email: {selectedOrder.customer.email}</span>
                    </div>
                    <div>
                      <span className="text-stone-400 block">Delivery Address</span>
                      <span>{selectedOrder.customer.address}</span><br />
                      <span>{selectedOrder.customer.city}, {selectedOrder.customer.state} - {selectedOrder.customer.pincode}</span><br />
                      {selectedOrder.customer.gstin && <span className="font-mono">GSTIN: {selectedOrder.customer.gstin}</span>}
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold text-xs uppercase tracking-wider text-stone-500 mb-2">Line Items</h4>
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-stone-200 text-stone-400 font-semibold">
                          <th className="pb-2">Description</th>
                          <th className="pb-2 text-center">HSN</th>
                          <th className="pb-2 text-center">Qty</th>
                          <th className="pb-2 text-right">Rate</th>
                          <th className="pb-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {selectedOrder.lines.map((l, i) => (
                          <tr key={i}>
                            <td className="py-2">
                              <span className="font-medium text-stone-900">{l.name}</span>
                              <span className="block text-[10px] text-stone-400 font-mono">SKU: {l.sku}</span>
                            </td>
                            <td className="py-2 text-center font-mono">{l.hsn}</td>
                            <td className="py-2 text-center">
                              {l.quantity} {l.bundlePieces > 1 ? `bundles (${l.totalPieces} pcs)` : 'pcs'}
                            </td>
                            <td className="py-2 text-right font-mono">{formatPrice(l.unitPrice)}</td>
                            <td className="py-2 text-right font-mono font-medium">{formatPrice(l.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="border-t border-stone-200 pt-3 flex flex-col items-end gap-1 text-xs">
                    <div className="flex justify-between w-48 text-stone-600">
                      <span>Subtotal:</span>
                      <span>{formatPrice(selectedOrder.subtotal)}</span>
                    </div>
                    {!selectedOrder.isInterState ? (
                      <>
                        <div className="flex justify-between w-48 text-stone-500">
                          <span>CGST (2.5%):</span>
                          <span>{formatPrice(selectedOrder.cgstAmount)}</span>
                        </div>
                        <div className="flex justify-between w-48 text-stone-500">
                          <span>SGST (2.5%):</span>
                          <span>{formatPrice(selectedOrder.sgstAmount)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between w-48 text-stone-500">
                        <span>IGST (5.0%):</span>
                        <span>{formatPrice(selectedOrder.igstAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between w-48 font-bold text-stone-900 text-sm border-t border-stone-200 pt-1">
                      <span>Grand Total:</span>
                      <span className="text-emerald-700">{formatPrice(selectedOrder.grandTotal)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-4 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2">
              <AdminButton variant="ghost" onClick={() => setModalOpen(false)}>
                Close
              </AdminButton>
              {selectedOrder && (
                <>
                  <AdminButton
                    variant="ghost"
                    onClick={() => downloadReceipt({ id: selectedOrder.id, orderNo: selectedOrder.orderNo })}
                  >
                    Payment Receipt (PDF)
                  </AdminButton>
                  {selectedOrder.invoiceNo && (
                    <AdminButton
                      variant="primary"
                      onClick={() => downloadInvoice({ id: selectedOrder.id, invoiceNo: selectedOrder.invoiceNo })}
                    >
                      Tax Invoice (PDF)
                    </AdminButton>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
