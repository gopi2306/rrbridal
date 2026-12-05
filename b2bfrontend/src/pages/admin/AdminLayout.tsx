import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { adminLogout, adminMe, type StaffRole } from '@/lib/api'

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
      <div className="flex min-h-dvh items-center justify-center bg-[#14110f] text-sm text-white/50">
        Loading…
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

  const NavLinks = ({ isMobile = false }: { isMobile?: boolean }) => (
    <nav className={isMobile ? 'flex flex-col space-y-1.5' : 'space-y-1'}>
      {allowedNav.map((item) => {
        const active = item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to)
        return (
          <Link
            key={item.to}
            to={item.to}
            className={
              isMobile
                ? `group flex items-center justify-between rounded-xl px-3.5 py-2.5 transition ${
                    active
                      ? 'bg-white text-stone-900 font-semibold shadow-sm'
                      : 'bg-white/5 text-white/80 hover:bg-white/10 hover:text-white'
                  }`
                : `group flex flex-col rounded-xl px-3.5 py-3 transition ${
                    active ? 'bg-white/[0.08] text-white' : 'text-white/55 hover:bg-white/[0.04] hover:text-white/90'
                  }`
            }
          >
            <div className="flex flex-col">
              <span className={`text-sm ${isMobile && active ? 'font-semibold text-stone-900' : 'font-medium'}`}>
                {item.label}
              </span>
              <span
                className={`mt-0.5 text-[11px] ${
                  isMobile && active ? 'text-stone-500' : 'text-white/35 group-hover:text-white/45'
                }`}
              >
                {item.hint}
              </span>
            </div>
            {isMobile && active && (
              <span className="h-1.5 w-1.5 rounded-full bg-stone-900" aria-hidden="true" />
            )}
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

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#f3efe8] text-ink lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside
        className="hidden h-full min-h-0 flex-col overflow-hidden text-white lg:flex"
        style={{
          background: 'linear-gradient(175deg, #2a1c24 0%, #1f161c 38%, #171214 100%)',
        }}
      >
        <div className="relative flex h-full min-h-0 flex-col px-4 py-6">
          <div className="shrink-0 px-2 pb-6">
            <div className="flex items-center justify-between gap-2">
              <p className="font-accent text-2xl font-semibold text-white">Admin</p>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/80 uppercase tracking-wider">
                {ROLE_BADGE[role] || 'Admin'}
              </span>
            </div>
            {name && <p className="mt-1 text-xs font-medium text-white/80">{name}</p>}
            <p className="truncate text-[11px] text-white/40">{email}</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain admin-sidebar-scroll pr-1">
            <NavLinks />
          </div>
          <div className="shrink-0 border-t border-white/10 pt-4">
            <button
              type="button"
              className="w-full rounded-xl px-3.5 py-3 text-left text-sm text-white/50 transition hover:bg-white/[0.04] hover:text-white cursor-pointer"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-ink/[0.06] bg-[#f3efe8]/95 backdrop-blur-md lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="font-accent text-xl text-ink">Admin</p>
                <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                  {ROLE_BADGE[role] || 'Admin'}
                </span>
              </div>
              <p className="truncate text-xs text-ink-muted">{email}</p>
            </div>
            <button
              type="button"
              className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-xs font-medium text-ink shadow-xs cursor-pointer"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? 'Close' : 'Menu'}
            </button>
          </div>
          {mobileOpen && (
            <div
              className="space-y-4 border-t border-ink/[0.06] px-4 py-4 max-h-[calc(100vh-4.5rem)] overflow-y-auto admin-sidebar-scroll"
              style={{ background: 'linear-gradient(175deg, #2a1c24 0%, #1f161c 50%, #171214 100%)' }}
            >
              <NavLinks isMobile />
              <div className="border-t border-white/10 pt-3">
                <button
                  type="button"
                  className="w-full rounded-xl px-3.5 py-2.5 text-left text-xs font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white cursor-pointer"
                  onClick={() => void signOut()}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
