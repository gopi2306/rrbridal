import { useEffect, useState, type FormEvent } from 'react'
import PhoneInput, { isValidPhoneNumber } from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import {
  adminCreateStaff,
  adminDeleteStaff,
  adminResetStaffPassword,
  adminStaff,
  ApiRequestError,
  type AdminStaff,
  type StaffRole,
} from '@/lib/api'
import {
  AdminButton,
  AdminEmpty,
  AdminInput,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
} from './admin-ui'

const ROLE_CONFIG: Record<StaffRole, { label: string; badge: string; desc: string }> = {
  admin: {
    label: 'Admin',
    badge: 'bg-purple-100 text-purple-800 border-purple-200',
    desc: 'Full access to all modules, settings & order alerts.',
  },
  order_manager: {
    label: 'Order Manager',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    desc: 'Orders, dispatch, customer access & receives order email alerts.',
  },
  catalogue_manager: {
    label: 'Catalogue',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    desc: 'Products, stock, categories and content.',
  },
  sales_staff: {
    label: 'Sales Staff',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    desc: 'View catalogue, enquiries and quotations.',
  },
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$'
  let value = ''
  for (let i = 0; i < 12; i += 1) value += alphabet[Math.floor(Math.random() * alphabet.length)]
  return value
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value)
}

