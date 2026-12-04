import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BreadcrumbBar } from '@/components/layout/BreadcrumbBar'
import { Button } from '@/components/ui/Button'
import { useAccess } from '@/context/AccessContext'
import {
  cancelRazorpayOrder,
  createRazorpayOrder,
  downloadMyQuotationPdf,
  fetchMyQuotations,
  verifyPayment,
  type CustomerQuotation,
  type QuoteStatus,
} from '@/lib/api'
import { formatPrice } from '@/lib/data'
import { openRazorpayCheckout } from '@/lib/razorpay'

const STATUS_BADGE: Record<QuoteStatus, { label: string; className: string }> = {
  requested: {
    label: 'Waiting for reply',
    className: 'bg-amber-50 text-amber-900 ring-amber-200/80',
  },
  quoted: {
    label: 'Quote ready',
    className: 'bg-emerald-50 text-emerald-900 ring-emerald-200/80',
  },
  offered: {
    label: 'Discount offer ready',
    className: 'bg-amber-50 text-amber-900 ring-amber-200/80',
  },
  declined: {
    label: 'Declined',
    className: 'bg-rose-50 text-rose-900 ring-rose-200/80',
  },
  converted: {
    label: 'Paid',
    className: 'bg-stone-100 text-stone-800 ring-stone-200/80',
  },
}

