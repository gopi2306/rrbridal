import { useEffect, useMemo, useState, type FormEvent } from 'react'
import PhoneInput, { isValidPhoneNumber } from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import { useAccess } from '@/context/AccessContext'
import { useSiteContent } from '@/context/SiteContentContext'
import { ApiRequestError } from '@/lib/api'
import { mediaSrc } from '@/lib/media'
import { PasswordPromptModal } from '@/components/access/PasswordPromptModal'

type FormState = {
  businessName: string
  contactName: string
  email: string
  phone: string
  city: string
}

type FieldErrors = Partial<Record<keyof FormState, string>>
type Mode = 'request' | 'existing'
type ExistingTab = 'phone' | 'email'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(form: FormState): FieldErrors {
  const errors: FieldErrors = {}
  if (form.businessName.trim().length < 2) {
    errors.businessName = 'Enter your name or organisation (at least 2 characters).'
  }
  if (form.contactName.trim().length < 2) {
    errors.contactName = 'Enter your full name.'
  }
  if (!EMAIL_RE.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }
  if (!form.phone || !isValidPhoneNumber(form.phone)) {
    errors.phone = 'Enter a valid phone number with country code.'
  }
  if (form.city.trim().length < 2) {
    errors.city = 'Enter your city.'
  }
  return errors
}

