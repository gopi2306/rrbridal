import { useEffect, useMemo, useState } from 'react'
import {
  adminApprove,
  adminReject,
  adminRequests,
  adminResend,
  adminRevoke,
  adminUnblock,
  type AdminAccessRequest,
} from '@/lib/api'
import {
  AdminButton,
  AdminChip,
  AdminEmpty,
  AdminFilterBar,
  AdminPageHeader,
  AdminPanel,
  AdminScrollBody,
  AdminStatus,
} from './admin-ui'

const FILTERS = ['all', 'pending', 'approved', 'rejected', 'revoked', 'unblocked'] as const
const PAGE_SIZE = 10

export function AdminRequestsPage() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('pending')
  const [rows, setRows] = useState<AdminAccessRequest[]>([])
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const load = async (next = status) => {
    setError('')
    setRows(await adminRequests(next))
  }

  useEffect(() => {
    setPage(1)
    void load(status).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : 'Unable to load requests')
    })
  }, [status])

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return rows.slice(start, start + PAGE_SIZE)
  }, [rows, page])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const run = async (id: string, action: () => Promise<{ unlockUrl?: string } | unknown>) => {
    setBusy(id)
    setNotice('')
    try {
      const result = await action()
      if (result && typeof result === 'object' && 'unlockUrl' in result && result.unlockUrl) {
        setNotice(`Email could not be sent from the server. Share this access link instead: ${String(result.unlockUrl)}`)
      }
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Action failed')
    } finally {
      setBusy('')
    }
  }

  return (
    <section>
      <AdminPageHeader
        eyebrow="Access"
        title="Requests"
        description="Review invite applications, set full or catalogue-only access, and revoke when needed."
      />

      <AdminFilterBar>
        {FILTERS.map((item) => (
          <AdminChip key={item} active={status === item} onClick={() => setStatus(item)}>
            {item}
          </AdminChip>
        ))}
        <AdminButton variant="ghost" onClick={load} className="ml-auto inline-flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          <span>Refresh</span>
        </AdminButton>
      </AdminFilterBar>

      {notice && (
        <div className="mb-4 rounded-2xl border border-amber-200/80 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200/80 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <AdminPanel>
        <div className="hidden border-b border-ink/[0.05] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint md:grid md:grid-cols-[1.2fr_1.3fr_0.7fr_1.4fr] md:gap-4">
          <span>Organisation</span>
          <span>Contact</span>
          <span>Status</span>
          <span className="text-right">Actions</span>
        </div>

        {pageRows.length === 0 ? (
          <AdminEmpty>No requests in this view.</AdminEmpty>
        ) : (
          <AdminScrollBody>
          <ul className="divide-y divide-ink/[0.05]">
            {pageRows.map((row) => (
              <li
                key={row.id}
                className="grid gap-4 px-5 py-5 md:grid-cols-[1.2fr_1.3fr_0.7fr_1.4fr] md:items-start md:gap-4"
              >
                <div>
                  <p className="font-medium text-ink">{row.businessName}</p>
                  <p className="mt-1 text-sm text-ink-muted">{row.city}</p>
                </div>
                <div className="text-sm">
                  <p className="text-ink">{row.contactName}</p>
                  <p className="mt-1 text-ink-muted">{row.email}</p>
                  <p className="mt-1 text-ink-faint">{row.phone}</p>
                  {row.personalInbox && (
                    <p className="mt-2 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/70">
                      Personal inbox
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AdminStatus status={row.status} />
                  {row.accessLevel && (
                    <span className="text-xs capitalize text-ink-faint">{row.accessLevel}</span>
                  )}
                </div>
                <div className="flex flex-wrap justify-start gap-2 md:justify-end">
                  {(row.status === 'pending' ||
                    row.status === 'rejected' ||
                    row.status === 'revoked' ||
                    row.status === 'unblocked') && (
                    <>
                      <AdminButton
                        variant="primary"
                        disabled={busy === row.id}
                        onClick={() => run(row.id, () => adminApprove(row.id, 'full'))}
                      >
                        Approve full
                      </AdminButton>
                      <AdminButton
                        disabled={busy === row.id}
                        onClick={() => run(row.id, () => adminApprove(row.id, 'catalogue'))}
                      >
                        Catalogue only
                      </AdminButton>
                    </>
                  )}
                  {row.status === 'pending' && (
                    <AdminButton
                      variant="danger"
                      disabled={busy === row.id}
                      onClick={() => run(row.id, () => adminReject(row.id))}
                    >
                      Reject
                    </AdminButton>
                  )}
                  {row.status === 'approved' && (
                    <>
                      <AdminButton disabled={busy === row.id} onClick={() => run(row.id, () => adminResend(row.id))}>
                        Resend link
                      </AdminButton>
                      <AdminButton
                        variant="danger"
                        disabled={busy === row.id}
                        onClick={() => run(row.id, () => adminRevoke(row.id))}
                      >
                        Revoke
                      </AdminButton>
                    </>
                  )}
                  {row.status === 'rejected' && (
                    <AdminButton disabled={busy === row.id} onClick={() => run(row.id, () => adminUnblock(row.id))}>
                      Unblock
                    </AdminButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
          </AdminScrollBody>
        )}
      </AdminPanel>

      <div className="mt-5 flex items-center justify-between gap-3">
        <AdminButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
          Previous
        </AdminButton>
        <p className="text-xs tracking-wide text-ink-faint">
          Page {page} of {totalPages} · {rows.length} total
        </p>
        <AdminButton disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
          Next
        </AdminButton>
      </div>
    </section>
  )
}
