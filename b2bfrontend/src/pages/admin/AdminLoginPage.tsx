import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminLogin, ApiRequestError } from '@/lib/api'

export function AdminLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await adminLogin(email.trim(), password)
      navigate('/admin')
    } catch (reason) {
      if (reason instanceof ApiRequestError) {
        const looksLikeValidation =
          /must be longer|min|character|password must|email must/i.test(reason.message)
        setError(
          reason.status === 401 || reason.status === 400 || looksLikeValidation
            ? 'Invalid email or password'
            : reason.message,
        )
      } else {
        setError('Unable to sign in')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#14110f] px-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(233,30,140,0.28),transparent_40%),radial-gradient(circle_at_80%_80%,rgba(184,134,11,0.12),transparent_35%)]" />
      <form
        onSubmit={onSubmit}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#1c1816] p-8 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)]"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-brand">Admin</p>
        <h1 className="mt-3 font-accent text-4xl font-semibold text-white">Sign in</h1>
        <p className="mt-2 text-sm text-white/45">Manage access, catalogue publish, and enquiries.</p>

        <label className="mt-8 block text-sm text-white/70">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-brand/50 focus:ring-2 focus:ring-brand/20"
            placeholder="admin@example.com"
          />
        </label>
        <label className="mt-4 block text-sm text-white/70">
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-brand/50 focus:ring-2 focus:ring-brand/20"
            placeholder="••••••••"
          />
        </label>
        {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="mt-7 w-full rounded-full bg-brand px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {submitting ? 'Signing in…' : 'Enter console'}
        </button>
      </form>
    </div>
  )
}