export function AccessGate({ children }: { children: React.ReactNode }) {
  const {
    ready,
    session,
    gateMessage,
    requestAccess,
    signInWithPhone,
    requestOtp,
    verifyOtp,
    pendingPasswordPrompt,
  } = useAccess()
  const { branding } = useSiteContent()
  const locked = ready && !session
  const [mode, setMode] = useState<Mode>('request')
  const [existingTab, setExistingTab] = useState<ExistingTab>('email')
  const [form, setForm] = useState<FormState>({
    businessName: '',
    contactName: '',
    email: '',
    phone: '',
    city: '',
  })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [touched, setTouched] = useState(false)

  const [phoneLogin, setPhoneLogin] = useState({ phone: '', password: '' })
  const [emailLogin, setEmailLogin] = useState({ email: '', code: '', otpSent: false })

  useEffect(() => {
    if (!locked) return
    const previousOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [locked])

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (touched) {
      setFieldErrors((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    const errors = validate(form)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      setError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const message = await requestAccess({
        ...form,
        businessName: form.businessName.trim(),
        contactName: form.contactName.trim(),
        email: form.email.trim(),
        phone: form.phone,
        city: form.city.trim(),
      })
      setNotice(message)
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to send this just now.')
    } finally {
      setSubmitting(false)
    }
  }

  const onPhoneLogin = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!phoneLogin.phone || !isValidPhoneNumber(phoneLogin.phone)) {
      setError('Enter a valid phone number with country code.')
      return
    }
    if (!phoneLogin.password.trim()) {
      setError('Enter your password.')
      return
    }
    setSubmitting(true)
    try {
      const result = await signInWithPhone(phoneLogin.phone, phoneLogin.password)
      if (result.needsPasswordSetup) {
        setNotice(result.message || 'Check your email to set a password.')
      }
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  const onRequestOtp = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!EMAIL_RE.test(emailLogin.email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    setSubmitting(true)
    try {
      const result = await requestOtp(emailLogin.email.trim())
      setEmailLogin((current) => ({ ...current, otpSent: true }))
      setNotice(result.message)
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to send code.')
    } finally {
      setSubmitting(false)
    }
  }

  const onVerifyOtp = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!/^\d{6}$/.test(emailLogin.code.trim())) {
      setError('Enter the 6-digit code from your email.')
      return
    }
    setSubmitting(true)
    try {
      await verifyOtp(emailLogin.email.trim(), emailLogin.code.trim())
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to verify code.')
    } finally {
      setSubmitting(false)
    }
  }

  const statusCopy = useMemo(() => notice || gateMessage, [notice, gateMessage])

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center overflow-hidden bg-obsidian text-sm text-inverse-muted">
        Loading…
      </div>
    )
  }

  if (!locked) {
    return (
      <>
        {children}
        {pendingPasswordPrompt ? <PasswordPromptModal /> : null}
      </>
    )
  }

  return (
    <div className="fixed inset-0 z-[90] overflow-hidden bg-obsidian/95">
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(233,30,140,0.35), transparent 40%), radial-gradient(circle at 80% 10%, rgba(184,134,11,0.2), transparent 35%), linear-gradient(160deg, #1a1216 0%, #2a1c22 45%, #120d10 100%)',
        }}
      />

      <div className="relative flex h-dvh items-center justify-center px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex max-h-[min(100dvh-3rem,44rem)] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-canvas shadow-elevated lg:grid lg:max-h-[min(100dvh-4rem,40rem)] lg:grid-cols-[0.9fr_1.1fr]">
          <aside className="hidden flex-col justify-between border-r border-ink/8 bg-canvas-warm/80 px-7 py-7 lg:flex">
            <div>
              <img src={mediaSrc(branding.logoUrl)} alt={branding.name} className="h-8 w-auto" />
              <h1 className="mt-6 font-accent text-4xl font-semibold leading-tight text-ink xl:text-5xl">
                {mode === 'request' ? 'Request an invite' : 'Welcome back'}
              </h1>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-muted">
                {mode === 'request'
                  ? 'This catalogue is private. Share a few details and we’ll email a link if we can open access for you.'
                  : 'Sign in with your approved email (OTP) or mobile number and password.'}
              </p>
            </div>
            <p className="text-xs leading-relaxed text-ink-faint">
              {branding.name} · only approved accounts can sign in. New retailers should request an invite first.
            </p>
          </aside>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-ink/8 px-4 pt-4 sm:px-6 lg:px-7">
              <div className="mb-4 lg:hidden">
                <h1 className="font-accent text-[1.75rem] font-semibold leading-tight text-ink">
                  {mode === 'request' ? 'Request an invite' : 'Welcome back'}
                </h1>
              </div>
              <div className="flex gap-2 pb-3">
                <button
                  type="button"
                  onClick={() => {
                    setMode('request')
                    setError('')
                    setNotice('')
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    mode === 'request' ? 'bg-brand text-white' : 'bg-ink/[0.06] text-ink-muted'
                  }`}
                >
                  New request
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('existing')
                    setError('')
                    setNotice('')
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    mode === 'existing' ? 'bg-brand text-white' : 'bg-ink/[0.06] text-ink-muted'
                  }`}
                >
                  Existing users
                </button>
              </div>
            </div>

            {mode === 'request' ? (
              <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6 lg:px-7">
                  <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-4 sm:gap-y-3">
                    <Field label="Name / organisation" error={fieldErrors.businessName} htmlFor="access-business">
                      <input
                        id="access-business"
                        type="text"
                        autoComplete="organization"
                        value={form.businessName}
                        onChange={(event) => setField('businessName', event.target.value)}
                        className={inputClass(fieldErrors.businessName)}
                        placeholder="Your name or business"
                      />
                    </Field>

                    <Field label="Contact name" error={fieldErrors.contactName} htmlFor="access-contact">
                      <input
                        id="access-contact"
                        type="text"
                        autoComplete="name"
                        value={form.contactName}
                        onChange={(event) => setField('contactName', event.target.value)}
                        className={inputClass(fieldErrors.contactName)}
                        placeholder="Person we can reach"
                      />
                    </Field>

                    <Field label="Email" error={fieldErrors.email} htmlFor="access-email">
                      <input
                        id="access-email"
                        type="email"
                        autoComplete="email"
                        value={form.email}
                        onChange={(event) => setField('email', event.target.value)}
                        className={inputClass(fieldErrors.email)}
                        placeholder="We’ll send your access link here"
                      />
                    </Field>

                    <Field label="City" error={fieldErrors.city} htmlFor="access-city">
                      <input
                        id="access-city"
                        type="text"
                        autoComplete="address-level2"
                        value={form.city}
                        onChange={(event) => setField('city', event.target.value)}
                        className={inputClass(fieldErrors.city)}
                        placeholder="City"
                      />
                    </Field>

                    <div className="sm:col-span-2">
                      <Field label="Phone" error={fieldErrors.phone} htmlFor="access-phone">
                        <PhoneInput
                          id="access-phone"
                          international
                          defaultCountry="IN"
                          value={form.phone || undefined}
                          onChange={(value) => setField('phone', value ?? '')}
                          className={`PhoneInputAccess ${fieldErrors.phone ? 'PhoneInputAccess--error' : ''}`}
                          numberInputProps={{
                            className: 'PhoneInputInput',
                            placeholder: 'Phone number',
                          }}
                        />
                      </Field>
                    </div>
                  </div>

                  {statusCopy && (
                    <p className="mt-3 rounded-2xl border border-brand/15 bg-brand-soft px-4 py-2.5 text-sm leading-relaxed text-ink">
                      {statusCopy}
                    </p>
                  )}
                  {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
                </div>

                <div className="shrink-0 border-t border-ink/8 bg-canvas px-4 py-3 sm:px-6 lg:px-7">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-full bg-brand px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? 'Sending…' : 'Request access'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6 lg:px-7">
                  <div className="mb-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setExistingTab('email')}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                        existingTab === 'email' ? 'bg-ink text-white' : 'bg-ink/[0.06] text-ink-muted'
                      }`}
                    >
                      Email + OTP
                    </button>
                    <button
                      type="button"
                      onClick={() => setExistingTab('phone')}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                        existingTab === 'phone' ? 'bg-ink text-white' : 'bg-ink/[0.06] text-ink-muted'
                      }`}
                    >
                      Mobile + password
                    </button>
                  </div>

                  {existingTab === 'email' ? (
                    <form onSubmit={emailLogin.otpSent ? onVerifyOtp : onRequestOtp} className="space-y-3" noValidate>
                      <Field label="Email" htmlFor="exist-email">
                        <input
                          id="exist-email"
                          type="email"
                          autoComplete="email"
                          value={emailLogin.email}
                          onChange={(event) =>
                            setEmailLogin((current) => ({ ...current, email: event.target.value, otpSent: false }))
                          }
                          className={inputClass()}
                          placeholder="Approved email address"
                        />
                      </Field>
                      {emailLogin.otpSent && (
                        <Field label="One-time code" htmlFor="exist-otp">
                          <input
                            id="exist-otp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={emailLogin.code}
                            onChange={(event) =>
                              setEmailLogin((current) => ({ ...current, code: event.target.value }))
                            }
                            className={inputClass()}
                            placeholder="6-digit code"
                          />
                        </Field>
                      )}
                      {statusCopy && (
                        <p className="rounded-2xl border border-brand/15 bg-brand-soft px-4 py-2.5 text-sm text-ink">
                          {statusCopy}
                        </p>
                      )}
                      {error && <p className="text-sm text-red-600">{error}</p>}
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full rounded-full bg-brand px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
                      >
                        {submitting
                          ? 'Please wait…'
                          : emailLogin.otpSent
                            ? 'Verify & sign in'
                            : 'Send OTP'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={onPhoneLogin} className="space-y-3" noValidate>
                      <Field label="Mobile number" htmlFor="exist-phone">
                        <PhoneInput
                          id="exist-phone"
                          international
                          defaultCountry="IN"
                          value={phoneLogin.phone || undefined}
                          onChange={(value) => setPhoneLogin((current) => ({ ...current, phone: value ?? '' }))}
                          className="PhoneInputAccess"
                          numberInputProps={{
                            className: 'PhoneInputInput',
                            placeholder: 'Phone number',
                          }}
                        />
                      </Field>
                      <Field label="Password" htmlFor="exist-password">
                        <input
                          id="exist-password"
                          type="password"
                          autoComplete="current-password"
                          value={phoneLogin.password}
                          onChange={(event) =>
                            setPhoneLogin((current) => ({ ...current, password: event.target.value }))
                          }
                          className={inputClass()}
                          placeholder="Your password"
                        />
                      </Field>
                      <p className="text-xs text-ink-faint">
                        If you haven’t set a password yet, we’ll email a setup link after you try signing in.
                      </p>
                      {statusCopy && (
                        <p className="rounded-2xl border border-brand/15 bg-brand-soft px-4 py-2.5 text-sm text-ink">
                          {statusCopy}
                        </p>
                      )}
                      {error && <p className="text-sm text-red-600">{error}</p>}
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full rounded-full bg-brand px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
                      >
                        {submitting ? 'Signing in…' : 'Sign in'}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string
  htmlFor: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="block text-sm" htmlFor={htmlFor}>
      <span className="font-medium text-ink">{label}</span>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </label>
  )
}

function inputClass(error?: string) {
  return `w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-brand/50 focus:ring-2 focus:ring-brand/15 ${
    error ? 'border-red-400' : 'border-ink/12'
  }`
}
