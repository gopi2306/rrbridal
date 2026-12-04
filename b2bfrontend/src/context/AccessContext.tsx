import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ApiRequestError,
  fetchAccessSession,
  loginWithPhone,
  logoutAccess,
  requestEmailOtp,
  setAccessPassword,
  submitAccessRequest,
  unlockAccess,
  verifyEmailOtp,
  type AccessSession,
} from '@/lib/api'

interface AccessContextValue {
  ready: boolean
  session: AccessSession | null
  pricesVisible: boolean
  gateMessage: string
  pendingPasswordPrompt: boolean
  clearPasswordPrompt: () => void
  refresh: () => Promise<void>
  requestAccess: (input: {
    businessName: string
    contactName: string
    email: string
    phone: string
    city: string
  }) => Promise<string>
  unlock: (token: string) => Promise<void>
  signInWithPhone: (phone: string, password: string) => Promise<AccessSession & { needsPasswordSetup?: boolean; message?: string }>
  requestOtp: (email: string) => Promise<{ ok: boolean; emailed: boolean; message: string }>
  verifyOtp: (email: string, code: string) => Promise<AccessSession>
  setPassword: (password: string, token?: string) => Promise<void>
  logout: () => Promise<void>
}

const AccessContext = createContext<AccessContextValue | null>(null)

const REVOKED_COPY =
  'This catalogue is currently closed for this account. If you still need access, send a new request and we’ll review it.'

function isSameSession(current: AccessSession | null, next: AccessSession) {
  if (!current?.authenticated || !next.authenticated) return false
  return (
    current.email === next.email &&
    current.accessLevel === next.accessLevel &&
    current.pricesVisible === next.pricesVisible &&
    current.businessName === next.businessName &&
    current.contactName === next.contactName &&
    current.phone === next.phone &&
    current.city === next.city &&
    current.hasPassword === next.hasPassword &&
    current.needsPassword === next.needsPassword &&
    current.needsPasswordSetup === next.needsPasswordSetup
  )
}

export function AccessProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<AccessSession | null>(null)
  const [gateMessage, setGateMessage] = useState('')
  const [pendingPasswordPrompt, setPendingPasswordPrompt] = useState(false)
  /** Bumps on logout so in-flight session refreshes cannot restore a cleared session. */
  const authEpochRef = useRef(0)

  const refresh = useCallback(async () => {
    const epoch = authEpochRef.current
    try {
      const next = await fetchAccessSession()
      if (epoch !== authEpochRef.current) return
      if (next.authenticated) {
        setSession((prev) => (isSameSession(prev, next) ? prev : next))
      } else {
        setSession(null)
      }
      if (!next.authenticated) setGateMessage('')
    } catch (reason) {
      if (epoch !== authEpochRef.current) return
      setSession(null)
      if (reason instanceof ApiRequestError && reason.code === 'ACCESS_REVOKED') {
        setGateMessage(reason.message || REVOKED_COPY)
      }
    } finally {
      if (epoch === authEpochRef.current) setReady(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onFocus = () => {
      void refresh()
    }
    window.addEventListener('focus', onFocus)
    const timer = window.setInterval(() => {
      void refresh()
    }, 30_000)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.clearInterval(timer)
    }
  }, [refresh])

  const requestAccess = useCallback(async (input: {
    businessName: string
    contactName: string
    email: string
    phone: string
    city: string
  }) => {
    try {
      const result = await submitAccessRequest(input)
      setGateMessage(result.message)
      return result.message
    } catch (reason) {
      if (reason instanceof ApiRequestError) {
        setGateMessage(reason.message)
        throw reason
      }
      throw reason
    }
  }, [])

  const unlock = useCallback(async (token: string) => {
    const next = await unlockAccess(token)
    authEpochRef.current += 1
    setSession(next.authenticated ? next : null)
    setGateMessage('')
    if (next.authenticated && !next.hasPassword) setPendingPasswordPrompt(true)
  }, [])

  const signInWithPhone = useCallback(async (phone: string, password: string) => {
    const next = await loginWithPhone(phone, password)
    if (next.authenticated) {
      authEpochRef.current += 1
      setSession(next)
      setGateMessage('')
    }
    return next
  }, [])

  const requestOtp = useCallback(async (email: string) => requestEmailOtp(email), [])

  const verifyOtp = useCallback(async (email: string, code: string) => {
    const next = await verifyEmailOtp(email, code)
    if (next.authenticated) {
      authEpochRef.current += 1
      setSession(next)
      setGateMessage('')
      if (next.needsPassword || !next.hasPassword) setPendingPasswordPrompt(true)
    }
    return next
  }, [])

  const setPassword = useCallback(async (password: string, token?: string) => {
    const next = await setAccessPassword(password, token)
    if (next.authenticated) {
      authEpochRef.current += 1
      setSession(next)
      setPendingPasswordPrompt(false)
    }
  }, [])

  const logout = useCallback(async () => {
    authEpochRef.current += 1
    setSession(null)
    setPendingPasswordPrompt(false)
    setGateMessage('')
    try {
      await logoutAccess()
    } finally {
      setSession(null)
      setPendingPasswordPrompt(false)
      setGateMessage('')
    }
  }, [])

  const clearPasswordPrompt = useCallback(() => setPendingPasswordPrompt(false), [])

  const value = useMemo(
    () => ({
      ready,
      session,
      pricesVisible: session?.accessLevel === 'full',
      gateMessage,
      pendingPasswordPrompt,
      clearPasswordPrompt,
      refresh,
      requestAccess,
      unlock,
      signInWithPhone,
      requestOtp,
      verifyOtp,
      setPassword,
      logout,
    }),
    [
      ready,
      session,
      gateMessage,
      pendingPasswordPrompt,
      clearPasswordPrompt,
      refresh,
      requestAccess,
      unlock,
      signInWithPhone,
      requestOtp,
      verifyOtp,
      setPassword,
      logout,
    ],
  )

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
}

export function useAccess() {
  const value = useContext(AccessContext)
  if (!value) throw new Error('useAccess must be used within AccessProvider')
  return value
}
