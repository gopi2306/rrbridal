import { useState, type FormEvent } from 'react'
import { useAccess } from '@/context/AccessContext'
import { ApiRequestError } from '@/lib/api'

export function PasswordPromptModal() {
  const { setPassword, clearPasswordPrompt } = useAccess()
  const [password, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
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
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? reason.message : 'Unable to save password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-surface p-6 shadow-elevated">
        <h2 className="font-accent text-2xl font-semibold text-ink">Create your password</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Set a password for easier sign-in next time with your mobile number.
        </p>
        <form onSubmit={onSubmit} className="mt-5 space-y-3">
          <label className="block text-sm">
            <span className="font-medium text-ink">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-ink/12 bg-canvas px-3.5 py-2.5 text-sm outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-ink">Confirm password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-ink/12 bg-canvas px-3.5 py-2.5 text-sm outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {busy ? 'Saving…' : 'Save password'}
          </button>
        </form>
        <button
          type="button"
          onClick={clearPasswordPrompt}
          className="mt-4 w-full text-center text-xs text-ink-faint hover:text-ink-muted"
        >
          Not now — you can set this later in profile settings
        </button>
      </div>
    </div>
  )
}
