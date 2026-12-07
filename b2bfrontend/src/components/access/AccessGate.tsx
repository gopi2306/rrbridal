import { useEffect, useMemo, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import PhoneInput, { isValidPhoneNumber } from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import { useAccess } from '@/context/AccessContext'
import { useSiteContent } from '@/context/SiteContentContext'
import { ApiRequestError } from '@/lib/api'
import { mediaSrc } from '@/lib/media'
import { PasswordPromptModal } from '@/components/access/PasswordPromptModal'
import { AccessDecor, Ornament } from '@/components/access/AccessDecor'

type FormState = {
  businessName: string
  contactName: string
  email: string
  phone: string
  city: string
}

type FieldErrors = Partial<Record<keyof FormState, string>>
type Step = 'welcome' | 'email' | 'phone' | 'request'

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
  const [step, setStep] = useState<Step>('welcome')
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

  const go = (next: Step) => {
    setStep(next)
    setError('')
    setNotice('')
  }

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center overflow-hidden bg-white text-sm text-ink-muted">
        <span className="flex items-center gap-3">
          <Spinner className="h-4 w-4 text-brand" /> Loading…
        </span>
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
    <div className="fixed inset-0 z-[90] overflow-hidden bg-white">
      <AccessDecor />

      <div className="relative flex h-full flex-col">
        {/* Fixed header: logo + ornament stay put while the form scrolls */}
        <header className="shrink-0 px-6 pb-3 pt-4 text-center sm:pt-5">
          <img
            src={mediaSrc(branding.logoUrl)}
            alt={branding.name}
            className="mx-auto h-16 w-auto max-w-[70%] object-contain sm:h-24"
          />
          <Ornament />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <main className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-6 py-8 sm:py-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              {step === 'welcome' && (
                <>
                  <Heading title="Welcome" subtitle="Sign in with your email or mobile number, or request an invite first." />
                  <div className="mt-8 space-y-3">
                    <PrimaryButton onClick={() => go('email')}>Continue with email</PrimaryButton>
                    <OutlineButton onClick={() => go('phone')}>Continue with mobile number</OutlineButton>
                  </div>
                  <Divider />
                  <div className="text-center">
                    <LinkButton onClick={() => go('request')}>New here? Request an invite</LinkButton>
                    <p className="mt-3 text-xs text-ink-muted">After approval you can access the website.</p>
                  </div>
                  <Messages statusCopy={statusCopy} error={error} />
                </>
              )}

              {step === 'email' && (
                <>
                  <BackLink onClick={() => go('welcome')} />
                  <Heading
                    title="Sign in with email"
                    subtitle={
                      emailLogin.otpSent
                        ? `We sent a 6-digit code to ${emailLogin.email.trim()}. Enter it below to continue.`
                        : 'Enter your approved email address and we will send you a 6-digit code.'
                    }
                  />
                  <form
                    onSubmit={emailLogin.otpSent ? onVerifyOtp : onRequestOtp}
                    className="mt-8 space-y-4"
                    noValidate
                  >
                    <Field label="Email" htmlFor="exist-email">
                      <IconInput
                        icon={<IconMail />}
                        id="exist-email"
                        type="email"
                        autoComplete="email"
                        value={emailLogin.email}
                        onChange={(event) =>
                          setEmailLogin((current) => ({ ...current, email: event.target.value, otpSent: false, code: '' }))
                        }
                        placeholder="Approved email address"
                      />
                    </Field>
                    {emailLogin.otpSent && (
                      <Field label="6-digit code" htmlFor="exist-otp">
                        <IconInput
                          icon={<IconKey />}
                          id="exist-otp"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          autoFocus
                          maxLength={6}
                          value={emailLogin.code}
                          onChange={(event) =>
                            setEmailLogin((current) => ({ ...current, code: event.target.value.replace(/\D/g, '') }))
                          }
                          className="tracking-[0.5em]"
                          placeholder="······"
                        />
                      </Field>
                    )}
                    <Messages statusCopy={statusCopy} error={error} />
                    <SubmitButton
                      submitting={submitting}
                      busy="Please wait…"
                      idle={emailLogin.otpSent ? 'Verify & sign in' : 'Send code'}
                    />
                    {emailLogin.otpSent && (
                      <div className="text-center">
                        <LinkButton
                          onClick={() => {
                            setEmailLogin((current) => ({ ...current, otpSent: false, code: '' }))
                            setNotice('')
                            setError('')
                          }}
                        >
                          Didn&apos;t get it? Send a new code
                        </LinkButton>
                      </div>
                    )}
                  </form>
                  <Divider />
                  <div className="text-center">
                    <LinkButton onClick={() => go('phone')}>Use mobile number &amp; password instead</LinkButton>
                  </div>
                </>
              )}

              {step === 'phone' && (
                <>
                  <BackLink onClick={() => go('welcome')} />
                  <Heading title="Sign in with mobile" subtitle="Enter your mobile number and password to continue." />
                  <form onSubmit={onPhoneLogin} className="mt-8 space-y-4" noValidate>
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
                      <IconInput
                        icon={<IconKey />}
                        id="exist-password"
                        type="password"
                        autoComplete="current-password"
                        value={phoneLogin.password}
                        onChange={(event) =>
                          setPhoneLogin((current) => ({ ...current, password: event.target.value }))
                        }
                        placeholder="Your password"
                      />
                    </Field>
                    <Messages statusCopy={statusCopy} error={error} />
                    <SubmitButton submitting={submitting} idle="Sign in" busy="Signing in…" />
                  </form>
                  <Divider />
                  <div className="text-center">
                    <LinkButton onClick={() => go('email')}>Get a 6-digit code by email instead</LinkButton>
                  </div>
                </>
              )}

              {step === 'request' && (
                <>
                  <BackLink onClick={() => go('welcome')} />
                  <Heading title="Request an invite" subtitle="After approval you can access the website." />
                  <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
                    <Field label="Name / organisation" error={fieldErrors.businessName} htmlFor="access-business">
                      <IconInput
                        icon={<IconBuilding />}
                        id="access-business"
                        type="text"
                        autoComplete="organization"
                        value={form.businessName}
                        onChange={(event) => setField('businessName', event.target.value)}
                        invalid={!!fieldErrors.businessName}
                        placeholder="Name or business"
                      />
                    </Field>

                    <Field label="Contact name" error={fieldErrors.contactName} htmlFor="access-contact">
                      <IconInput
                        icon={<IconUser />}
                        id="access-contact"
                        type="text"
                        autoComplete="name"
                        value={form.contactName}
                        onChange={(event) => setField('contactName', event.target.value)}
                        invalid={!!fieldErrors.contactName}
                        placeholder="Contact person"
                      />
                    </Field>

                    <Field label="Email" error={fieldErrors.email} htmlFor="access-email">
                      <IconInput
                        icon={<IconMail />}
                        id="access-email"
                        type="email"
                        autoComplete="email"
                        value={form.email}
                        onChange={(event) => setField('email', event.target.value)}
                        invalid={!!fieldErrors.email}
                        placeholder="Email address"
                      />
                    </Field>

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

                    <Field label="City" error={fieldErrors.city} htmlFor="access-city">
                      <IconInput
                        icon={<IconPin />}
                        id="access-city"
                        type="text"
                        autoComplete="address-level2"
                        value={form.city}
                        onChange={(event) => setField('city', event.target.value)}
                        invalid={!!fieldErrors.city}
                        placeholder="City"
                      />
                    </Field>

                    <Messages statusCopy={statusCopy} error={error} />
                    <SubmitButton submitting={submitting} idle="Request access" busy="Sending…" />
                  </form>
                  <Divider />
                  <div className="text-center">
                    <LinkButton onClick={() => go('email')}>Already approved? Sign in</LinkButton>
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
        </div>
      </div>
    </div>
  )
}

/* ---------- UI helpers ---------- */

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="font-accent text-4xl font-medium not-italic leading-tight text-brand sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">{subtitle}</p>
    </div>
  )
}

