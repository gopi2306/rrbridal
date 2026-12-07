import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { adminLogout, adminMe, type StaffRole } from '@/lib/api'
import { AdminHeaderSlotContext } from './admin-ui'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

const ICONS: Record<string, ReactNode> = {
  '/admin': (
    <Icon>
      <path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  ),
  '/admin/catalogue': (
    <Icon>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Icon>
  ),
  '/admin/colour-inventory': (
    <Icon>
      <circle cx="8" cy="9" r="3.25" />
      <circle cx="15.5" cy="8" r="3.25" />
      <circle cx="12" cy="14.5" r="3.25" />
    </Icon>
  ),
  '/admin/content': (
    <Icon>
      <path d="M4 5h16M4 10h10M4 15h16M4 20h10" />
    </Icon>
  ),
  '/admin/enquiries': (
    <Icon>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
    </Icon>
  ),
  '/admin/quotations': (
    <Icon>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </Icon>
  ),
  '/admin/orders': (
    <Icon>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </Icon>
  ),
  '/admin/staff': (
    <Icon>
      <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M21 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </Icon>
  ),
  '/admin/settings': (
    <Icon>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </Icon>
  ),
}

const NAV = [
  { to: '/admin', label: 'Access', hint: 'Requests & approvals' },
  { to: '/admin/catalogue', label: 'Catalogue', hint: 'Publish to storefront' },
  { to: '/admin/colour-inventory', label: 'Colour Inventory', hint: 'Stock by colour' },
  { to: '/admin/content', label: 'Content', hint: 'Homepage & about' },
  { to: '/admin/enquiries', label: 'Enquiries', hint: 'Store-wise logs' },
  { to: '/admin/quotations', label: 'Quotations', hint: 'GST quote PDFs' },
  { to: '/admin/orders', label: 'Orders', hint: 'Paid orders & invoices' },
  { to: '/admin/staff', label: 'Staff', hint: 'Create & share logins' },
  { to: '/admin/settings', label: 'Settings', hint: 'Session & contact' },
]

const ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  admin: ['/admin', '/admin/catalogue', '/admin/colour-inventory', '/admin/content', '/admin/enquiries', '/admin/quotations', '/admin/orders', '/admin/staff', '/admin/settings'],
  order_manager: ['/admin', '/admin/enquiries', '/admin/quotations', '/admin/orders'],
  catalogue_manager: ['/admin/catalogue', '/admin/colour-inventory', '/admin/content'],
  sales_staff: ['/admin/catalogue', '/admin/enquiries', '/admin/quotations', '/admin/orders'],
}

const ROLE_BADGE: Record<StaffRole, string> = {
  admin: 'Full Admin',
  order_manager: 'Order Manager',
  catalogue_manager: 'Catalogue',
  sales_staff: 'Sales Staff',
}

export function AdminLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [ready, setReady] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<StaffRole>('admin')
  const [allowed, setAllowed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)

  useEffect(() => {
    adminMe()
      .then((user) => {
        setEmail(user.email)
        setRole(user.role || 'admin')
        setName(user.name || '')
        setAllowed(true)
      })
      .catch(() => setAllowed(false))
      .finally(() => setReady(true))
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!ready || !allowed) return
    const previousOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [ready, allowed])

  if (!ready) {
    return (
      <div className="admin-root relative flex min-h-dvh items-center justify-center bg-obsidian text-sm text-white/60">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-brand" />
      </div>
    )
  }
  if (!allowed) return <Navigate to="/admin/login" replace />

  const permittedRoutes = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.admin
  const isPermitted = permittedRoutes.some((route) =>
    route === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(route)
  )

  if (!isPermitted) {
    const fallback = permittedRoutes[0] || '/admin'
    return <Navigate to={fallback} replace />
  }

  const allowedNav = NAV.filter((item) => permittedRoutes.includes(item.to))
  const currentNav =
    allowedNav.find((item) => (item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to))) ??
    allowedNav[0]
  const initial = (name || email || 'A').trim().charAt(0).toUpperCase()

  const NavLinks = ({ isMobile = false }: { isMobile?: boolean }) => (
    <nav className="space-y-1.5">
      {allowedNav.map((item) => {
        const active = item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to)
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition ${
              active
                ? 'bg-brand text-white shadow-[0_10px_24px_-10px_rgba(236,42,147,0.8)]'
                : 'text-white/60 hover:bg-white/[0.07] hover:text-white'
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                active
                  ? 'bg-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]'
                  : 'bg-white/[0.06] text-white/70 group-hover:bg-white/[0.12]'
              }`}
            >
              {ICONS[item.to]}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold leading-tight">{item.label}</span>
              <span
                className={`mt-0.5 truncate text-[11px] leading-tight ${
                  active ? 'text-white/75' : 'text-white/35 group-hover:text-white/50'
                }`}
              >
                {item.hint}
              </span>
            </span>
            {isMobile && active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white" aria-hidden />}
          </Link>
        )
      })}
    </nav>
  )

  const signOut = async () => {
    try {
      await adminLogout()
    } finally {
      navigate('/admin/login')
    }
  }

  const SignOutButton = () => (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium text-white/60 transition hover:bg-white/[0.07] hover:text-white cursor-pointer"
      onClick={() => void signOut()}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06]">
        <Icon>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        </Icon>
      </span>
      Sign out
    </button>
  )

  return (
    <div className="admin-root fixed inset-0 overflow-hidden bg-white text-ink lg:grid lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-0">
      <aside className="relative z-10 hidden h-full min-h-0 p-3 lg:block">
        <div className="glass-dark relative flex h-full min-h-0 flex-col overflow-hidden rounded-[2rem] px-4 py-6 text-white">
          <div className="relative shrink-0 px-2 pb-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-base font-bold shadow-[0_10px_24px_-8px_rgba(236,42,147,0.8)]">
                {initial}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{name || 'Admin console'}</p>
                <p className="truncate text-[11px] text-white/45">{email}</p>
              </div>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
              {ROLE_BADGE[role] || 'Admin'}
            </span>
          </div>

          <div className="admin-sidebar-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
            <NavLinks />
          </div>

          <div className="relative shrink-0 border-t border-white/10 pt-4">
            <SignOutButton />
          </div>
        </div>
      </aside>

      <div className="relative z-10 flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        {/* Mobile header */}
        <header className="shrink-0 px-3 pt-3 lg:hidden">
          <div className="glass flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white">
                {initial}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight text-ink">{currentNav?.label ?? 'Admin'}</p>
                <p className="truncate text-[11px] text-ink-muted">{ROLE_BADGE[role] || 'Admin'} · {email}</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-glass rounded-xl px-3 py-2 text-xs font-semibold text-ink cursor-pointer"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? 'Close' : 'Menu'}
            </button>
          </div>
          {mobileOpen && (
            <div className="glass-dark admin-sidebar-scroll mt-2 max-h-[calc(100dvh-7rem)] space-y-3 overflow-y-auto rounded-2xl p-3">
              <NavLinks isMobile />
              <div className="border-t border-white/10 pt-2">
                <SignOutButton />
              </div>
            </div>
          )}
        </header>

        {/* Fixed page header: each page's title block is portaled in here */}
        <div ref={setHeaderSlot} className="shrink-0 px-4 pt-6 pb-5 sm:px-6 lg:px-8 lg:pt-8 empty:hidden" />

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 lg:px-8">
            <AdminHeaderSlotContext.Provider value={headerSlot}>
              <Outlet />
            </AdminHeaderSlotContext.Provider>
          </div>
        </main>
      </div>
    </div>
  )
}
