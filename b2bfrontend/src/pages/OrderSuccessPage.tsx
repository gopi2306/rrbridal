import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BreadcrumbBar } from '@/components/layout/BreadcrumbBar'
import { Button } from '@/components/ui/Button'
import { downloadReceiptPdf, fetchOrder, type OrderDetail } from '@/lib/api'
import { formatPrice } from '@/lib/data'
import { getEnabledWhatsAppNumbers } from '@/lib/site-contact'
import { buildWhatsAppUrl } from '@/lib/whatsapp'

export function OrderSuccessPage() {
  const { orderId } = useParams<{ orderId: string }>()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false)
  const [selectedWhatsApp, setSelectedWhatsApp] = useState('')

  useEffect(() => {
    if (!orderId) return
    setLoading(true)
    fetchOrder(orderId)
      .then((data) => {
        setOrder(data)
        // Automatically pop up WhatsApp confirmation modal for the customer
        setShowWhatsAppModal(true)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load order details.')
      })
      .finally(() => setLoading(false))
  }, [orderId])

  const adminNumbers = getEnabledWhatsAppNumbers()
  const primaryAdmin = selectedWhatsApp
    ? adminNumbers.find((n) => n.number === selectedWhatsApp) || adminNumbers[0]
    : adminNumbers[0]

  const handleDownloadReceipt = async () => {
    if (!order) return
    setDownloading(true)
    try {
      await downloadReceiptPdf(order.id, order.orderNo)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to download payment receipt PDF.')
    } finally {
      setDownloading(false)
    }
  }

  const getCustomerConfirmationMessage = (orderData: OrderDetail) => {
    return [
      `Hello Bilal Textiles, I have placed and paid for an order:`,
      ``,
      `📋 *Order Ref:* ${orderData.orderNo}`,
      `👤 *Customer:* ${orderData.customer.name} (${orderData.customer.phone})`,
      orderData.customer.businessName ? `🏢 *Business:* ${orderData.customer.businessName}` : '',
      `📍 *Delivery City:* ${orderData.customer.city}, ${orderData.customer.state}`,
      `💳 *Paid Amount:* ${formatPrice(orderData.grandTotal)} (Razorpay: ${orderData.payment.paymentId || 'Online'})`,
      ``,
      `📦 *Items (${orderData.lines.length}):*`,
      ...orderData.lines.map((l) => ` • ${l.name} - ${l.quantity} ${l.bundlePieces > 1 ? 'bundles' : 'pcs'}`),
      ``,
      `Please confirm my order and share dispatch updates. Thank you!`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  const handleShareToWhatsApp = (targetNumber?: string) => {
    if (!order) return
    const msg = getCustomerConfirmationMessage(order)
    const numberToSend = targetNumber || primaryAdmin?.number
    const url = buildWhatsAppUrl(msg, numberToSend)
    window.open(url, '_blank', 'noopener,noreferrer')
    setShowWhatsAppModal(false)
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block w-8 h-8 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin mb-4" />
          <p className="text-stone-600 text-sm">Loading order details...</p>
        </div>
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center bg-white p-8 rounded-2xl border border-stone-200 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-stone-900 mb-2">Order Not Found</h2>
          <p className="text-sm text-stone-600 mb-6">{error || 'Could not find the requested order.'}</p>
          <Link to="/">
            <Button variant="primary">Return to Storefront</Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-[#faf8f5] min-h-screen pb-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6">
        <BreadcrumbBar
          items={[
            { label: 'Home', href: '/' },
            { label: 'Cart', href: '/cart' },
            { label: 'Order Confirmed' },
          ]}
        />

        {/* Success Hero */}
        <div className="bg-white border border-stone-200/80 rounded-2xl p-6 sm:p-8 mt-6 shadow-xs text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <span className="text-xs font-semibold tracking-wider uppercase text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            Payment Successful
          </span>

          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 mt-3 font-serif">
            Thank you for your order!
          </h1>
          <p className="text-stone-600 text-sm mt-2 max-w-lg mx-auto">
            Your payment was processed securely. Your order is under review. An official <strong>order confirmation</strong> will be sent to{' '}
            <span className="text-stone-900 font-medium">{order.customer.email}</span> once our team confirms stock & availability.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              onClick={handleDownloadReceipt}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 text-white font-medium text-sm hover:bg-stone-800 transition disabled:opacity-60 cursor-pointer shadow-xs"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {downloading ? 'Preparing Receipt...' : 'Download Payment Receipt (PDF)'}
            </button>
            <button
              onClick={() => handleShareToWhatsApp()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#25D366] text-white font-medium text-sm hover:bg-[#20ba5a] transition cursor-pointer shadow-xs"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
              </svg>
              Send Confirmation on WhatsApp
            </button>
            <Link to="/orders">
              <Button variant="primary">View My Orders</Button>
            </Link>
            <Link to="/">
              <Button variant="ghost">Continue Shopping</Button>
            </Link>
          </div>
        </div>

        {/* Order & Billing Details */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
          {/* Key Identifiers */}
          <div className="bg-white border border-stone-200/80 rounded-2xl p-6 shadow-xs">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-stone-500 mb-4">
              Order Reference
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-stone-500 text-xs block">Order No:</span>
                <span className="font-bold text-stone-900 font-mono">{order.orderNo}</span>
              </div>
              <div>
                <span className="text-stone-500 text-xs block">Order Status:</span>
                <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 mt-0.5">
                  Under Admin Review
                </span>
              </div>
              <div>
                <span className="text-stone-500 text-xs block">Payment Ref:</span>
                <span className="text-stone-700 font-mono text-xs break-all">{order.payment.paymentId || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 text-xs block">Date:</span>
                <span className="text-stone-800 text-xs">
                  {new Date(order.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Delivery Address */}
          <div className="bg-white border border-stone-200/80 rounded-2xl p-6 shadow-xs">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-stone-500 mb-4">
              Delivery Destination
            </h3>
            <div className="text-sm space-y-1 text-stone-700">
              <p className="font-bold text-stone-900">{order.customer.name}</p>
              {order.customer.businessName && <p className="text-xs text-stone-500">{order.customer.businessName}</p>}
              <p>{order.customer.address}</p>
              <p>
                {order.customer.city}, {order.customer.state} - {order.customer.pincode}
              </p>
              <p className="pt-2 text-xs text-stone-500">Phone: {order.customer.phone}</p>
              {order.customer.gstin && <p className="text-xs font-mono text-stone-500">GSTIN: {order.customer.gstin}</p>}
            </div>
          </div>

          {/* Payment Summary */}
          <div className="bg-white border border-stone-200/80 rounded-2xl p-6 shadow-xs">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-stone-500 mb-4">
              Payment Breakdown
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>{formatPrice(order.subtotal)}</span>
              </div>
              {!order.isInterState ? (
                <>
                  <div className="flex justify-between text-stone-500 text-xs">
                    <span>CGST (2.5%)</span>
                    <span>{formatPrice(order.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-stone-500 text-xs">
                    <span>SGST (2.5%)</span>
                    <span>{formatPrice(order.sgstAmount)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-stone-500 text-xs">
                  <span>IGST (5.0%)</span>
                  <span>{formatPrice(order.igstAmount)}</span>
                </div>
              )}
              <div className="border-t border-stone-200 pt-2 flex justify-between font-bold text-stone-900 text-base">
                <span>Total Paid</span>
                <span className="text-emerald-700">{formatPrice(order.grandTotal)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Ordered Items Table */}
        <div className="bg-white border border-stone-200/80 rounded-2xl p-6 mt-6 shadow-xs">
          <h3 className="text-sm font-bold text-stone-900 mb-4">Ordered Items ({order.lines.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500 uppercase tracking-wider">
                  <th className="pb-3">Item</th>
                  <th className="pb-3 text-center">HSN</th>
                  <th className="pb-3 text-center">Qty</th>
                  <th className="pb-3 text-right">Rate</th>
                  <th className="pb-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {order.lines.map((line, idx) => (
                  <tr key={idx} className="hover:bg-stone-50/50">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-stone-900">{line.name}</p>
                      <p className="text-xs font-mono text-stone-400">SKU: {line.sku}</p>
                    </td>
                    <td className="py-3 text-center text-xs font-mono text-stone-500">{line.hsn || '6204'}</td>
                    <td className="py-3 text-center">
                      <span className="font-semibold text-stone-900">{line.quantity}</span>
                      <span className="text-xs text-stone-500 block">
                        {line.bundlePieces > 1 ? `${line.totalPieces} pcs` : 'pieces'}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono text-stone-700">{formatPrice(line.unitPrice)}</td>
                    <td className="py-3 text-right font-mono font-semibold text-stone-900">
                      {formatPrice(line.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Customer WhatsApp Confirmation Modal */}
      {showWhatsAppModal && order && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl p-6 sm:p-7 relative border border-stone-100">
            <button
              onClick={() => setShowWhatsAppModal(false)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-700 p-1.5 rounded-full hover:bg-stone-100 transition cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>

            <div className="text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-[#25D366] flex items-center justify-center mx-auto mb-3 shadow-xs">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
                </svg>
              </div>

              <h2 className="text-xl font-bold text-stone-900 font-serif">
                Send Confirmation to Owner
              </h2>
              <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                Send your order details to <strong>Bilal Textiles</strong> on WhatsApp to expedite stock verification, packaging, and dispatch.
              </p>
            </div>

            {/* Order Snippet Box */}
            <div className="mt-4 rounded-2xl bg-stone-50 border border-stone-200/80 p-4 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-stone-500">Order Ref:</span>
                <span className="font-mono font-bold text-stone-900">{order.orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Amount Paid:</span>
                <span className="font-bold text-emerald-700">{formatPrice(order.grandTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Items:</span>
                <span className="text-stone-800">{order.lines.length} item(s)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Payment ID:</span>
                <span className="font-mono text-stone-700">{order.payment.paymentId || 'Online'}</span>
              </div>
            </div>

            {/* If multiple admin numbers are configured, allow selecting */}
            {adminNumbers.length > 1 && (
              <div className="mt-4">
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Send to:
                </label>
                <select
                  value={selectedWhatsApp || primaryAdmin?.number}
                  onChange={(e) => setSelectedWhatsApp(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-white p-2.5 text-xs text-stone-900 outline-none"
                >
                  {adminNumbers.map((n) => (
                    <option key={n.id} value={n.number}>
                      {n.label} ({n.number})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Modal Actions */}
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => handleShareToWhatsApp()}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366] text-white font-semibold text-sm hover:bg-[#20ba5a] transition shadow-xs cursor-pointer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.123.558 4.117 1.532 5.84L0 24l6.324-1.658A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.82a9.78 9.78 0 01-4.99-1.37l-.358-.213-3.75.982 1.001-3.648-.233-.374A9.782 9.782 0 012.18 12C2.18 6.57 6.57 2.18 12 2.18S21.82 6.57 21.82 12 17.43 21.82 12 21.82z" />
                </svg>
                Open WhatsApp & Send Confirmation
              </button>

              <button
                type="button"
                onClick={() => setShowWhatsAppModal(false)}
                className="w-full py-2 text-xs font-medium text-stone-500 hover:text-stone-800 transition cursor-pointer text-center"
              >
                I'll do this later
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
