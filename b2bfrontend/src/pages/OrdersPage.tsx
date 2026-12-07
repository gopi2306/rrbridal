import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AccountHeaderAction, AccountPageHeader } from '@/components/layout/AccountPageHeader'
import { useAccess } from '@/context/AccessContext'
import {
  downloadReceiptPdf,
  searchStorefrontOrders,
  type OrderDetail,
} from '@/lib/api'
import { formatPrice } from '@/lib/data'

export function OrdersPage() {
  const { session } = useAccess()
  const [searchParams] = useSearchParams()
  const [orders, setOrders] = useState<OrderDetail[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [phoneSearch, setPhoneSearch] = useState(session?.phone || '')
  const [orderNoSearch, setOrderNoSearch] = useState(searchParams.get('orderNo') || '')
  const [downloadingId, setDownloadingId] = useState('')

  const performSearch = async (phone = phoneSearch, orderNo = orderNoSearch) => {
    if (!phone.trim() && !orderNo.trim() && !session?.email) {
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await searchStorefrontOrders({
        phone: phone.trim() || undefined,
        orderNo: orderNo.trim() || undefined,
        email: !phone.trim() && !orderNo.trim() ? session?.email : undefined,
      })
      setOrders(data)
      if (data.length === 0) {
        setError('No orders found matching your search.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (session?.phone || session?.email || searchParams.get('orderNo')) {
      const initialPhone = session?.phone || ''
      const initialOrderNo = searchParams.get('orderNo') || ''
      void performSearch(initialPhone, initialOrderNo)
    }
  }, [session?.phone, session?.email])

  const handleDownloadReceipt = async (order: OrderDetail) => {
    setDownloadingId(order.id)
    try {
      await downloadReceiptPdf(order.id, order.orderNo)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to download receipt.')
    } finally {
      setDownloadingId('')
    }
  }

  return (
    <div className="pb-16">
      <AccountPageHeader
        eyebrow="Account"
        title="My Orders"
        subtitle="Track fulfillment progress, dispatch status, and download payment receipts."
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'My Orders' }]}
        actions={<AccountHeaderAction to="/cart">Go to cart</AccountHeaderAction>}
      />

      <div className="mx-auto max-w-container-max px-margin-mobile py-8 md:px-margin-desktop md:py-10">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void performSearch()
          }}
          className="rounded-[1.35rem] border border-outline/70 bg-white p-5"
        >
          <div className="flex flex-col items-end gap-3 sm:flex-row">
            <div className="w-full flex-1">
              <label className="label-caps mb-1.5 block text-ink-faint">Mobile number</label>
              <input
                type="tel"
                maxLength={15}
                placeholder="e.g. 9876543210"
                value={phoneSearch}
                onChange={(e) => setPhoneSearch(e.target.value)}
                className="w-full rounded-xl border border-outline bg-canvas-warm/40 px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-brand/50 focus:bg-white focus:ring-2 focus:ring-brand/15"
              />
            </div>
            <div className="w-full flex-1">
              <label className="label-caps mb-1.5 block text-ink-faint">Order number</label>
              <input
                type="text"
                maxLength={20}
                placeholder="e.g. ORD-2611-0002"
                value={orderNoSearch}
                onChange={(e) => setOrderNoSearch(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-outline bg-canvas-warm/40 px-3.5 py-2.5 font-mono text-sm uppercase text-ink outline-none transition focus:border-brand/50 focus:bg-white focus:ring-2 focus:ring-brand/15"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full shrink-0 rounded-full bg-obsidian px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand disabled:opacity-60 sm:w-auto"
            >
              {loading ? 'Searching…' : 'Track orders'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-5 rounded-[1.15rem] border border-outline/70 bg-canvas-warm/40 px-5 py-4 text-center text-sm text-ink-muted">
            {error}
          </div>
        )}

        {orders.length > 0 && (
          <div className="mt-8 space-y-5">
            {orders.map((order) => {
              const statusSteps = [
                { key: 'paid', label: 'Payment received' },
                { key: 'confirmed', label: 'Confirmed' },
                { key: 'processing', label: 'Processing' },
                { key: 'dispatched', label: 'Dispatched' },
                { key: 'completed', label: 'Delivered' },
              ]

              const isCancelled = order.status === 'cancelled'
              const currentStepIdx = isCancelled
                ? -1
                : statusSteps.findIndex((s) => s.key === order.status)

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-[1.35rem] border border-outline/70 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline/50 bg-[linear-gradient(180deg,#f8f6f3_0%,#ffffff_100%)] px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-ink">{order.orderNo}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                            order.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : order.status === 'dispatched'
                                ? 'bg-blue-100 text-blue-800'
                                : order.status === 'confirmed'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : order.status === 'processing'
                                    ? 'bg-purple-100 text-purple-800'
                                    : order.status === 'cancelled'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {order.status === 'paid' ? 'Under review' : order.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-faint">
                        Ordered on{' '}
                        {new Date(order.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>

                    <button
                      onClick={() => handleDownloadReceipt(order)}
                      disabled={downloadingId === order.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-outline px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand disabled:opacity-60"
                    >
                      {downloadingId === order.id ? 'Preparing…' : 'Receipt PDF'}
                    </button>
                  </div>

                  <div className="border-b border-outline/50 px-5 py-5">
                    <p className="label-caps text-ink-faint">Fulfillment progress</p>

                    {isCancelled ? (
                      <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/50 p-4 text-xs text-rose-700">
                        <strong className="mb-1 block text-sm font-semibold">Order cancelled</strong>
                        {order.statusRemarks ? (
                          <p>Reason: {order.statusRemarks}</p>
                        ) : (
                          <p>
                            This order was not confirmed. Any online payment will be refunded to your
                            source account.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="relative mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                        {statusSteps.map((step, idx) => {
                          const isDone = currentStepIdx >= idx
                          const isCurrent = currentStepIdx === idx
                          return (
                            <div key={step.key} className="flex flex-col items-center text-center">
                              <div
                                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all ${
                                  isDone
                                    ? 'bg-brand text-white'
                                    : 'border border-outline bg-white text-ink-faint'
                                } ${isCurrent ? 'ring-4 ring-brand/15' : ''}`}
                              >
                                {isDone ? '✓' : idx + 1}
                              </div>
                              <span
                                className={`mt-2 text-[11px] leading-tight ${
                                  isDone ? 'font-semibold text-ink' : 'text-ink-faint'
                                }`}
                              >
                                {step.label}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {order.dispatchDetails?.trackingNumber && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-900">
                        <div>
                          <span className="block font-semibold">Consignment dispatched</span>
                          <span>
                            Courier:{' '}
                            <strong>{order.dispatchDetails.courierName || 'Standard Express'}</strong> ·
                            AWB:{' '}
                            <strong className="font-mono">{order.dispatchDetails.trackingNumber}</strong>
                          </span>
                        </div>
                        {order.dispatchDetails.trackingUrl && (
                          <a
                            href={order.dispatchDetails.trackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 underline"
                          >
                            Live tracking →
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bg-canvas-warm/30 px-5 py-5">
                    <h4 className="label-caps text-ink-faint">
                      Order items ({order.lines.length})
                    </h4>
                    <div className="mt-3 divide-y divide-outline/50">
                      {order.lines.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between py-2.5 text-xs">
                          <div>
                            <span className="font-medium text-ink">{item.name}</span>
                            <span className="block text-[11px] text-ink-faint">
                              Qty: {item.quantity}{' '}
                              {item.bundlePieces > 1 ? `bundles (${item.totalPieces} pcs)` : 'pcs'}
                            </span>
                          </div>
                          <span className="font-mono font-medium text-ink">{formatPrice(item.amount)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-outline/60 pt-3 text-sm">
                      <span className="font-medium text-ink-muted">Total paid (incl. GST)</span>
                      <span className="font-accent text-xl font-medium text-ink">
                        {formatPrice(order.grandTotal)}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && orders.length === 0 && !error && (
          <div className="mt-8 rounded-[1.35rem] border border-dashed border-outline bg-canvas-warm/40 px-6 py-14 text-center">
            <p className="font-accent text-2xl text-ink">No orders to show yet</p>
            <p className="mt-2 text-sm text-ink-muted">Search by mobile or order number to track a purchase.</p>
            <Link
              to="/collections"
              className="mt-6 inline-flex rounded-full bg-brand px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white hover:bg-brand-dark"
            >
              Browse collections
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
