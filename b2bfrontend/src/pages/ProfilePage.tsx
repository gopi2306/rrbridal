import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AccountPageHeader } from '@/components/layout/AccountPageHeader'
import { useAccess } from '@/context/AccessContext'
import { ApiRequestError } from '@/lib/api'

export function ProfilePage() {
  const navigate = useNavigate()
  const { session, setPassword, refresh, logout } = useAccess()
  const [password, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await setPassword(password)
      await refresh()
      setValue('')
      setConfirm('')
      setMessage('Password updated.')
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to update password.')
    } finally {
      setBusy(false)
    }
  }

  const onSignOut = async () => {
    setSigningOut(true)
    try {
      await logout()
      navigate('/', { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="pb-16">
      <AccountPageHeader
        eyebrow="Account"
        title="Profile"
        subtitle="Your signed-in retailer details. Password is the only field you can change here."
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Profile' }]}
      />

      <section className="mx-auto max-w-container-max px-margin-mobile py-8 md:px-margin-desktop md:py-10">
        <div className="overflow-hidden rounded-[1.35rem] border border-outline/70 bg-white">
          <div className="border-b border-outline/50 bg-[linear-gradient(180deg,#f8f6f3_0%,#ffffff_100%)] px-5 py-4 md:px-6">
            <p className="label-caps text-brand">Account</p>
            <h2 className="mt-1 font-accent text-2xl font-medium tracking-tight text-ink md:text-3xl">
              {session?.businessName || session?.contactName || 'Retailer profile'}
            </h2>
          </div>
          <dl className="grid gap-3 px-5 py-5 sm:grid-cols-2 lg:grid-cols-3 md:gap-4 md:px-6">
            <Item label="Business" value={session?.businessName} />
            <Item label="Contact" value={session?.contactName} />
            <Item label="Email" value={session?.email} />
            <Item label="Phone" value={session?.phone} />
            <Item label="City" value={session?.city} />
            <Item
              label="Access"
              value={session?.accessLevel === 'full' ? 'Full (prices visible)' : 'Catalogue'}
            />
          </dl>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <form
            onSubmit={onSubmit}
            className="space-y-4 overflow-hidden rounded-[1.35rem] border border-outline/70 bg-white p-5 sm:p-6"
          >
            <div>
              <p className="label-caps text-brand">Security</p>
              <h2 className="mt-1 font-accent text-2xl font-medium tracking-tight text-ink">
                {session?.hasPassword ? 'Change password' : 'Create password'}
              </h2>
            </div>
            <label className="block text-sm">
              <span className="font-medium text-ink">New password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setValue(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-outline bg-canvas-warm/30 px-3.5 py-2.5 text-sm outline-none transition focus:border-brand/50 focus:bg-white focus:ring-2 focus:ring-brand/15"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-ink">Confirm password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-outline bg-canvas-warm/30 px-3.5 py-2.5 text-sm outline-none transition focus:border-brand/50 focus:bg-white focus:ring-2 focus:ring-brand/15"
              />
            </label>
            {message && <p className="text-sm text-emerald-700">{message}</p>}
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save password'}
            </button>
          </form>

          <div className="flex flex-col justify-between overflow-hidden rounded-[1.35rem] border border-outline/70 bg-obsidian p-5 text-white sm:p-6">
            <div>
              <p className="label-caps text-brand">Session</p>
              <h2 className="mt-1 font-accent text-2xl font-medium tracking-tight">Sign out</h2>
              <p className="mt-2 max-w-md text-sm text-white/55">
                Sign out on this device. You can sign back in anytime with email OTP or mobile password.
              </p>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void onSignOut()}
              className="mt-8 self-start rounded-full border border-white/25 px-5 py-3 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10 disabled:opacity-60"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

function Item({ label, value }: { label: string; value?: string }) {
  return (
    <div className="rounded-xl bg-canvas-warm/40 px-3.5 py-3">
      <dt className="text-[11px] uppercase tracking-[0.12em] text-ink-faint">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-ink">{value || '—'}</dd>
    </div>
  )
}
