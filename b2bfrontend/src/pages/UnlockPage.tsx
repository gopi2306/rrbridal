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
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-6">
      <div className="max-w-md text-center">
        <h1 className="font-display text-3xl font-semibold text-ink">Opening your catalogue</h1>
        <p className="mt-3 text-sm text-ink-muted">{error || 'Just a moment while we confirm your access.'}</p>
      </div>
    </div>
  )
}
