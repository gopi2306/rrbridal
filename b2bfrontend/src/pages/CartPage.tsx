import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AccountHeaderAction, AccountPageHeader } from '@/components/layout/AccountPageHeader'
import { Button } from '@/components/ui/Button'
import { WhatsAppPickerModal } from '@/components/ui/WhatsAppPickerModal'
import { formatPrice } from '@/lib/data'
import { titleCase } from '@/lib/format'
import { getProductImage } from '@/lib/images'
import {
  cartEnquiryUrl,
  trackWhatsAppEnquiry,
} from '@/lib/whatsapp'
import {
  getEnabledWhatsAppNumbers,
  useSiteContact,
  type WhatsAppNumberOption,
} from '@/lib/site-contact'
import { useAccess } from '@/context/AccessContext'
import { useCatalog } from '@/context/CatalogContext'
import { useShop } from '@/context/ShopContext'
import { QuantityInput } from '@/components/ui/QuantityInput'
import { ProductPrice } from '@/components/ui/ProductPrice'
import { FormField } from '@/components/ui/FormField'
import {
  cancelRazorpayOrder,
  createEnquiryQuotation,
  createRazorpayOrder,
  productPath,
  verifyPayment,
} from '@/lib/api'
import { openRazorpayCheckout } from '@/lib/razorpay'
import {
  cartLineStockError,
  formatBundleBreakdown,
  formatBundleStockOverrunNote,
  formatMinOrderLabel,
  getMaxOrderUnits,
  getMinOrderUnits,
  isBundledProduct,
  orderUnitsToPieces,
  piecesToOrderUnits,
} from '@/lib/quantity'
import { formatYouSave, getLineSave } from '@/lib/pricing'

