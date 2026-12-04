import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHero } from '@/components/layout/PageHero'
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
    <>
      <PageHero
        title="Profile"
        subtitle="Your signed-in account details. Password is the only field you can change here."
        breadcrumb={[
          { label: 'Home', href: '/' },
          { label: 'Profile' },
        ]}
      />
      <section className="mx-auto max-w-2xl page-x py-12">
        <div className="rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft">
          <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-ink-faint">Account</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Item label="Business" value={session?.businessName} />
            <Item label="Contact" value={session?.contactName} />
            <Item label="Email" value={session?.email} />
            <Item label="Phone" value={session?.phone} />
            <Item label="City" value={session?.city} />
            <Item label="Access" value={session?.accessLevel === 'full' ? 'Full (prices)' : 'Catalogue'} />
          </dl>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4 rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft">
          <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-ink-faint">
            {session?.hasPassword ? 'Change password' : 'Create password'}
          </h2>
          <label className="block text-sm">
            <span className="font-medium text-ink">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-ink/12 px-3.5 py-2.5 text-sm outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-ink">Confirm password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-ink/12 px-3.5 py-2.5 text-sm outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
          </label>
          {message && <p className="text-sm text-emerald-700">{message}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {busy ? 'Saving…' : 'Save password'}
          </button>
        </form>

        <div className="mt-6 rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft">
          <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-ink-faint">Session</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Sign out on this device. You can sign back in anytime with email OTP or mobile password.
          </p>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void onSignOut()}
            className="mt-4 rounded-full border border-ink/15 px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink/30 hover:bg-canvas-warm disabled:opacity-60"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </section>
    </>
  )
}

function Item({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value || '—'}</dd>
    </div>
  )
}
