import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BreadcrumbBar } from '@/components/layout/BreadcrumbBar'
import { Button } from '@/components/ui/Button'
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
    <div className="bg-[#faf8f5] min-h-screen pb-20">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6">
        <BreadcrumbBar
          items={[
            { label: 'Home', href: '/' },
            { label: 'My Orders' },
          ]}
        />

        {/* Page Header */}
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
              Track Your Wholesale Orders
            </h1>
            <p className="text-sm text-stone-600 mt-1">
              Check real-time fulfillment progress, dispatch status, and download payment receipts.
            </p>
          </div>
          <Link to="/cart">
            <Button variant="ghost">Go to Cart</Button>
          </Link>
        </div>

        {/* Search Bar for Guest / Phone Lookup */}
        <div className="bg-white border border-stone-200/80 rounded-2xl p-5 mt-6 shadow-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void performSearch()
            }}
            className="flex flex-col sm:flex-row gap-3 items-end"
          >
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-stone-600 uppercase tracking-wider mb-1.5">
                Mobile Number
              </label>
              <input
                type="tel"
                maxLength={15}
                placeholder="e.g. 9876543210"
                value={phoneSearch}
                onChange={(e) => setPhoneSearch(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50/50 px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-stone-900 focus:bg-white transition"
              />
            </div>
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-stone-600 uppercase tracking-wider mb-1.5">
                Order Number (Optional)
              </label>
              <input
                type="text"
                maxLength={20}
                placeholder="e.g. ORD-2611-0002"
                value={orderNoSearch}
                onChange={(e) => setOrderNoSearch(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-stone-200 bg-stone-50/50 px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-stone-900 focus:bg-white transition font-mono uppercase"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-stone-900 text-white font-medium text-sm hover:bg-stone-800 transition disabled:opacity-60 cursor-pointer shadow-xs shrink-0"
            >
              {loading ? 'Searching…' : 'Track Orders'}
            </button>
          </form>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-600">
            {error}
          </div>
        )}

        {/* Orders Listing */}
        {orders.length > 0 && (
          <div className="mt-8 space-y-6">
            {orders.map((order) => {
              const statusSteps = [
                { key: 'paid', label: 'Payment Received' },
                { key: 'confirmed', label: 'Order Confirmed' },
                { key: 'processing', label: 'Processing & Packing' },
                { key: 'dispatched', label: 'Dispatched / In Transit' },
                { key: 'completed', label: 'Delivered' },
              ]

              const isCancelled = order.status === 'cancelled'
              const currentStepIdx = isCancelled
                ? -1
                : statusSteps.findIndex((s) => s.key === order.status)

              return (
                <div
                  key={order.id}
                  className="bg-white border border-stone-200/90 rounded-2xl shadow-xs overflow-hidden"
                >
                  {/* Top Bar */}
                  <div className="p-5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3 bg-stone-50/60">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-stone-900 text-base">
                          {order.orderNo}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${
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
                          {order.status === 'paid' ? 'Under Review' : order.status}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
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

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDownloadReceipt(order)}
                        disabled={downloadingId === order.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-stone-700 bg-white hover:bg-stone-50 transition cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        {downloadingId === order.id ? 'Preparing...' : 'Payment Receipt (PDF)'}
                      </button>
                    </div>
                  </div>

                  {/* Progress Tracker Stepper */}
                  <div className="p-5 sm:p-6 border-b border-stone-100">
                    <p className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-4">
                      Fulfillment Progress
                    </p>

                    {isCancelled ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 text-xs text-rose-700">
                        <strong className="block text-sm font-semibold mb-1">Order Cancelled</strong>
                        {order.statusRemarks ? (
                          <p>Reason: {order.statusRemarks}</p>
                        ) : (
                          <p>This order was not confirmed. Any online payment will be refunded to your source account.</p>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 relative">
                        {statusSteps.map((step, idx) => {
                          const isDone = currentStepIdx >= idx
                          const isCurrent = currentStepIdx === idx
                          return (
                            <div key={step.key} className="flex flex-col items-center text-center">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                  isDone
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-stone-100 text-stone-400 border border-stone-200'
                                } ${isCurrent ? 'ring-4 ring-emerald-100' : ''}`}
                              >
                                {isDone ? '✓' : idx + 1}
                              </div>
                              <span
                                className={`text-[11px] font-medium mt-2 leading-tight ${
                                  isDone ? 'text-stone-900 font-semibold' : 'text-stone-400'
                                }`}
                              >
                                {step.label}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Dispatch Tracking Info */}
                    {order.dispatchDetails?.trackingNumber && (
                      <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold block">Consignment Dispatched</span>
                          <span>
                            Courier: <strong>{order.dispatchDetails.courierName || 'Standard Express'}</strong> · AWB/Tracking:{' '}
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
                            Live Tracking →
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Line Items & Total */}
                  <div className="p-5 sm:p-6 bg-stone-50/30">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-3">
                      Order Items ({order.lines.length})
                    </h4>
                    <div className="divide-y divide-stone-100">
                      {order.lines.map((item, idx) => (
                        <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-medium text-stone-900">{item.name}</span>
                            <span className="block text-[11px] text-stone-400">
                              Qty: {item.quantity}{' '}
                              {item.bundlePieces > 1 ? `bundles (${item.totalPieces} pcs)` : 'pcs'}
                            </span>
                          </div>
                          <span className="font-mono font-medium text-stone-900">
                            {formatPrice(item.amount)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 pt-3 border-t border-stone-200 flex justify-between items-center text-sm">
                      <span className="text-stone-600 font-medium">Total Paid (incl. GST):</span>
                      <span className="font-bold text-stone-900 font-mono text-base">
                        {formatPrice(order.grandTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