export function CartPage() {
  const navigate = useNavigate()
  const { profile, getCartProducts, updateCartQty, removeFromCart, removeCartLines, clearCart, notifyOutOfStock } = useShop()
  const { loading: catalogLoading } = useCatalog()
  const { pricesVisible } = useAccess()
  const lines = getCartProducts()

  // Automatically sweep out-of-stock items and notify the user
  useEffect(() => {
    if (catalogLoading || lines.length === 0) return
    const outOfStock = lines.filter(
      ({ product }) =>
        product.stock.total <= 0 ||
        (product.availableBundles != null && product.availableBundles <= 0) ||
        !product.stock.available,
    )
    if (outOfStock.length > 0) {
      const items = outOfStock.map((l) => ({
        id: l.lineKey,
        name: l.colourName ? `${l.product.name} (${l.colourName})` : l.product.name,
        sku: l.product.sku,
      }))
      removeCartLines(items.map((i) => i.id))
      notifyOutOfStock(items)
    }
  }, [catalogLoading, lines, removeCartLines, notifyOutOfStock])
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [paying, setPaying] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [requestModalOpen, setRequestModalOpen] = useState(false)
  const [requestNote, setRequestNote] = useState('')

  const [shippingAddress, setShippingAddress] = useState({
    name: profile?.contactName || profile?.businessName || '',
    businessName: profile?.businessName || '',
    email: profile?.email || '',
    phone: profile?.phone || '',
    address: (profile as any)?.address || '',
    city: profile?.city || '',
    state: (profile as any)?.state || 'Telangana',
    pincode: (profile as any)?.pincode || '',
    gstin: (profile as any)?.gstin || '',
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const updateShippingField = (field: string, value: string) => {
    setShippingAddress((prev) => ({ ...prev, [field]: value }))
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
    if (submitError) {
      setSubmitError('')
    }
  }

  const validateDeliveryInfo = () => {
    const errors: Record<string, string> = {}

    const nameTrim = shippingAddress.name.trim()
    if (!nameTrim) {
      errors.name = 'Contact name is required'
    } else if (nameTrim.length < 2 || nameTrim.length > 60) {
      errors.name = 'Contact name must be between 2 and 60 characters'
    }

    const businessTrim = shippingAddress.businessName.trim()
    if (businessTrim && businessTrim.length > 100) {
      errors.businessName = 'Business name cannot exceed 100 characters'
    }

    const emailTrim = shippingAddress.email.trim()
    if (!emailTrim) {
      errors.email = 'Email is required for invoice PDF'
    } else if (emailTrim.length > 80) {
      errors.email = 'Email cannot exceed 80 characters'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      errors.email = 'Please enter a valid email address'
    }

    const phoneTrim = shippingAddress.phone.trim().replace(/\D/g, '')
    if (!shippingAddress.phone.trim()) {
      errors.phone = 'Mobile phone number is required'
    } else if (phoneTrim.length < 10 || phoneTrim.length > 15) {
      errors.phone = 'Please enter a valid 10-digit mobile number'
    }

    const addressTrim = shippingAddress.address.trim()
    if (!addressTrim) {
      errors.address = 'Delivery street address is required'
    } else if (addressTrim.length < 5 || addressTrim.length > 200) {
      errors.address = 'Street address must be between 5 and 200 characters'
    }

    const cityTrim = shippingAddress.city.trim()
    if (!cityTrim) {
      errors.city = 'City is required'
    } else if (cityTrim.length < 2 || cityTrim.length > 50) {
      errors.city = 'City must be between 2 and 50 characters'
    }

    const stateTrim = shippingAddress.state.trim()
    if (!stateTrim) {
      errors.state = 'State is required'
    } else if (stateTrim.length < 2 || stateTrim.length > 50) {
      errors.state = 'State must be between 2 and 50 characters'
    }

    const pinTrim = shippingAddress.pincode.trim()
    if (!pinTrim) {
      errors.pincode = 'Pincode is required'
    } else if (!/^\d{6}$/.test(pinTrim)) {
      errors.pincode = 'Enter a valid 6-digit pincode'
    }

    const gstinTrim = shippingAddress.gstin.trim()
    if (gstinTrim && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(gstinTrim)) {
      errors.gstin = 'Invalid GSTIN format (e.g. 36AAACG1234F1Z5)'
    }

    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  useEffect(() => {
    if (profile) {
      setShippingAddress((prev) => ({
        ...prev,
        name: prev.name || profile.contactName || profile.businessName || '',
        businessName: prev.businessName || profile.businessName || '',
        email: prev.email || profile.email || '',
        phone: prev.phone || profile.phone || '',
        city: prev.city || profile.city || '',
      }))
    }
  }, [profile])

  const siteContact = useSiteContact()
  const applyGst = siteContact.applyGst ?? true
  const gstRate = applyGst ? Number(siteContact.gstRate ?? 5) : 0

  const subtotal = lines.reduce((sum, { product, quantity }) => sum + (product.price ?? 0) * quantity, 0)
  const gstAmount = applyGst && gstRate > 0 ? Math.round((subtotal * (gstRate / 100) + Number.EPSILON) * 100) / 100 : 0
  const grandTotal = Math.round((subtotal + gstAmount + Number.EPSILON) * 100) / 100
  const totalSave = lines.reduce((sum, { product, quantity }) => sum + getLineSave(product, quantity), 0)
  // One card per product; its colours are rows inside the card.
  const groupByProduct = (group: typeof lines) => {
    const byProduct = new Map<string, typeof lines>()
    for (const line of group) {
      const current = byProduct.get(line.product.id) ?? []
      current.push(line)
      byProduct.set(line.product.id, current)
    }
    return [...byProduct.values()]
  }
  const groups = useMemo(() => {
    const grouped = new Map<string, typeof lines>()
    lines.forEach((line) => {
      const current = grouped.get(line.product.databaseKey) ?? []
      current.push(line)
      grouped.set(line.product.databaseKey, current)
    })
    return [...grouped.values()]
  }, [lines])
  const whatsappLines = useMemo(
    () =>
      lines.map(({ product, quantity, colourName }) => ({
        name: colourName ? `${product.name} - ${colourName}` : product.name,
        quantity,
        price: product.price,
        slug: productPath(product),
        bundlePieces: product.bundlePieces,
      })),
    [lines],
  )
  const stockIssues = useMemo(
    () =>
      lines
        .map(({ product, quantity, lineKey }) => ({
          id: lineKey,
          error: cartLineStockError(quantity, product),
        }))
        .filter((item): item is { id: string; error: string } => Boolean(item.error)),
    [lines],
  )
  const cartBlocked = stockIssues.length > 0
  const stockIssueById = useMemo(
    () => new Map(stockIssues.map((item) => [item.id, item.error])),
    [stockIssues],
  )
  const quotationsEnabled = siteContact.quotationsEnabled !== false
  const minOrderAmount = siteContact.minOrderAmount ?? 0
  const quotationCtaNote = siteContact.quotationCtaNote || ''
  const quoteEligible =
    quotationsEnabled && (minOrderAmount <= 0 || subtotal >= minOrderAmount)

  const submitQuotationRequest = async () => {
    if (!profile || lines.length === 0 || cartBlocked || !quoteEligible) return
    setSubmitting(true)
    setSubmitError('')
    try {
      await createEnquiryQuotation({
        retailer: profile,
        lines: lines.map(({ product, quantity, colourId }) => ({
          databaseKey: product.databaseKey,
          productId: product.productId,
          ...(colourId ? { colourId } : {}),
          quantity,
        })),
        note: requestNote.trim() || note.trim() || undefined,
      })
      setRequestModalOpen(false)
      setRequestNote('')
      navigate('/enquiries')
    } catch (reason) {
      setSubmitError(reason instanceof Error ? reason.message : 'Unable to submit quotation request.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRazorpayPayment = async () => {
    if (cartBlocked || lines.length === 0) return
    if (!validateDeliveryInfo()) {
      return
    }

    setPaying(true)
    setSubmitError('')
    let initiatedOrderId: string | null = null
    try {
      const initRes = await createRazorpayOrder({
        customer: {
          name: shippingAddress.name.trim(),
          businessName: shippingAddress.businessName.trim() || undefined,
          email: shippingAddress.email.trim(),
          phone: shippingAddress.phone.trim(),
          address: shippingAddress.address.trim(),
          city: shippingAddress.city.trim(),
          state: shippingAddress.state.trim() || 'Telangana',
          pincode: shippingAddress.pincode.trim(),
          gstin: shippingAddress.gstin.trim() || undefined,
        },
        // Order API takes bundles (or pieces when unbundled); the cart stores pieces.
        lines: lines.map(({ product, quantity, colourId }) => ({
          databaseKey: product.databaseKey,
          productId: product.productId,
          ...(colourId ? { colourId } : {}),
          quantity: piecesToOrderUnits(quantity, product),
        })),
        note: note.trim() || undefined,
      })
      initiatedOrderId = initRes.orderId

      const paymentRes = await openRazorpayCheckout({
        keyId: initRes.keyId,
        amount: initRes.amount,
        currency: initRes.currency,
        orderNo: initRes.orderNo,
        razorpayOrderId: initRes.razorpayOrderId,
        customer: {
          name: shippingAddress.name,
          email: shippingAddress.email,
          phone: shippingAddress.phone,
        },
      })

      const verifyRes = await verifyPayment({
        orderId: initRes.orderId,
        razorpayOrderId: paymentRes.razorpay_order_id,
        razorpayPaymentId: paymentRes.razorpay_payment_id,
        razorpaySignature: paymentRes.razorpay_signature,
      })

      clearCart()
      navigate(`/order-success/${verifyRes.orderId}`)
    } catch (err) {
      if (initiatedOrderId) {
        void cancelRazorpayOrder(initiatedOrderId).catch(() => {})
      }
      setSubmitError(err instanceof Error ? err.message : 'Payment could not be completed.')
    } finally {
      setPaying(false)
    }
  }

  const openWhatsAppWithNumber = (option: WhatsAppNumberOption) => {
    const url = cartEnquiryUrl(whatsappLines, pricesVisible, option.number, null)
    trackWhatsAppEnquiry({
      source: 'cart',
      note: `${lines.length} item(s) in cart → ${option.label}`,
    })
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const beginWhatsAppFlow = async (_mode: 'followup' | 'enquire') => {
    if (cartBlocked || !profile) return
    const options = getEnabledWhatsAppNumbers()
    if (options.length <= 1) {
      openWhatsAppWithNumber(options[0])
      return
    }
    setPickerOpen(true)
  }

  const onPickWhatsApp = async (option: WhatsAppNumberOption) => {
    openWhatsAppWithNumber(option)
    setPickerOpen(false)
  }

  return (
    <div className="pb-16">
      <AccountPageHeader
        eyebrow="Checkout"
        title="Your cart"
        subtitle={
          quotationsEnabled
            ? 'Pay online for an immediate order, or request a quotation for a discount or enquiry.'
            : 'Pay online for an immediate wholesale order.'
        }
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Cart' }]}
        actions={
          <>
            <AccountHeaderAction
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/collections'))}
            >
              Continue shopping
            </AccountHeaderAction>
            {lines.length > 0 ? (
              <AccountHeaderAction onClick={clearCart}>Clear cart</AccountHeaderAction>
            ) : null}
          </>
        }
      />

      <section className="mx-auto max-w-container-max px-margin-mobile py-8 md:px-margin-desktop md:py-10">
        {lines.length === 0 ? (
          <div className="rounded-[1.35rem] border border-dashed border-outline bg-canvas-warm/40 px-6 py-16 text-center">
            <p className="font-accent text-3xl text-ink">Your cart is empty</p>
            <p className="mt-2 text-sm text-ink-muted">Browse collections and add wholesale styles to begin.</p>
            <Button to="/collections" className="mt-6">
              Browse collections
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)] lg:items-start xl:gap-8">
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group[0].product.databaseKey}>
                  <p className="label-caps mb-3 text-brand">{group[0].product.databaseLabel}</p>
                  <ul className="space-y-4">
                    {groupByProduct(group).map((lines) => {
                      const { product } = lines[0]
                      const bundled = isBundledProduct(product)
                      const hasError = lines.some((line) => stockIssueById.get(line.lineKey))
                      const totalPieces = lines.reduce((sum, line) => sum + line.quantity, 0)
                      const totalPrice = lines.reduce((sum, line) => sum + (line.product.price ?? 0) * line.quantity, 0)
                      const totalSave = lines.reduce((sum, line) => sum + getLineSave(line.product, line.quantity), 0)
                      const coloured = lines.some((line) => line.colourId)
                      return (
                        <li
                          key={product.id}
                          className={`overflow-hidden rounded-[1.35rem] border bg-white ${
                            hasError ? 'border-rose-200' : 'border-outline/70'
                          }`}
                        >
                          <div className="flex items-start gap-4 border-b border-outline/50 bg-[linear-gradient(180deg,#f8f6f3_0%,#ffffff_100%)] p-4">
                            <img
                              src={getProductImage(product)}
                              alt={product.name}
                              className="h-24 w-20 shrink-0 rounded-xl object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <Link
                                to={productPath(product)}
                                className="block font-accent text-xl font-medium leading-snug text-ink transition-colors hover:text-brand"
                              >
                                {titleCase(product.name)}
                              </Link>
                              <p className="mt-1 text-sm text-ink-muted">
                                {formatMinOrderLabel(product)}
                                {bundled ? ` · ${product.bundlePieces} pcs/bundle` : ' pcs'}
                              </p>
                              {pricesVisible && (
                                <div className="mt-1">
                                  <ProductPrice item={product} visible={pricesVisible} size="sm" />
                                </div>
                              )}
                            </div>
                            <div className="shrink-0 text-right">
                              {pricesVisible ? (
                                <>
                                  <p className="font-accent text-xl font-medium tabular-nums text-ink">
                                    {formatPrice(totalPrice)}
                                  </p>
                                  {totalSave > 0 && (
                                    <p className="mt-0.5 text-xs font-medium text-emerald-700">
                                      {formatYouSave(totalSave)}
                                    </p>
                                  )}
                                </>
                              ) : (
                                <p className="font-semibold text-ink-muted">—</p>
                              )}
                              <p className="mt-0.5 text-xs text-ink-faint">
                                {totalPieces} pc{totalPieces === 1 ? '' : 's'}
                                {lines.length > 1 ? ` · ${lines.length} colours` : ''}
                              </p>
                            </div>
                          </div>

                          <ul className="divide-y divide-outline/50">
                            {lines.map(({ product: lineProduct, quantity, colourId, colourName, lineKey }) => {
                              const stockError = stockIssueById.get(lineKey)
                              const orderUnits = piecesToOrderUnits(quantity, lineProduct)
                              const overrunNote = bundled
                                ? formatBundleStockOverrunNote(orderUnits, lineProduct)
                                : null
                              const hex =
                                lineProduct.colours?.find((item) => item.colourId === colourId)?.hexCode || '#e7e0d5'
                              return (
                                <li
                                  key={lineKey}
                                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0">
                                    {colourId && colourName ? (
                                      <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                                        <span
                                          className="h-4 w-4 shrink-0 rounded-full ring-1 ring-ink/25"
                                          style={{ backgroundColor: hex }}
                                          aria-hidden="true"
                                        />
                                        {titleCase(colourName)}
                                      </span>
                                    ) : (
                                      coloured && <span className="text-sm text-ink-muted">No colour</span>
                                    )}
                                    <p className="mt-0.5 text-xs text-ink-faint">
                                      {bundled
                                        ? `${getMaxOrderUnits(lineProduct)} bundles available · ${lineProduct.stock.total} pieces in stock`
                                        : `${lineProduct.stock.total} currently available`}
                                    </p>
                                    {bundled && (
                                      <p className="mt-0.5 text-xs text-ink-muted">
                                        {formatBundleBreakdown(orderUnits, lineProduct)}
                                      </p>
                                    )}
                                    {overrunNote && (
                                      <p className="mt-0.5 text-xs leading-relaxed text-amber-800/90">{overrunNote}</p>
                                    )}
                                    {stockError && <p className="mt-0.5 text-xs text-rose-600">{stockError}</p>}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-3">
                                    <QuantityInput
                                      min={getMinOrderUnits(lineProduct)}
                                      max={getMaxOrderUnits(lineProduct)}
                                      value={orderUnits}
                                      onChange={(next) =>
                                        updateCartQty(lineKey, orderUnitsToPieces(next, lineProduct))
                                      }
                                      className="w-24 rounded-xl border border-outline px-3 py-2.5 text-base"
                                      aria-label={`${bundled ? 'Bundles' : 'Quantity'} for ${lineProduct.name}${colourName ? ` (${colourName})` : ''}`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeFromCart(lineKey)}
                                      className="text-sm text-ink-muted transition-colors hover:text-brand"
                                    >
                                      Remove
                                    </button>
                                    <p className="w-24 text-right text-sm font-medium tabular-nums text-ink">
                                      {pricesVisible ? formatPrice((lineProduct.price ?? 0) * quantity) : '—'}
                                    </p>
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-[calc(var(--header-height,4.5rem)+1rem)]">
              <div className="overflow-hidden rounded-[1.35rem] border border-outline/70 bg-white">
                <div className="border-b border-outline/50 bg-[linear-gradient(180deg,#f8f6f3_0%,#ffffff_100%)] px-5 py-4">
                  <p className="label-caps text-brand">Delivery</p>
                  <h3 className="mt-1 font-accent text-2xl font-medium tracking-tight text-ink">
                    Invoice & shipping
                  </h3>
                  <p className="mt-1 text-xs text-ink-faint">
                    These details appear on your GST tax invoice and delivery parcel.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3.5 p-5 sm:grid-cols-2">
                  <FormField
                    label="Contact Name"
                    required
                    maxLength={60}
                    value={shippingAddress.name}
                    onChange={(e) => updateShippingField('name', e.target.value)}
                    error={fieldErrors.name}
                    placeholder="e.g. John Doe"
                  />

                  <FormField
                    label="Business Name"
                    hint="Optional"
                    maxLength={100}
                    value={shippingAddress.businessName}
                    onChange={(e) => updateShippingField('businessName', e.target.value)}
                    error={fieldErrors.businessName}
                    placeholder="e.g. Royal Bridal Boutique"
                  />

                  <FormField
                    label="Email Address"
                    required
                    hint="for Tax Invoice PDF"
                    type="email"
                    maxLength={80}
                    value={shippingAddress.email}
                    onChange={(e) => updateShippingField('email', e.target.value)}
                    error={fieldErrors.email}
                    placeholder="e.g. store@example.com"
                  />

                  <FormField
                    label="Mobile Phone"
                    required
                    type="tel"
                    maxLength={15}
                    value={shippingAddress.phone}
                    onChange={(e) => updateShippingField('phone', e.target.value)}
                    error={fieldErrors.phone}
                    placeholder="e.g. 9876543210"
                  />

                  <FormField
                    containerClassName="sm:col-span-2"
                    label="Delivery Street Address"
                    required
                    maxLength={200}
                    value={shippingAddress.address}
                    onChange={(e) => updateShippingField('address', e.target.value)}
                    error={fieldErrors.address}
                    placeholder="e.g. Shop #4, Main Cloth Market, Gandhi Road"
                  />

                  <FormField
                    label="City"
                    required
                    maxLength={50}
                    value={shippingAddress.city}
                    onChange={(e) => updateShippingField('city', e.target.value)}
                    error={fieldErrors.city}
                    placeholder="e.g. Hyderabad"
                  />

                  <FormField
                    label="State"
                    required
                    maxLength={50}
                    value={shippingAddress.state}
                    onChange={(e) => updateShippingField('state', e.target.value)}
                    error={fieldErrors.state}
                    placeholder="e.g. Telangana"
                  />

                  <FormField
                    label="Pincode"
                    required
                    maxLength={6}
                    value={shippingAddress.pincode}
                    onChange={(e) => updateShippingField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                    error={fieldErrors.pincode}
                    placeholder="e.g. 500058"
                  />

                  <FormField
                    label="GSTIN / UIN"
                    hint="Optional"
                    maxLength={15}
                    value={shippingAddress.gstin}
                    onChange={(e) => updateShippingField('gstin', e.target.value.toUpperCase().slice(0, 15))}
                    error={fieldErrors.gstin}
                    placeholder="e.g. 36AAACG1234F1Z5"
                    className="uppercase font-mono"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-[1.35rem] border border-outline/70 bg-obsidian p-5 text-white">
                <p className="label-caps text-brand">Order total</p>
                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between text-sm text-white/60">
                    <span>{applyGst ? 'Taxable subtotal' : 'Subtotal'}</span>
                    <span className="font-mono font-medium text-white">
                      {pricesVisible ? formatPrice(subtotal) : `${lines.length} styles`}
                    </span>
                  </div>
                  {pricesVisible && applyGst && gstRate > 0 && (
                    <div className="flex items-center justify-between text-xs text-white/45">
                      <span>GST ({gstRate}%)</span>
                      <span className="font-mono font-medium text-white/80">{formatPrice(gstAmount)}</span>
                    </div>
                  )}
                  {pricesVisible && !applyGst && (
                    <div className="flex items-center justify-between text-xs text-white/45">
                      <span>GST (tax exempt)</span>
                      <span className="font-mono font-medium text-white/80">₹0</span>
                    </div>
                  )}
                  {pricesVisible && totalSave > 0 && (
                    <p className="text-xs font-medium text-emerald-300">
                      {formatYouSave(totalSave)} saved on this order
                    </p>
                  )}
                  <div className="flex items-end justify-between border-t border-white/10 pt-3">
                    <span className="text-sm font-medium text-white/70">
                      {applyGst && gstRate > 0 ? `Grand total (incl. ${gstRate}% GST)` : 'Grand total'}
                    </span>
                    <span className="font-accent text-3xl font-medium tabular-nums text-white">
                      {pricesVisible ? formatPrice(grandTotal) : '—'}
                    </span>
                  </div>
                </div>

                <textarea
                  value={note}
                  maxLength={250}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Optional delivery instructions or notes (max 250 characters)"
                  className="mt-4 min-h-20 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-white/35"
                />

                {cartBlocked && (
                  <p className="mt-4 text-xs font-medium text-rose-300">
                    Reduce quantities to available stock before proceeding.
                  </p>
                )}
                {submitError && <p className="mt-4 text-xs font-medium text-rose-300">{submitError}</p>}

                <div className="mt-5 flex flex-col gap-2.5">
                  {pricesVisible && (
                    <button
                      type="button"
                      onClick={handleRazorpayPayment}
                      disabled={paying || submitting || cartBlocked || lines.length === 0}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
                    >
                      {paying ? 'Processing payment…' : `Pay online ${formatPrice(grandTotal)}`}
                    </button>
                  )}

                  {quotationsEnabled ? (
                    quoteEligible ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRequestNote(note)
                          setRequestModalOpen(true)
                        }}
                        disabled={!profile || submitting || paying || cartBlocked}
                        className="inline-flex w-full items-center justify-center rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10 disabled:opacity-50"
                      >
                        Request quotation
                      </button>
                    ) : (
                      <p className="text-xs text-white/50">
                        Quotations available from {formatPrice(minOrderAmount)}. Add more to ask for a
                        discount or send an enquiry.
                      </p>
                    )
                  ) : null}
                  {quoteEligible && quotationCtaNote && (
                    <p className="text-xs text-white/40">{quotationCtaNote}</p>
                  )}

                  <Button
                    variant="whatsapp"
                    disabled={!profile || submitting || paying || cartBlocked}
                    className="w-full"
                    onClick={() => void beginWhatsAppFlow('followup')}
                  >
                    WhatsApp follow-up
                  </Button>
                </div>
              </div>
            </aside>
          </div>
        )}
      </section>

      <WhatsAppPickerModal
        open={pickerOpen}
        busy={submitting}
        description="Select which sales number should receive this cart enquiry."
        onCancel={() => {
          if (submitting) return
          setPickerOpen(false)
        }}
        onSelect={(option) => void onPickWhatsApp(option)}
      />

      {requestModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/50 p-4 sm:items-center">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 cursor-default"
            disabled={submitting}
            onClick={() => {
              if (!submitting) setRequestModalOpen(false)
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-3xl border border-outline/70 bg-white p-6 shadow-elevated"
          >
            <h2 className="font-accent text-2xl font-semibold text-ink">Request quotation</h2>
            <p className="mt-2 text-sm text-ink-muted">
              Send your cart with what you need — a discount, a price check, or any enquiry. Our team
              replies with an offer on this quotation. Track it under My Enquiries.
            </p>
            <textarea
              value={requestNote}
              onChange={(event) => setRequestNote(event.target.value)}
              placeholder="What do you need? e.g. ask for a discount, colour preference, delivery date…"
              className="mt-4 min-h-28 w-full rounded-xl border border-outline bg-canvas-warm/30 px-4 py-3 text-sm text-ink"
            />
            <p className="mt-2 text-xs text-ink-faint">
              Cart subtotal {formatPrice(subtotal)}
              {applyGst ? ` · est. total ${formatPrice(grandTotal)}` : ''}
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setRequestModalOpen(false)}
                className="flex-1 rounded-full border border-outline px-4 py-2.5 text-sm font-medium text-ink-muted hover:bg-canvas-warm disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !profile}
                onClick={() => void submitQuotationRequest()}
                className="flex-1 rounded-full bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {submitting ? 'Sending…' : 'Send request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