function formatWhen(value?: string) {
  if (!value) return ''
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function QuoteProgress({ status }: { status: QuoteStatus }) {
  const steps =
    status === 'declined'
      ? [
          { key: 'requested', label: 'Requested' },
          { key: 'declined', label: 'Declined' },
        ]
      : [
          { key: 'requested', label: 'Requested' },
          { key: 'replied', label: status === 'offered' ? 'Offer received' : 'Quote received' },
          { key: 'converted', label: 'Paid' },
        ]

  const activeIndex =
    status === 'requested'
      ? 0
      : status === 'declined'
        ? 1
        : status === 'converted'
          ? 2
          : 1

  return (
    <ol className="mt-4 flex items-center gap-0">
      {steps.map((step, index) => {
        const done = index < activeIndex
        const current = index === activeIndex
        return (
          <li key={step.key} className="flex min-w-0 flex-1 items-center">
            <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold ring-1 ring-inset ${
                  done || current
                    ? status === 'declined' && current
                      ? 'bg-rose-600 text-white ring-rose-600'
                      : 'bg-emerald-700 text-white ring-emerald-700'
                    : 'bg-white text-stone-400 ring-stone-200'
                }`}
              >
                {done ? '✓' : index + 1}
              </span>
              <span
                className={`max-w-[5.5rem] text-[10px] font-medium leading-tight sm:max-w-none sm:text-[11px] ${
                  done || current ? 'text-stone-800' : 'text-stone-400'
                }`}
              >
                {step.label}
              </span>
            </div>
            {index < steps.length - 1 && (
              <div
                className={`mx-1 mb-5 h-0.5 flex-1 rounded-full sm:mx-2 ${
                  index < activeIndex ? 'bg-emerald-600' : 'bg-stone-200'
                }`}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function EnquiriesPage() {
  const { session, pricesVisible } = useAccess()
  const navigate = useNavigate()
  const [rows, setRows] = useState<CustomerQuotation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = () => {
    setLoading(true)
    setError('')
    void fetchMyQuotations()
      .then(setRows)
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : 'Unable to load enquiries.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  const convertToOrder = async (quote: CustomerQuotation) => {
    if (!session?.email || !session.phone) {
      setError('Complete your profile contact details before converting to an order.')
      return
    }
    setBusyId(quote.id)
    setError('')
    let initiatedOrderId: string | null = null
    try {
      const initRes = await createRazorpayOrder({
        customer: {
          name: session.contactName || session.businessName || 'Retailer',
          businessName: session.businessName,
          email: session.email,
          phone: session.phone,
          address: 'As per profile / to confirm on call',
          city: session.city || 'Hyderabad',
          state: 'Telangana',
          pincode: '500001',
        },
        lines: [],
        quotationId: quote.id,
        note: quote.customerNote || undefined,
      })
      initiatedOrderId = initRes.orderId
      const paymentRes = await openRazorpayCheckout({
        keyId: initRes.keyId,
        amount: initRes.amount,
        currency: initRes.currency,
        orderNo: initRes.orderNo,
        razorpayOrderId: initRes.razorpayOrderId,
        customer: {
          name: session.contactName || session.businessName || 'Retailer',
          email: session.email,
          phone: session.phone,
        },
      })
      const verifyRes = await verifyPayment({
        orderId: initRes.orderId,
        razorpayOrderId: paymentRes.razorpay_order_id,
        razorpayPaymentId: paymentRes.razorpay_payment_id,
        razorpaySignature: paymentRes.razorpay_signature,
      })
      navigate(`/order-success/${verifyRes.orderId}`)
    } catch (err) {
      if (initiatedOrderId) {
        void cancelRazorpayOrder(initiatedOrderId).catch(() => {})
      }
      setError(err instanceof Error ? err.message : 'Payment could not be completed.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="bg-[#faf8f5] min-h-screen pb-20">
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        <BreadcrumbBar items={[{ label: 'Home', href: '/' }, { label: 'My Enquiries' }]} />

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-serif text-2xl font-bold text-stone-900 sm:text-3xl">My Enquiries</h1>
            <p className="mt-1 text-sm text-stone-600">
              Each card is one quotation request. Watch the steps, then pay when a quote or offer is
              ready.
            </p>
          </div>
          <div className="flex gap-2">
            <Button to="/cart" variant="ghost">
              Back to cart
            </Button>
            <Button onClick={load} variant="ghost">
              Refresh
            </Button>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-rose-700">{error}</p>}

        {loading ? (
          <p className="mt-10 text-sm text-stone-500">Loading enquiries…</p>
        ) : rows.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-white/70 p-10 text-center">
            <p className="text-stone-600">No quotation requests yet.</p>
            <Button to="/cart" className="mt-4">
              Go to cart
            </Button>
          </div>
        ) : (
          <ul className="mt-8 space-y-4">
            {rows.map((row) => {
              const status = row.status || 'quoted'
              const badge = STATUS_BADGE[status]
              const canConvert =
                pricesVisible && (status === 'quoted' || status === 'offered') && !row.orderId
              const nextHint =
                status === 'requested'
                  ? 'Our team is reviewing your request.'
                  : status === 'quoted' || status === 'offered'
                    ? 'You can download the PDF or convert this quote to a paid order.'
                    : status === 'declined'
                      ? 'This request was declined. Contact us on WhatsApp if you need help.'
                      : row.orderNo
                        ? `Paid as order ${row.orderNo}.`
                        : 'This quote was converted to an order.'

              return (
                <li
                  key={row.id}
                  className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-stone-900">{row.quoteNo}</p>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-stone-500">
                        Requested {formatWhen(row.createdAt)}
                        {row.repliedAt ? ` · Last update ${formatWhen(row.repliedAt)}` : ''}
                      </p>
                    </div>
                    {pricesVisible && (
                      <p className="text-lg font-semibold tabular-nums text-emerald-800">
                        {formatPrice(row.grandTotal)}
                      </p>
                    )}
                  </div>

                  <QuoteProgress status={status} />
                  <p className="mt-3 text-sm text-stone-600">{nextHint}</p>

                  {row.customerNote && (
                    <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-700">
                      Your note · {row.customerNote}
                    </p>
                  )}
                  {row.offerNote && (
                    <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Offer · {row.offerNote}
                    </p>
                  )}
                  {row.declineReason && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                      {row.declineReason}
                    </p>
                  )}

                  <ul className="mt-4 space-y-1.5 text-sm text-stone-700">
                    {row.lines.slice(0, 6).map((line, index) => {
                      const original = line.originalUnitPrice ?? line.unitPrice
                      const discounted = original > line.unitPrice
                      return (
                        <li key={`${line.sku}-${index}`} className="flex justify-between gap-3">
                          <span>
                            {line.name}
                            {line.sku ? <span className="text-stone-400"> · {line.sku}</span> : null}
                            {discounted && (
                              <span className="mt-0.5 block text-[11px] text-amber-800">
                                Was {formatPrice(original)} → now {formatPrice(line.unitPrice)} · saved{' '}
                                {formatPrice(original - line.unitPrice)} per piece
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-right text-xs text-stone-500">
                            {line.quantity} × {formatPrice(line.unitPrice)}
                            {discounted && (
                              <span className="mt-0.5 block text-amber-800">
                                Discount on this item{' '}
                                {formatPrice((original - line.unitPrice) * line.quantity)}
                              </span>
                            )}
                          </span>
                        </li>
                      )
                    })}
                    {row.lines.length > 6 && (
                      <li className="text-xs text-stone-400">+{row.lines.length - 6} more items</li>
                    )}
                  </ul>

                  {(row.totalSaved ?? 0) > 0 && (
                    <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-3 text-sm text-amber-950">
                      <p className="font-semibold">Discount breakdown</p>
                      <ul className="mt-2 space-y-1 text-xs sm:text-sm">
                        <li className="flex justify-between gap-3">
                          <span>Original quote total</span>
                          <span>{formatPrice(row.originalGrandTotal ?? row.grandTotal)}</span>
                        </li>
                        <li className="flex justify-between gap-3">
                          <span>Discounted total</span>
                          <span className="font-semibold">{formatPrice(row.grandTotal)}</span>
                        </li>
                        <li className="flex justify-between gap-3 font-semibold text-emerald-800">
                          <span>You saved</span>
                          <span>{formatPrice(row.totalSaved || 0)}</span>
                        </li>
                      </ul>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {row.hasPdf && (status === 'quoted' || status === 'offered' || status === 'converted') && (
                      <Button
                        variant="ghost"
                        disabled={busyId === row.id}
                        onClick={() => void downloadMyQuotationPdf(row.id, row.quoteNo)}
                      >
                        Download PDF
                      </Button>
                    )}
                    {canConvert && (
                      <Button disabled={busyId === row.id} onClick={() => void convertToOrder(row)}>
                        {busyId === row.id ? 'Opening payment…' : 'Convert to Order'}
                      </Button>
                    )}
                    {row.orderId && (
                      <Link
                        to={`/orders?orderNo=${encodeURIComponent(row.orderNo || '')}`}
                        className="inline-flex items-center rounded-full border border-ink/10 px-4 py-2 text-sm text-ink-muted hover:bg-ink/[0.04]"
                      >
                        View order {row.orderNo}
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
