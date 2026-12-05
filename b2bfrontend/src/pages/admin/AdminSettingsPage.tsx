import { useEffect, useState, type FormEvent } from 'react'
import PhoneInput, { isValidPhoneNumber } from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import { adminSettings, adminUpdateSettings } from '@/lib/api'
import {
  DEFAULT_SITE_CONTACT,
  isValidSitePhone,
  isValidWhatsAppNumber,
  setSiteContact,
  telHref,
  toE164,
  whatsappDigits,
  type WhatsAppNumberOption,
} from '@/lib/site-contact'
import { AdminInput, AdminPageHeader, AdminPanel } from './admin-ui'

type BankDetailsForm = {
  accountName: string
  bankName: string
  accountNumber: string
  ifsc: string
  branch: string
}

type InvoiceProfileForm = {
  companyName: string
  addressLine1: string
  addressLine2: string
  city: string
  stateName: string
  stateCode: string
  pincode: string
  phone1: string
  phone2: string
  gstin: string
  salesman: string
  applyGst: boolean
  gstRate: number
  terms: string
}

const emptyBank: BankDetailsForm = {
  accountName: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  branch: '',
}

const defaultInvoiceProfile: InvoiceProfileForm = {
  companyName: 'Bilal Textiles',
  addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
  addressLine2: '',
  city: 'Hyderabad',
  stateName: 'Telangana',
  stateCode: '36',
  pincode: '500058',
  phone1: '+91 90308 03762',
  phone2: '+91 9000740303',
  gstin: '36ABFFR4340C1ZI',
  salesman: 'Online Store',
  applyGst: true,
  gstRate: 5,
  terms:
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.\n1. Goods once sold are subject to manufacturer warranty and store exchange policy.\n2. Offer Items Not Refundable.\n3. Return & Exchange Timing 12PM to 9PM.',
}

function newWhatsAppRow(): WhatsAppNumberOption {
  return {
    id: `wa-${crypto.randomUUID().slice(0, 8)}`,
    label: '',
    number: '',
    enabled: true,
  }
}