function Divider() {
  return <div className="my-8 border-t border-ink/15" />
}

function PrimaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-wave btn-wave-dark w-full rounded-sm bg-brand px-6 py-4 text-sm font-medium uppercase tracking-[0.14em] text-white"
    >
      <span className="relative z-[1]">{children}</span>
    </button>
  )
}

function OutlineButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-wave w-full rounded-sm border border-ink/30 bg-white px-6 py-4 text-sm font-medium uppercase tracking-[0.14em] text-ink transition-colors duration-500 hover:border-brand hover:bg-brand hover:text-white hover:delay-200"
    >
      <span className="relative z-[1]">{children}</span>
    </button>
  )
}

function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-sm text-ink underline decoration-ink/30 underline-offset-4 transition hover:text-brand hover:decoration-brand"
    >
      {children}
    </button>
  )
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-6 inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-ink-muted transition hover:text-brand"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
        <path d="M19 12H5M11 6l-6 6 6 6" />
      </svg>
      Back
    </button>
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
  children: ReactNode
}) {
  return (
    <div className="block text-sm">
      <label className="text-xs font-medium uppercase tracking-[0.1em] text-ink" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  )
}

type IconInputProps = InputHTMLAttributes<HTMLInputElement> & {
  icon: ReactNode
  invalid?: boolean
}