export function AdminStaffPage() {
  const [rows, setRows] = useState<AdminStaff[]>([])
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const [form, setForm] = useState<{
    name: string
    email: string
    phone: string
    password: string
    role: StaffRole
  }>({
    name: '',
    email: '',
    phone: '',
    password: randomPassword(),
    role: 'order_manager',
  })

  const load = () => void adminStaff().then(setRows)

  useEffect(() => {
    load()
  }, [])

  const markCopied = (key: string) => {
    setCopied(key)
    window.setTimeout(() => setCopied(''), 1500)
  }

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const nameTrim = form.name.trim()
    if (!nameTrim || nameTrim.length < 2 || nameTrim.length > 50) {
      setError('Staff name must be between 2 and 50 characters.')
      return
    }
    if (!form.phone || !isValidPhoneNumber(form.phone)) {
      setError('Enter a valid phone number with country code.')
      return
    }
    if (form.password.length < 8 || form.password.length > 64) {
      setError('Password must be between 8 and 64 characters.')
      return
    }
    setBusy('create')
    try {
      const created = await adminCreateStaff({
        name: nameTrim,
        email: form.email.trim(),
        phone: form.phone,
        password: form.password,
        role: form.role,
      })
      setRows((current) => [created, ...current])
      setForm({ name: '', email: '', phone: '', password: randomPassword(), role: 'order_manager' })
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to create staff.')
    } finally {
      setBusy('')
    }
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Staff"
        title="Team logins"
        description="Create staff accounts with email, phone, and password. Copy credentials to share for admin sign-in."
      />

      <form
        onSubmit={onCreate}
        className="mb-6 grid gap-3 rounded-2xl border border-ink/[0.06] bg-surface p-5 sm:grid-cols-2"
      >
        <AdminInput
          value={form.name}
          minLength={2}
          maxLength={50}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          placeholder="Name (2-50 chars)"
          required
        />
        <AdminInput
          type="email"
          maxLength={80}
          value={form.email}
          onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
          placeholder="Email (max 80 chars)"
          required
        />
        <div className="sm:col-span-2">
          <PhoneInput
            international
            defaultCountry="IN"
            value={form.phone || undefined}
            onChange={(value) => setForm((current) => ({ ...current, phone: value ?? '' }))}
            className="PhoneInputAccess"
            numberInputProps={{ className: 'PhoneInputInput', placeholder: 'Phone number' }}
          />
        </div>
        <div className="sm:col-span-2 rounded-xl border border-ink/10 bg-stone-50/60 p-3.5 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <label className="text-xs font-semibold text-ink uppercase tracking-wider">
              Assigned Role
            </label>
            <span className="text-[11px] font-medium text-ink-muted">
              {form.role === 'admin' || form.role === 'order_manager'
                ? '🔔 Receives real-time order alert emails'
                : '🔕 Does not receive order emails'}
            </span>
          </div>
          <select
            value={form.role}
            onChange={(event) =>
              setForm((current) => ({ ...current, role: event.target.value as StaffRole }))
            }
            className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-xs text-ink outline-none focus:border-brand font-medium"
          >
            <option value="order_manager">
              Order Manager — Orders, Fulfillment Dispatch & Access (Gets Order Emails)
            </option>
            <option value="admin">
              Admin — Unrestricted Access to All Modules & Settings (Gets Order Emails)
            </option>
            <option value="catalogue_manager">
              Catalogue Manager — Products, Pricing, Stock & Banners
            </option>
            <option value="sales_staff">
              Sales Staff — Catalogue Browsing, Customer Enquiries & Quotes
            </option>
          </select>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {ROLE_CONFIG[form.role].desc}
          </p>
        </div>
        <div className="flex gap-2 sm:col-span-2">
          <AdminInput
            value={form.password}
            minLength={8}
            maxLength={64}
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
            placeholder="Password (8-64 chars)"
            className="flex-1"
            required
          />
          <AdminButton type="button" onClick={() => setForm((current) => ({ ...current, password: randomPassword() }))}>
            Generate
          </AdminButton>
        </div>
        {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
        <div className="sm:col-span-2">
          <AdminButton type="submit" disabled={busy === 'create'}>
            {busy === 'create' ? 'Creating…' : 'Create staff'}
          </AdminButton>
        </div>
      </form>

      <AdminPanel>
        <div className="hidden border-b border-ink/[0.05] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint md:grid md:grid-cols-[1.1fr_0.9fr_1.1fr_1fr_0.9fr_0.8fr] md:gap-3">
          <span>Name</span>
          <span>Role</span>
          <span>Email</span>
          <span>Phone</span>
          <span>Password</span>
          <span className="text-right">Actions</span>
        </div>

        {rows.length === 0 ? (
          <AdminEmpty>No staff accounts yet.</AdminEmpty>
        ) : (
          <AdminScrollBody>
            <ul className="divide-y divide-ink/[0.05]">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="grid items-center gap-3 px-5 py-4 md:grid-cols-[1.1fr_0.9fr_1.1fr_1fr_0.9fr_0.8fr] md:gap-3"
                >
                  <p className="font-medium text-ink">{row.name}</p>
                  <div>
                    {(() => {
                      const roleKey = row.role || 'order_manager'
                      const cfg = ROLE_CONFIG[roleKey] || ROLE_CONFIG.order_manager
                      return (
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${cfg.badge}`}
                        >
                          {cfg.label}
                        </span>
                      )
                    })()}
                  </div>
                  <CopyCell
                    value={row.email}
                    copied={copied === `${row.id}-email`}
                    onCopy={async () => {
                      await copyText(row.email)
                      markCopied(`${row.id}-email`)
                    }}
                  />
                  <CopyCell
                    value={row.phone}
                    copied={copied === `${row.id}-phone`}
                    onCopy={async () => {
                      await copyText(row.phone)
                      markCopied(`${row.id}-phone`)
                    }}
                  />
                  <CopyCell
                    value={row.sharedPassword}
                    copied={copied === `${row.id}-password`}
                    onCopy={async () => {
                      await copyText(row.sharedPassword)
                      markCopied(`${row.id}-password`)
                    }}
                  />
                  <div className="flex flex-wrap justify-start gap-2 md:justify-end">
                    <AdminButton
                      disabled={busy === row.id}
                      onClick={async () => {
                        const next = randomPassword()
                        setBusy(row.id)
                        try {
                          const updated = await adminResetStaffPassword(row.id, next)
                          setRows((current) => current.map((item) => (item.id === row.id ? updated : item)))
                          await copyText(next)
                          markCopied(`${row.id}-password`)
                        } finally {
                          setBusy('')
                        }
                      }}
                    >
                      Reset
                    </AdminButton>
                    <AdminButton
                      variant="danger"
                      disabled={busy === row.id}
                      onClick={async () => {
                        setBusy(row.id)
                        try {
                          await adminDeleteStaff(row.id)
                          setRows((current) => current.filter((item) => item.id !== row.id))
                        } finally {
                          setBusy('')
                        }
                      }}
                    >
                      Delete
                    </AdminButton>
                  </div>
                </li>
              ))}
            </ul>
          </AdminScrollBody>
        )}
      </AdminPanel>
    </section>
  )
}

function CopyCell({
  value,
  copied,
  onCopy,
}: {
  value: string
  copied: boolean
  onCopy: () => Promise<void>
}) {
  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className="group flex min-w-0 items-center gap-2 text-left text-sm text-ink-muted hover:text-ink"
      title="Copy"
    >
      <span className="truncate">{value}</span>
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-brand opacity-0 transition group-hover:opacity-100">
        {copied ? 'Copied' : 'Copy'}
      </span>
    </button>
  )
}
