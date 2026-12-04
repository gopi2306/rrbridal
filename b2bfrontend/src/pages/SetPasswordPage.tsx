import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAccess } from '@/context/AccessContext'
import { ApiRequestError } from '@/lib/api'
import { PageHero } from '@/components/layout/PageHero'

export function SetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const navigate = useNavigate()
  const { setPassword } = useAccess()
  const [password, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!token) {
      setError('This password link is missing a token.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await setPassword(password, token)
      navigate('/', { replace: true })
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to set password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHero title="Set password" subtitle="Create a password for mobile sign-in next time." />
      <section className="mx-auto max-w-md page-x py-12">
        {!token ? (
          <p className="text-sm text-ink-muted">
            This link is incomplete.{' '}
            <Link to="/" className="font-semibold text-brand">
              Return home
            </Link>
          </p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4 rounded-3xl border border-ink/8 bg-surface p-6 shadow-soft">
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
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save & continue'}
            </button>
          </form>
        )}
      </section>
    </>
  )
}