export function AdminSettingsPage() {
  const [sessionDays, setSessionDays] = useState(30)
  const [phone, setPhone] = useState(() => toE164(DEFAULT_SITE_CONTACT.phone))
  const [whatsappNumbers, setWhatsappNumbers] = useState<WhatsAppNumberOption[]>(() =>
    DEFAULT_SITE_CONTACT.whatsappNumbers.map((item) => ({
      ...item,
      number: toE164(item.number) || item.number,
    })),
  )
  const [bankDetails, setBankDetails] = useState<BankDetailsForm>(emptyBank)
  const [invoiceProfile, setInvoiceProfile] = useState<InvoiceProfileForm>(defaultInvoiceProfile)
  const [quotationNotifyEmail, setQuotationNotifyEmail] = useState('')
  const [quotationsEnabled, setQuotationsEnabled] = useState(true)
  const [minOrderAmount, setMinOrderAmount] = useState(0)
  const [quotationCtaNote, setQuotationCtaNote] = useState('')
  const [sessionSaved, setSessionSaved] = useState('')
  const [contactSaved, setContactSaved] = useState('')
  const [quoteSaved, setQuoteSaved] = useState('')
  const [invoiceSaved, setInvoiceSaved] = useState('')
  const [sessionError, setSessionError] = useState('')
  const [contactError, setContactError] = useState('')
  const [quoteError, setQuoteError] = useState('')
  const [invoiceError, setInvoiceError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{
    phone?: string
    whatsapp?: string
    notifyEmail?: string
  }>({})
  const [savingSession, setSavingSession] = useState(false)
  const [savingContact, setSavingContact] = useState(false)
  const [savingQuote, setSavingQuote] = useState(false)
  const [savingInvoice, setSavingInvoice] = useState(false)

  useEffect(() => {
    void adminSettings().then((result) => {
      setSessionDays(result.sessionDays)
      setPhone(toE164(result.phone || DEFAULT_SITE_CONTACT.phone))
      const numbers =
        result.whatsappNumbers?.length > 0
          ? result.whatsappNumbers
          : [
              {
                id: 'wa-primary',
                label: 'Sales',
                number: result.whatsapp || DEFAULT_SITE_CONTACT.whatsapp,
                enabled: true,
              },
            ]
      setWhatsappNumbers(
        numbers.map((item) => ({
          ...item,
          number: toE164(item.number.startsWith('+') ? item.number : `+${item.number}`) || item.number,
        })),
      )
      setBankDetails({
        accountName: result.bankDetails?.accountName || '',
        bankName: result.bankDetails?.bankName || '',
        accountNumber: result.bankDetails?.accountNumber || '',
        ifsc: result.bankDetails?.ifsc || '',
        branch: result.bankDetails?.branch || '',
      })
      if (result.invoiceProfile) {
        setInvoiceProfile({
          companyName: result.invoiceProfile.companyName || defaultInvoiceProfile.companyName,
          addressLine1: result.invoiceProfile.addressLine1 || defaultInvoiceProfile.addressLine1,
          addressLine2: result.invoiceProfile.addressLine2 || '',
          city: result.invoiceProfile.city || defaultInvoiceProfile.city,
          stateName: result.invoiceProfile.stateName || defaultInvoiceProfile.stateName,
          stateCode: result.invoiceProfile.stateCode || defaultInvoiceProfile.stateCode,
          pincode: result.invoiceProfile.pincode || defaultInvoiceProfile.pincode,
          phone1: result.invoiceProfile.phone1 || defaultInvoiceProfile.phone1,
          phone2: result.invoiceProfile.phone2 || '',
          gstin: result.invoiceProfile.gstin || defaultInvoiceProfile.gstin,
          salesman: result.invoiceProfile.salesman || defaultInvoiceProfile.salesman,
          applyGst: result.invoiceProfile.applyGst ?? true,
          gstRate: result.invoiceProfile.gstRate != null ? Number(result.invoiceProfile.gstRate) : 5,
          terms: result.invoiceProfile.terms?.length
            ? result.invoiceProfile.terms.join('\n')
            : defaultInvoiceProfile.terms,
        })
      }
      setQuotationNotifyEmail(result.quotationNotifyEmail || '')
      setQuotationsEnabled(result.quotationsEnabled !== false)
      setMinOrderAmount(Number(result.minOrderAmount) || 0)
      setQuotationCtaNote(result.quotationCtaNote || '')
    })
  }, [])

  const onSaveSession = async (event: FormEvent) => {
    event.preventDefault()
    setSavingSession(true)
    setSessionSaved('')
    setSessionError('')
    try {
      const result = await adminUpdateSettings({ sessionDays })
      setSessionDays(result.sessionDays)
      setSessionSaved('Saved. New access links will use this length.')
    } catch (reason) {
      setSessionError(reason instanceof Error ? reason.message : 'Unable to save session length.')
    } finally {
      setSavingSession(false)
    }
  }

  const validateContact = () => {
    const next: { phone?: string; whatsapp?: string } = {}
    if (!phone || !isValidPhoneNumber(phone) || !isValidSitePhone(phone)) {
      next.phone = 'Enter a valid phone number with country code.'
    }
    const enabled = whatsappNumbers.filter((item) => item.enabled)
    if (enabled.length === 0) {
      next.whatsapp = 'Enable at least one WhatsApp number.'
    } else {
      for (const item of enabled) {
        if (!item.label.trim()) {
          next.whatsapp = 'Each enabled WhatsApp number needs a label.'
          break
        }
        if (!item.number || !isValidPhoneNumber(item.number) || !isValidWhatsAppNumber(item.number)) {
          next.whatsapp = 'Enter valid WhatsApp numbers with country code.'
          break
        }
      }
    }
    setFieldErrors((current) => ({ ...current, ...next }))
    return next
  }

  const onSaveContact = async (event: FormEvent) => {
    event.preventDefault()
    setContactSaved('')
    setContactError('')
    const errors = validateContact()
    if (errors.phone || errors.whatsapp) return

    setSavingContact(true)
    try {
      const payload = whatsappNumbers.map((item) => ({
        id: item.id,
        label: item.label.trim(),
        number: whatsappDigits(item.number),
        enabled: item.enabled,
      }))
      const primary = payload.find((item) => item.enabled)?.number || payload[0]?.number || ''
      const result = await adminUpdateSettings({
        phone: toE164(phone),
        whatsapp: primary,
        whatsappNumbers: payload,
      })
      setPhone(toE164(result.phone))
      setWhatsappNumbers(
        result.whatsappNumbers.map((item) => ({
          ...item,
          number: toE164(item.number.startsWith('+') ? item.number : `+${item.number}`) || item.number,
        })),
      )
      setSiteContact({
        phone: result.phone,
        whatsapp: result.whatsapp,
        whatsappNumbers: result.whatsappNumbers,
      })
      setContactSaved('Saved. Storefront call and WhatsApp enquiry links now use these numbers.')
    } catch (reason) {
      setContactError(reason instanceof Error ? reason.message : 'Unable to save contact numbers.')
    } finally {
      setSavingContact(false)
    }
  }

  const onSaveQuote = async (event: FormEvent) => {
    event.preventDefault()
    setQuoteSaved('')
    setQuoteError('')
    const email = quotationNotifyEmail.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldErrors((current) => ({
        ...current,
        notifyEmail: 'Enter a valid management email, or leave blank.',
      }))
      return
    }
    setFieldErrors((current) => ({ ...current, notifyEmail: undefined }))
    setSavingQuote(true)
    try {
      const result = await adminUpdateSettings({
        bankDetails: {
          accountName: bankDetails.accountName.trim(),
          bankName: bankDetails.bankName.trim(),
          accountNumber: bankDetails.accountNumber.trim(),
          ifsc: bankDetails.ifsc.trim().toUpperCase(),
          branch: bankDetails.branch.trim(),
        },
        quotationNotifyEmail: email,
        quotationsEnabled,
        minOrderAmount: Math.max(0, Math.round(Number(minOrderAmount) || 0)),
        quotationCtaNote: quotationCtaNote.trim(),
      })
      setBankDetails({
        accountName: result.bankDetails.accountName,
        bankName: result.bankDetails.bankName,
        accountNumber: result.bankDetails.accountNumber,
        ifsc: result.bankDetails.ifsc,
        branch: result.bankDetails.branch,
      })
      setQuotationNotifyEmail(result.quotationNotifyEmail || '')
      setQuotationsEnabled(result.quotationsEnabled !== false)
      setMinOrderAmount(Number(result.minOrderAmount) || 0)
      setQuotationCtaNote(result.quotationCtaNote || '')
      setSiteContact({
        quotationsEnabled: result.quotationsEnabled !== false,
        minOrderAmount: Number(result.minOrderAmount) || 0,
        quotationCtaNote: result.quotationCtaNote || '',
      })
      setQuoteSaved('Saved. Quotation settings, bank details, and notify email updated.')
    } catch (reason) {
      setQuoteError(reason instanceof Error ? reason.message : 'Unable to save quotation settings.')
    } finally {
      setSavingQuote(false)
    }
  }

  const onSaveInvoiceProfile = async (event: FormEvent) => {
    event.preventDefault()
    setSavingInvoice(true)
    setInvoiceSaved('')
    setInvoiceError('')
    try {
      const termsArray = invoiceProfile.terms
        .split('\n')
        .map((t) => t.trim())
        .filter(Boolean)

      const result = await adminUpdateSettings({
        invoiceProfile: {
          companyName: invoiceProfile.companyName.trim(),
          addressLine1: invoiceProfile.addressLine1.trim(),
          addressLine2: invoiceProfile.addressLine2.trim() || undefined,
          city: invoiceProfile.city.trim(),
          stateName: invoiceProfile.stateName.trim(),
          stateCode: invoiceProfile.stateCode.trim(),
          pincode: invoiceProfile.pincode.trim(),
          phone1: invoiceProfile.phone1.trim(),
          phone2: invoiceProfile.phone2.trim() || undefined,
          gstin: invoiceProfile.gstin.trim(),
          salesman: invoiceProfile.salesman.trim() || undefined,
          applyGst: invoiceProfile.applyGst,
          gstRate: Math.max(0, Math.min(100, Number(invoiceProfile.gstRate) || 0)),
          terms: termsArray,
        },
      })
      if (result.invoiceProfile) {
        const nextApplyGst = result.invoiceProfile.applyGst ?? true
        const nextGstRate = result.invoiceProfile.gstRate != null ? Number(result.invoiceProfile.gstRate) : 5
        setInvoiceProfile({
          companyName: result.invoiceProfile.companyName || defaultInvoiceProfile.companyName,
          addressLine1: result.invoiceProfile.addressLine1 || defaultInvoiceProfile.addressLine1,
          addressLine2: result.invoiceProfile.addressLine2 || '',
          city: result.invoiceProfile.city || defaultInvoiceProfile.city,
          stateName: result.invoiceProfile.stateName || defaultInvoiceProfile.stateName,
          stateCode: result.invoiceProfile.stateCode || defaultInvoiceProfile.stateCode,
          pincode: result.invoiceProfile.pincode || defaultInvoiceProfile.pincode,
          phone1: result.invoiceProfile.phone1 || defaultInvoiceProfile.phone1,
          phone2: result.invoiceProfile.phone2 || '',
          gstin: result.invoiceProfile.gstin || defaultInvoiceProfile.gstin,
          salesman: result.invoiceProfile.salesman || defaultInvoiceProfile.salesman,
          applyGst: nextApplyGst,
          gstRate: nextGstRate,
          terms: result.invoiceProfile.terms?.join('\n') || defaultInvoiceProfile.terms,
        })
        setSiteContact({
          phone: result.phone || DEFAULT_SITE_CONTACT.phone,
          whatsapp: result.whatsapp || DEFAULT_SITE_CONTACT.whatsapp,
          whatsappNumbers: result.whatsappNumbers || DEFAULT_SITE_CONTACT.whatsappNumbers,
          applyGst: nextApplyGst,
          gstRate: nextGstRate,
        })
      }
      setInvoiceSaved('Saved. Tax settings, GST configuration, and invoice profile have been updated.')
    } catch (reason) {
      setInvoiceError(reason instanceof Error ? reason.message : 'Unable to save invoice and tax settings.')
    } finally {
      setSavingInvoice(false)
    }
  }

  const updateWhatsAppRow = (id: string, patch: Partial<WhatsAppNumberOption>) => {
    setWhatsappNumbers((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
    setFieldErrors((current) => ({ ...current, whatsapp: undefined }))
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Settings"
        title="Storefront settings"
        description="Control catalogue access, enquiry WhatsApp numbers, and GST quotation bank details."
      />

      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <AdminPanel className="p-6 sm:p-7">
          <h2 className="font-accent text-xl font-semibold text-ink">Access window</h2>
          <p className="mt-1 text-sm text-ink-muted">
            How long a magic-link session stays open after someone unlocks the catalogue.
          </p>
          <form onSubmit={onSaveSession} className="mt-6">
            <label className="block text-sm font-medium text-ink">
              Session length (days)
              <AdminInput
                type="number"
                min={1}
                max={90}
                value={sessionDays}
                onChange={(event) => setSessionDays(Number(event.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              Applies to new magic links and new sessions. Existing open sessions keep their original expiry.
            </p>
            {sessionSaved && <p className="mt-4 text-sm text-emerald-700">{sessionSaved}</p>}
            {sessionError && <p className="mt-4 text-sm text-rose-700">{sessionError}</p>}
            <button
              type="submit"
              disabled={savingSession}
              className="mt-6 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas transition hover:bg-ink/90 disabled:opacity-60"
            >
              {savingSession ? 'Saving…' : 'Save session'}
            </button>
          </form>
        </AdminPanel>

        <AdminPanel className="p-6 sm:p-7 lg:col-span-2">
          <h2 className="font-accent text-xl font-semibold text-ink">Contact numbers</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Phone is used for Call buttons. Buyers pick an enabled WhatsApp number when sending enquiries.
          </p>
          <form onSubmit={onSaveContact} className="mt-6 space-y-5" noValidate>
            <label className="block text-sm font-medium text-ink">
              Phone
              <PhoneInput
                international
                defaultCountry="IN"
                value={phone || undefined}
                onChange={(value) => {
                  setPhone(value ?? '')
                  setFieldErrors((current) => ({ ...current, phone: undefined }))
                }}
                className={`PhoneInputAccess mt-2 ${fieldErrors.phone ? 'PhoneInputAccess--error' : ''}`}
                numberInputProps={{ className: 'PhoneInputInput', placeholder: 'Phone number' }}
              />
              <span className="mt-1.5 block text-xs font-normal text-ink-faint">
                Shown on the site and used for call links.
              </span>
              {fieldErrors.phone && (
                <span className="mt-1.5 block text-xs font-normal text-rose-700">{fieldErrors.phone}</span>
              )}
            </label>

            <div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink">WhatsApp numbers</p>
                <button
                  type="button"
                  onClick={() => setWhatsappNumbers((rows) => [...rows, newWhatsAppRow()])}
                  className="text-sm font-medium text-brand hover:underline"
                >
                  Add number
                </button>
              </div>
              <ul className="mt-3 space-y-3">
                {whatsappNumbers.map((row, index) => (
                  <li
                    key={row.id}
                    className="rounded-2xl border border-ink/10 bg-canvas-warm/30 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
                      <label className="block text-xs font-medium text-ink-muted">
                        Label
                        <AdminInput
                          value={row.label}
                          onChange={(event) => updateWhatsAppRow(row.id, { label: event.target.value })}
                          placeholder={index === 0 ? 'Sales' : 'Sales – City'}
                          className="mt-1.5 w-full"
                        />
                      </label>
                      <label className="block text-xs font-medium text-ink-muted">
                        Number
                        <PhoneInput
                          international
                          defaultCountry="IN"
                          value={row.number || undefined}
                          onChange={(value) => updateWhatsAppRow(row.id, { number: value ?? '' })}
                          className="PhoneInputAccess mt-1.5"
                          numberInputProps={{
                            className: 'PhoneInputInput',
                            placeholder: 'WhatsApp number',
                          }}
                        />
                      </label>
                      <div className="flex items-center gap-3 pb-1">
                        <label className="flex items-center gap-2 text-sm text-ink">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(event) =>
                              updateWhatsAppRow(row.id, { enabled: event.target.checked })
                            }
                          />
                          Enabled
                        </label>
                        {whatsappNumbers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setWhatsappNumbers((rows) => rows.filter((item) => item.id !== row.id))
                            }
                            className="text-sm text-rose-700 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              {fieldErrors.whatsapp && (
                <p className="mt-2 text-xs text-rose-700">{fieldErrors.whatsapp}</p>
              )}
              {phone && (
                <p className="mt-3 text-xs text-ink-muted">
                  Preview:{' '}
                  <a className="text-brand hover:underline" href={telHref(phone)}>
                    Call
                  </a>
                </p>
              )}
            </div>

            {contactSaved && <p className="text-sm text-emerald-700">{contactSaved}</p>}
            {contactError && <p className="text-sm text-rose-700">{contactError}</p>}
            <button
              type="submit"
              disabled={savingContact}
              className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas transition hover:bg-ink/90 disabled:opacity-60"
            >
              {savingContact ? 'Saving…' : 'Save numbers'}
            </button>
          </form>
        </AdminPanel>

        <AdminPanel className="p-6 sm:p-7 lg:col-span-2">
          <h2 className="font-accent text-xl font-semibold text-ink">Quotation & bank details</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Customers request a quotation to ask for a discount or raise an enquiry; you reply with an
            offer or decline. Bank details appear on GST quote PDFs and tax invoices.
          </p>
          <form onSubmit={onSaveQuote} className="mt-6 grid gap-4 sm:grid-cols-2" noValidate>
            <label className="flex items-start gap-3 rounded-2xl border border-ink/10 bg-canvas-warm/40 px-4 py-3 text-sm text-ink sm:col-span-2">
              <input
                type="checkbox"
                checked={quotationsEnabled}
                onChange={(event) => setQuotationsEnabled(event.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">Enable quotation requests on the cart</span>
                <span className="mt-1 block text-xs font-normal text-ink-faint">
                  When off, “Request Quotation” is hidden. Pay Online and WhatsApp stay available.
                </span>
              </span>
            </label>
            <label className="block text-sm font-medium text-ink">
              Account name
              <AdminInput
                maxLength={80}
                value={bankDetails.accountName}
                onChange={(event) =>
                  setBankDetails((current) => ({ ...current, accountName: event.target.value }))
                }
                className="mt-2 w-full"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Bank name
              <AdminInput
                maxLength={60}
                value={bankDetails.bankName}
                onChange={(event) =>
                  setBankDetails((current) => ({ ...current, bankName: event.target.value }))
                }
                className="mt-2 w-full"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Account number
              <AdminInput
                minLength={9}
                maxLength={24}
                value={bankDetails.accountNumber}
                onChange={(event) =>
                  setBankDetails((current) => ({ ...current, accountNumber: event.target.value.replace(/\D/g, '') }))
                }
                className="mt-2 w-full font-mono"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              IFSC
              <AdminInput
                maxLength={11}
                value={bankDetails.ifsc}
                onChange={(event) =>
                  setBankDetails((current) => ({ ...current, ifsc: event.target.value.toUpperCase().slice(0, 11) }))
                }
                placeholder="e.g. SBIN0001234"
                className="mt-2 w-full font-mono uppercase"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Branch
              <AdminInput
                maxLength={60}
                value={bankDetails.branch}
                onChange={(event) =>
                  setBankDetails((current) => ({ ...current, branch: event.target.value }))
                }
                className="mt-2 w-full"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Min order amount for quotation (₹)
              <AdminInput
                type="number"
                min={0}
                value={minOrderAmount}
                onChange={(event) => setMinOrderAmount(Number(event.target.value) || 0)}
                className="mt-2 w-full"
              />
              <span className="mt-1.5 block text-xs font-normal text-ink-faint">
                When quotations are enabled, Request Quotation shows only once the cart reaches this
                amount. Use 0 for no minimum. Pay Online is unchanged.
              </span>
            </label>
            <label className="block text-sm font-medium text-ink">
              Quotation CTA note
              <AdminInput
                maxLength={280}
                value={quotationCtaNote}
                onChange={(event) => setQuotationCtaNote(event.target.value)}
                placeholder="Ask for a discount or note any enquiry…"
                className="mt-2 w-full"
                disabled={!quotationsEnabled}
              />
            </label>
            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Management notify email
              <AdminInput
                type="email"
                maxLength={80}
                value={quotationNotifyEmail}
                onChange={(event) => {
                  setQuotationNotifyEmail(event.target.value)
                  setFieldErrors((current) => ({ ...current, notifyEmail: undefined }))
                }}
                placeholder="accounts@example.com"
                className="mt-2 w-full"
              />
              <span className="mt-1.5 block text-xs font-normal text-ink-faint">
                New quotation requests and replied quote PDFs notify this address. Tax invoices still email on order confirm.
              </span>
              {fieldErrors.notifyEmail && (
                <span className="mt-1.5 block text-xs font-normal text-rose-700">
                  {fieldErrors.notifyEmail}
                </span>
              )}
            </label>
            {quoteSaved && (
              <p className="text-sm text-emerald-700 sm:col-span-2">{quoteSaved}</p>
            )}
            {quoteError && <p className="text-sm text-rose-700 sm:col-span-2">{quoteError}</p>}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingQuote}
                className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas transition hover:bg-ink/90 disabled:opacity-60"
              >
                {savingQuote ? 'Saving…' : 'Save bank settings'}
              </button>
            </div>
          </form>
        </AdminPanel>

        <AdminPanel className="p-6 sm:p-7 lg:col-span-2">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-accent text-xl font-semibold text-ink">Tax Invoice & Business Profile</h2>
              <p className="mt-1 text-sm text-ink-muted">
                These dynamic business details appear in the header and declaration of all generated GST Tax Invoices.
              </p>
            </div>
            <button
              type="submit"
              form="tax-invoice-form"
              disabled={savingInvoice}
              className="shrink-0 self-start sm:self-auto rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas transition hover:bg-ink/90 disabled:opacity-60 shadow-sm"
            >
              {savingInvoice ? 'Saving…' : 'Save Tax & Invoice Settings'}
            </button>
          </div>

          {invoiceSaved && (
            <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {invoiceSaved}
            </p>
          )}
          {invoiceError && (
            <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
              {invoiceError}
            </p>
          )}

          <form id="tax-invoice-form" onSubmit={onSaveInvoiceProfile} className="mt-6 grid gap-4 sm:grid-cols-2" noValidate>
            {/* GST Tax Configuration */}
            <div className="sm:col-span-2 rounded-2xl border border-brand/20 bg-brand/[0.03] p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-accent font-semibold text-ink text-base">GST Tax Calculation</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide ${
                        invoiceProfile.applyGst ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {invoiceProfile.applyGst ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {invoiceProfile.applyGst
                      ? `GST of ${invoiceProfile.gstRate}% will be applied at checkout, quotations, and official tax invoices.`
                      : 'GST is disabled. Orders, quotations, and invoices will be issued without tax (tax-exempt).'}
                  </p>
                </div>

                {/* Apply GST Toggle */}
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={invoiceProfile.applyGst}
                    onChange={(e) => setInvoiceProfile({ ...invoiceProfile, applyGst: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  <span className="ml-2.5 text-xs font-semibold text-ink">
                    {invoiceProfile.applyGst ? 'Apply GST' : 'Do Not Apply'}
                  </span>
                </label>
              </div>

              {invoiceProfile.applyGst && (
                <div className="mt-4 pt-4 border-t border-brand/10 flex flex-wrap items-center gap-6">
                  <div className="flex-1 min-w-[14rem]">
                    <label className="block text-xs font-medium text-ink">
                      Default GST Percentage (%)
                      <div className="mt-1 flex items-center gap-2">
                        <select
                          value={invoiceProfile.gstRate}
                          onChange={(e) => setInvoiceProfile({ ...invoiceProfile, gstRate: Number(e.target.value) })}
                          className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-xs text-ink font-mono focus:ring-1 focus:ring-brand focus:outline-none"
                        >
                          <option value={0}>0% (Exempt)</option>
                          <option value={5}>5% (Textiles & Apparel)</option>
                          <option value={12}>12% (Finished Garments)</option>
                          <option value={18}>18% (Standard Goods)</option>
                          <option value={28}>28% (Luxury)</option>
                        </select>
                        <AdminInput
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={invoiceProfile.gstRate}
                          onChange={(e) => setInvoiceProfile({ ...invoiceProfile, gstRate: Number(e.target.value) })}
                          className="w-20 text-right font-mono text-xs"
                          placeholder="%"
                        />
                        <span className="text-xs text-ink-muted">%</span>
                      </div>
                    </label>
                  </div>

                  <div className="text-xs text-ink-muted border-l border-ink/10 pl-4 py-1">
                    <p className="font-semibold text-ink">Tax Breakdown:</p>
                    <p className="mt-0.5">
                      • Intra-state (Telangana): <strong>{(invoiceProfile.gstRate / 2).toFixed(1)}% CGST + {(invoiceProfile.gstRate / 2).toFixed(1)}% SGST</strong>
                    </p>
                    <p>
                      • Inter-state (Other states): <strong>{invoiceProfile.gstRate}% IGST</strong>
                    </p>
                  </div>
                </div>
              )}
            </div>

            <label className="block text-sm font-medium text-ink">
              Company / Trade Name *
              <AdminInput
                value={invoiceProfile.companyName}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, companyName: e.target.value })}
                className="mt-2 w-full font-bold"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              GSTIN / UIN *
              <AdminInput
                value={invoiceProfile.gstin}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, gstin: e.target.value.toUpperCase() })}
                placeholder="36ABFFR4340C1ZI"
                className="mt-2 w-full font-mono uppercase"
              />
            </label>

            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Registered Address Line 1 *
              <AdminInput
                value={invoiceProfile.addressLine1}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, addressLine1: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Address Line 2 (Optional)
              <AdminInput
                value={invoiceProfile.addressLine2}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, addressLine2: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              City *
              <AdminInput
                value={invoiceProfile.city}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, city: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              Pincode *
              <AdminInput
                value={invoiceProfile.pincode}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, pincode: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              State Name *
              <AdminInput
                value={invoiceProfile.stateName}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, stateName: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              State Code *
              <AdminInput
                value={invoiceProfile.stateCode}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, stateCode: e.target.value })}
                placeholder="36"
                className="mt-2 w-full font-mono"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              Billing Mobile No. 1 *
              <AdminInput
                value={invoiceProfile.phone1}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, phone1: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink">
              Billing Mobile No. 2 (Optional)
              <AdminInput
                value={invoiceProfile.phone2}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, phone2: e.target.value })}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Default Salesperson / Invoicing Unit
              <AdminInput
                value={invoiceProfile.salesman}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, salesman: e.target.value })}
                placeholder="e.g. SM001 - Gopi / Online Store"
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Invoice Declaration & Terms (one rule per line, max 1000 chars)
              <textarea
                value={invoiceProfile.terms}
                maxLength={1000}
                onChange={(e) => setInvoiceProfile({ ...invoiceProfile, terms: e.target.value })}
                rows={4}
                className="mt-2 w-full rounded-xl border border-ink/10 bg-surface px-4 py-3 text-xs text-ink leading-relaxed"
              />
            </label>

            {invoiceSaved && (
              <p className="text-sm text-emerald-700 sm:col-span-2">{invoiceSaved}</p>
            )}
            {invoiceError && <p className="text-sm text-rose-700 sm:col-span-2">{invoiceError}</p>}

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingInvoice}
                className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas transition hover:bg-ink/90 disabled:opacity-60"
              >
                {savingInvoice ? 'Saving…' : 'Save Tax & Invoice Settings'}
              </button>
            </div>
          </form>
        </AdminPanel>
      </div>
    </section>
  )
}
