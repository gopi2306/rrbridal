import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAccess } from '@/context/AccessContext'
import { ApiRequestError } from '@/lib/api'

export function UnlockPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { unlock } = useAccess()
  const [error, setError] = useState('')

  useEffect(() => {
    const token = params.get('token')
    if (!token) {
      setError('This access link is missing. Please use the link from your email.')
      return
    }
    unlock(token)
      .then(() => navigate('/', { replace: true }))
      .catch((reason: unknown) => {
        setError(reason instanceof ApiRequestError ? reason.message : 'This access link could not be opened.')
      })
  }, [params, unlock, navigate])

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6">
      <div className="orb -left-24 -top-24 h-96 w-96 bg-brand/25" aria-hidden />
      <div className="orb -bottom-24 -right-24 h-96 w-96 bg-violet/30" aria-hidden />
      <div className="glass-strong relative max-w-md rounded-[2rem] px-8 py-10 text-center sm:px-10">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand shadow-[0_12px_28px_-8px_rgba(236,42,147,0.7)]">
          {error ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M12 8v5M12 17h.01" />
              <circle cx="12" cy="12" r="9" />
            </svg>
          ) : (
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          )}
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Opening your catalogue</h1>
        <p className="mt-3 text-sm text-ink-muted">{error || 'Just a moment while we confirm your access.'}</p>
      </div>
    </div>
  )
}
