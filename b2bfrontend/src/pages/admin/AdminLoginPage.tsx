import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminLogin, ApiRequestError } from '@/lib/api'
import { useSiteContent } from '@/context/SiteContentContext'
import { mediaSrc } from '@/lib/media'
import { AccessDecor, Ornament } from '@/components/access/AccessDecor'

const INPUT =
  'w-full rounded-sm border border-ink/20 bg-white px-4 py-3.5 text-sm text-ink outline-none transition placeholder:text-ink-faint/70 hover:border-ink/40 focus:border-brand focus:ring-2 focus:ring-brand/15'

export function AdminLoginPage() {
  const navigate = useNavigate()
  const { branding } = useSiteContent()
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
    <div className="fixed inset-0 overflow-hidden bg-white">
      <AccessDecor />

      <div className="relative flex h-full flex-col">
        {/* Fixed header: logo + ornament */}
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
            <h1 className="font-accent text-4xl font-medium not-italic leading-tight text-brand sm:text-5xl">
              Admin Console
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Manage access, catalogue publish, and enquiries.
            </p>

            <form onSubmit={onSubmit} className="mt-8 space-y-4">
              <div>
                <label htmlFor="admin-email" className="text-xs font-medium uppercase tracking-[0.1em] text-ink">
                  Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={`${INPUT} mt-1.5`}
                  placeholder="admin@example.com"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="text-xs font-medium uppercase tracking-[0.1em] text-ink">
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={`${INPUT} mt-1.5`}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p className="border-l-2 border-red-500 bg-red-50/80 px-4 py-3 text-sm leading-relaxed text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-wave btn-wave-dark w-full rounded-sm bg-brand px-6 py-4 text-sm font-medium uppercase tracking-[0.14em] text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Signing in…' : 'Enter console'}
              </button>
            </form>
          </main>
        </div>
      </div>
    </div>
  )
}