function IconInput({ icon, invalid, className = '', ...props }: IconInputProps) {
  return (
    <div className="group relative">
      <span
        className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors ${
          invalid ? 'text-red-400' : 'text-ink-faint group-focus-within:text-brand'
        }`}
      >
        {icon}
      </span>
      <input
        {...props}
        className={`w-full rounded-sm border bg-white py-3.5 pl-10 pr-3.5 text-sm text-ink outline-none transition placeholder:text-ink-faint/70 hover:border-ink/40 focus:border-brand focus:ring-2 focus:ring-brand/15 ${
          invalid ? 'border-red-400' : 'border-ink/20'
        } ${className}`}
      />
    </div>
  )
}

function Messages({ statusCopy, error }: { statusCopy: string; error: string }) {
  return (
    <AnimatePresence>
      {statusCopy && (
        <motion.p
          key="status"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="mt-4 flex items-start gap-2.5 border-l-2 border-brand bg-white/70 px-4 py-3 text-sm leading-relaxed text-ink"
        >
          <IconInfo className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span>{statusCopy}</span>
        </motion.p>
      )}
      {error && (
        <motion.p
          key="error"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="mt-3 flex items-start gap-2.5 border-l-2 border-red-500 bg-red-50/80 px-4 py-3 text-sm leading-relaxed text-red-700"
        >
          <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </motion.p>
      )}
    </AnimatePresence>
  )
}

function SubmitButton({ submitting, idle, busy }: { submitting: boolean; idle: string; busy: string }) {
  return (
    <button
      type="submit"
      disabled={submitting}
      className="btn-wave btn-wave-dark flex w-full items-center justify-center gap-2 rounded-sm bg-brand px-6 py-4 text-sm font-medium uppercase tracking-[0.14em] text-white disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="relative z-[1] inline-flex items-center justify-center gap-2">
        {submitting ? (
          <>
            <Spinner className="h-4 w-4" /> {busy}
          </>
        ) : (
          idle
        )}
      </span>
    </button>
  )
}

function Spinner({ className = '' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/* ---------- Icons (inline, stroke-based) ---------- */

function Svg({ className = 'h-[1.1rem] w-[1.1rem]', children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const IconBuilding = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M3 21h18M8 8h2M8 12h2M8 16h2" />
  </Svg>
)
const IconUser = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </Svg>
)
const IconMail = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </Svg>
)
const IconPin = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </Svg>
)
const IconKey = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 9-9M16 7l3 3M14 9l2 2" />
  </Svg>
)
const IconInfo = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Svg>
)
