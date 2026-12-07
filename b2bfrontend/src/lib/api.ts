import type { RetailerProfile, SiteContent, StorefrontCategory, StorefrontOffer } from '@/types'

const API_URL = (import.meta.env.VITE_B2B_API_URL || '/api').replace(/\/$/, '')

export interface ApiError {
  databaseKey?: string
  databaseLabel?: string
  error: string
}

export class ApiRequestError extends Error {
  status: number
  code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

interface ProductPage {
  data: StorefrontOffer[]
  total: number
  page: number
  limit: number
  totalPages: number
  errors: ApiError[]
}

interface CategoryResponse {
  data: StorefrontCategory[]
  errors: ApiError[]
}

export interface EnquiryResponse {
  requestId: string
  results: {
    databaseKey: string
    databaseLabel: string
    enquiryId: string
    created: boolean
  }[]
  errors: ApiError[]
  quotation?: QuotationResult | null
}

export interface AccessSession {
  authenticated: boolean
  email?: string
  accessLevel?: 'full' | 'catalogue'
  pricesVisible?: boolean
  businessName?: string
  contactName?: string
  phone?: string
  city?: string
  hasPassword?: boolean
  needsPassword?: boolean
  needsPasswordSetup?: boolean
  message?: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as
      | { message?: string | string[] | { message?: string; code?: string }; code?: string }
      | null
    const raw = payload?.message
    const nested = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null
    const message =
      (Array.isArray(raw) ? raw.filter((item) => typeof item === 'string').join(' ') : '') ||
      nested?.message ||
      (typeof raw === 'string' ? raw : '') ||
      `Request failed (${response.status})`
    throw new ApiRequestError(message, response.status, nested?.code || payload?.code)
  }
  return response.json() as Promise<T>
}

export async function fetchProducts(signal?: AbortSignal): Promise<ProductPage> {
  const first = await request<ProductPage>(
    '/storefront/products?page=1&limit=100&search=&category=&sort=featured',
    { signal },
  )
  if (first.totalPages <= 1) return first

  const remaining = await Promise.all(
    Array.from({ length: first.totalPages - 1 }, (_, index) =>
      request<ProductPage>(
        `/storefront/products?page=${index + 2}&limit=100&search=&category=&sort=featured`,
        { signal },
      ),
    ),
  )
  return {
    ...first,
    data: [first, ...remaining].flatMap((page) => page.data),
    errors: [first, ...remaining].flatMap((page) => page.errors ?? []),
  }
}

export function fetchCategories(signal?: AbortSignal) {
  return request<CategoryResponse>('/storefront/categories', { signal })
}

export function fetchProduct(databaseKey: string, productId: string, signal?: AbortSignal) {
  return request<StorefrontOffer>(
    `/storefront/products/${encodeURIComponent(databaseKey)}/${encodeURIComponent(productId)}`,
    { signal },
  )
}

export function submitEnquiry(input: {
  requestId?: string
  retailer: RetailerProfile
  lines: { databaseKey: string; productId: string; colourId?: string; quantity: number }[]
  note?: string
}) {
  return request<EnquiryResponse>('/storefront/enquiries', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export type QuoteStatus = 'requested' | 'quoted' | 'offered' | 'declined' | 'converted'

export type QuotationResult = {
  id: string
  quoteNo: string
  status?: QuoteStatus
  subtotal: number
  gstRate: number
  gstAmount: number
  grandTotal: number
  emailedCustomer: boolean
  emailedManagement: boolean
  pdfUrl: string
  customerNote?: string
}

export function createEnquiryQuotation(input: {
  requestId?: string
  retailer: RetailerProfile
  lines: { databaseKey: string; productId: string; colourId?: string; quantity: number }[]
  note?: string
}) {
  return request<{ quotation: QuotationResult }>('/storefront/enquiries/quotation', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export type CustomerQuotation = {
  id: string
  quoteNo: string
  status: QuoteStatus
  channel: string
  lines: Array<{
    name: string
    sku: string
    quantity: number
    unitPrice: number
    originalUnitPrice?: number
    unitDiscount?: number
    lineDiscount?: number
    amount: number
    databaseLabel?: string
  }>
  subtotal: number
  gstRate: number
  gstAmount: number
  grandTotal: number
  originalSubtotal?: number
  originalGstAmount?: number
  originalGrandTotal?: number
  totalSaved?: number
  customerNote: string
  offerNote: string
  declineReason: string
  orderId: string
  orderNo: string
  createdAt: string
  updatedAt: string
  repliedAt?: string
  pdfUrl: string
  hasPdf: boolean
  lineCount: number
}

export function fetchMyQuotations() {
  return request<CustomerQuotation[]>('/storefront/quotations/mine')
}

export async function downloadMyQuotationPdf(id: string, quoteNo: string) {
  const response = await fetch(`${API_URL}/storefront/quotations/${encodeURIComponent(id)}/pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${quoteNo || id}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function logWhatsAppEnquiry(input: {
  source: 'product' | 'cart' | 'general'
  databaseKey?: string
  productId?: string
  productName?: string
  note?: string
}) {
  return request<{ ok: boolean }>('/storefront/enquiries/whatsapp', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function fetchAccessSession() {
  return request<AccessSession>('/storefront/access/session')
}

export function fetchSiteContact() {
  return request<{
    phone: string
    whatsapp: string
    whatsappNumbers?: { id: string; label: string; number: string; enabled: boolean }[]
    applyGst?: boolean
    gstRate?: number
    quotationsEnabled?: boolean
    minOrderAmount?: number
    quotationCtaNote?: string
  }>('/storefront/access/contact')
}

export function fetchSiteContent(signal?: AbortSignal) {
  return request<SiteContent>('/storefront/content', { signal })
}

export function submitAccessRequest(input: {
  businessName: string
  contactName: string
  email: string
  phone: string
  city: string
}) {
  return request<{ code: string; message: string }>('/storefront/access/requests', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function unlockAccess(token: string) {
  return request<AccessSession>('/storefront/access/unlock', {
    method: 'POST',
    body: JSON.stringify({ token }),
  })
}

export function loginWithPhone(phone: string, password: string) {
  return request<AccessSession & { needsPasswordSetup?: boolean; message?: string }>(
    '/storefront/access/login/phone',
    {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    },
  )
}

export function requestEmailOtp(email: string) {
  return request<{ ok: boolean; emailed: boolean; message: string }>('/storefront/access/login/email/otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function verifyEmailOtp(email: string, code: string) {
  return request<AccessSession>('/storefront/access/login/email/verify', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  })
}

export function setAccessPassword(password: string, token?: string) {
  return request<AccessSession>('/storefront/access/password', {
    method: 'POST',
    body: JSON.stringify({ password, ...(token ? { token } : {}) }),
  })
}

export function fetchAccessProfile() {
  return request<AccessSession>('/storefront/access/profile')
}

export function logoutAccess() {
  return request<{ ok: boolean }>('/storefront/access/logout', { method: 'POST' })
}

export function adminLogin(email: string, password: string) {
  return request<{ email: string }>('/admin/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export function adminLogout() {
  return request<{ ok: boolean }>('/admin/logout', { method: 'POST' })
}

export type StaffRole = 'admin' | 'order_manager' | 'catalogue_manager' | 'sales_staff'

export function adminMe() {
  return request<{ email: string; role?: StaffRole; name?: string }>('/admin/me')
}

export function adminRequests(status = 'all') {
  return request<AdminAccessRequest[]>(`/admin/access-requests?status=${encodeURIComponent(status)}`)
}

export function adminApprove(id: string, accessLevel: 'full' | 'catalogue') {
  return request<{ ok: boolean; emailed?: boolean; unlockUrl?: string }>(`/admin/access-requests/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ accessLevel }),
  })
}

export function adminReject(id: string) {
  return request(`/admin/access-requests/${id}/reject`, { method: 'POST' })
}

export function adminRevoke(id: string) {
  return request(`/admin/access-requests/${id}/revoke`, { method: 'POST' })
}

export function adminUnblock(id: string) {
  return request(`/admin/access-requests/${id}/unblock`, { method: 'POST' })
}

export function adminResend(id: string) {
  return request(`/admin/access-requests/${id}/resend`, { method: 'POST' })
}

export interface InvoiceProfile {
  companyName: string
  addressLine1: string
  addressLine2?: string
  city: string
  stateName: string
  stateCode: string
  pincode: string
  phone1: string
  phone2?: string
  gstin: string
  salesman?: string
  applyGst?: boolean
  gstRate?: number
  terms?: string[]
}

export function adminSettings() {
  return request<{
    sessionDays: number
    phone: string
    whatsapp: string
    whatsappNumbers: { id: string; label: string; number: string; enabled: boolean }[]
    bankDetails: {
      accountName: string
      bankName: string
      accountNumber: string
      ifsc: string
      branch: string
    }
    invoiceProfile: InvoiceProfile
    quotationNotifyEmail: string
    quotationsEnabled: boolean
    minOrderAmount: number
    quotationCtaNote: string
  }>('/admin/settings')
}

export function adminUpdateSettings(input: {
  sessionDays?: number
  phone?: string
  whatsapp?: string
  whatsappNumbers?: { id?: string; label: string; number: string; enabled?: boolean }[]
  bankDetails?: {
    accountName?: string
    bankName?: string
    accountNumber?: string
    ifsc?: string
    branch?: string
  }
  invoiceProfile?: Partial<InvoiceProfile>
  quotationNotifyEmail?: string
  quotationsEnabled?: boolean
  minOrderAmount?: number
  quotationCtaNote?: string
}) {
  return request<{
    sessionDays: number
    phone: string
    whatsapp: string
    whatsappNumbers: { id: string; label: string; number: string; enabled: boolean }[]
    bankDetails: {
      accountName: string
      bankName: string
      accountNumber: string
      ifsc: string
      branch: string
    }
    invoiceProfile: InvoiceProfile
    quotationNotifyEmail: string
    quotationsEnabled: boolean
    minOrderAmount: number
    quotationCtaNote: string
  }>('/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function adminSiteContent() {
  return request<SiteContent>('/admin/content')
}

export function adminContentCategoryOptions() {
  return request<{ data: { key: string; name: string; productCount: number }[]; errors?: unknown[] }>(
    '/admin/content/category-options',
  )
}

export function adminUpdateSiteContent(input: SiteContent) {
  return request<SiteContent>('/admin/content', {
    method: 'PUT',
    body: JSON.stringify({
      ...input,
      hero: {
        ...input.hero,
        slides: input.hero.slides.map((slide, index) => ({
          ...slide,
          id: String(slide.id || `slide-${index + 1}`),
          alt: slide.alt || slide.headlineAccent,
        })),
      },
      testimonials: input.testimonials.map((item, index) => ({
        ...item,
        id: String(item.id || `quote-${index + 1}`),
        role: item.role || '',
      })),
      collections: (input.collections ?? []).map((item, index) => ({
        ...item,
        id: String(item.id || `collection-${index + 1}`),
        description: item.description || '',
      })),
    }),
  })
}

export async function adminUploadContentMedia(file: File) {
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(`${API_URL}/admin/content/upload`, {
    method: 'POST',
    credentials: 'include',
    body,
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Upload failed (${response.status})`, response.status)
  }
  return response.json() as Promise<{ url: string }>
}

export function adminDatabases() {
  return request<{ key: string; label: string; enabled: boolean }[]>('/admin/databases')
}

export function adminCatalogue(query: {
  databaseKey: string
  search?: string
  published?: string
  page?: number
}) {
  const params = new URLSearchParams({
    databaseKey: query.databaseKey,
    published: query.published || 'all',
    page: String(query.page || 1),
    limit: '20',
  })
  if (query.search) params.set('search', query.search)
  return request<{
    databaseKey: string
    databaseLabel: string
    total: number
    page: number
    totalPages: number
    data: {
      id: string
      sku: string
      name: string
      category?: string
      imageUrl?: string | null
      hasImage: boolean
      isAddedInB2B: boolean
      isActive: boolean
      price: number
      storePrice?: number | null
      sellingPrice?: number | null
      mrp?: number | null
      costPrice?: number | null
      gstPercent?: number | null
      bundlePieces: number
      stockPieces: number
      availableBundles: number
    }[]
  }>(`/admin/catalogue?${params}`)
}

export function adminToggleB2b(id: string, databaseKey: string, isAddedInB2B: boolean) {
  return request(`/admin/catalogue/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ databaseKey, isAddedInB2B }),
  })
}

export function adminUpdateBundlePieces(id: string, databaseKey: string, bundlePieces: number) {
  return request<{ databaseKey: string; id: string; bundlePieces: number }>(
    `/admin/catalogue/${encodeURIComponent(id)}/bundle`,
    {
      method: 'PATCH',
      body: JSON.stringify({ databaseKey, bundlePieces }),
    },
  )
}

export function adminUpdateAllBundlePieces(databaseKey: string, bundlePieces: number) {
  return request<{ databaseKey: string; bundlePieces: number; matched: number; modified: number }>(
    '/admin/catalogue/bundle-all',
    {
      method: 'PATCH',
      body: JSON.stringify({ databaseKey, bundlePieces }),
    },
  )
}

export function adminBundleExport(databaseKey: string) {
  const params = new URLSearchParams({ databaseKey })
  return request<{
    databaseKey: string
    databaseLabel: string
    total: number
    data: { sku: string; name: string; pcsPerBundle: number }[]
  }>(`/admin/catalogue/bundle-export?${params}`)
}

export function adminBundleBulkUpdate(
  databaseKey: string,
  items: { sku: string; pcsPerBundle: number }[],
) {
  return request<{
    databaseKey: string
    matched: number
    modified: number
    skipped: { sku: string; reason: string }[]
    updated: { sku: string; id: string; pcsPerBundle: number }[]
  }>('/admin/catalogue/bundle-bulk', {
    method: 'POST',
    body: JSON.stringify({ databaseKey, items }),
  })
}

// ── Colour inventory ──

export type ColourInventoryColour = {
  colourId: string
  code: string
  name: string
  hexCode: string
  qtyPieces: number
  availableBundles: number
  hasRow: boolean
}

export type ColourInventoryProduct = {
  id: string
  sku: string
  name: string
  bundlePieces: number
  stockPieces: number
  allocatedPieces: number
  unallocatedPieces: number
  tracked: boolean
  colours: ColourInventoryColour[]
}

export type ColourInventoryMovement = {
  id: string
  sku: string
  colourId: string
  colourName: string
  type: 'adjustment' | 'order' | 'restock'
  delta: number
  balanceAfter: number | null
  orderNo: string | null
  note: string
  actor: string
  createdAt: string
}

export type ColourInventoryFileRow = {
  sku: string
  name: string
  pcsPerBundle: number
  colour: string
  quantity: number
}

export function adminColourInventory(query: {
  databaseKey: string
  search?: string
  colourId?: string
  mapping?: 'all' | 'mapped' | 'unmapped'
  stock?: 'all' | 'in_stock'
  page?: number
}) {
  const params = new URLSearchParams({
    databaseKey: query.databaseKey,
    page: String(query.page || 1),
    limit: '20',
  })
  if (query.search) params.set('search', query.search)
  if (query.colourId) params.set('colourId', query.colourId)
  if (query.mapping && query.mapping !== 'all') params.set('mapping', query.mapping)
  if (query.stock && query.stock !== 'all') params.set('stock', query.stock)
  return request<{
    databaseKey: string
    databaseLabel: string
    colourOptions: { colourId: string; code: string; name: string; hexCode: string }[]
    total: number
    page: number
    totalPages: number
    data: ColourInventoryProduct[]
  }>(`/admin/colour-inventory?${params}`)
}

export function adminColourInventorySet(
  id: string,
  databaseKey: string,
  items: { colourId: string; qtyPieces: number }[],
) {
  return request<{ updated: number; unchanged: number; product: ColourInventoryProduct }>(
    `/admin/colour-inventory/products/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify({ databaseKey, items }) },
  )
}

export function adminColourInventoryAdjust(input: {
  databaseKey: string
  productId: string
  colourId: string
  delta: number
  note?: string
}) {
  return request<ColourInventoryProduct>('/admin/colour-inventory/adjust', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function adminColourInventoryMovements(query: {
  databaseKey: string
  sku: string
  colourId?: string
}) {
  const params = new URLSearchParams({ databaseKey: query.databaseKey, sku: query.sku })
  if (query.colourId) params.set('colourId', query.colourId)
  return request<{ databaseKey: string; data: ColourInventoryMovement[] }>(
    `/admin/colour-inventory/movements?${params}`,
  )
}

export function adminColourInventoryExport(databaseKey: string) {
  const params = new URLSearchParams({ databaseKey })
  return request<{
    databaseKey: string
    databaseLabel: string
    total: number
    data: ColourInventoryFileRow[]
  }>(`/admin/colour-inventory/export?${params}`)
}

export function adminColourInventoryImport(
  databaseKey: string,
  items: { sku: string; colour: string; quantity: number; pcsPerBundle?: number }[],
  replaceMissing: boolean,
) {
  return request<{
    databaseKey: string
    updated: { sku: string; colour: string; quantity: number; previous: number }[]
    unchanged: { sku: string; colour: string; quantity: number }[]
    skipped: { sku: string; colour: string; reason: string }[]
    bundleUpdated: number
    createdColours: string[]
  }>('/admin/colour-inventory/import', {
    method: 'POST',
    body: JSON.stringify({ databaseKey, items, replaceMissing }),
  })
}

export function adminColourInventoryCreateColour(databaseKey: string, name: string, hexCode?: string) {
  return request<{
    databaseKey: string
    created: boolean
    colour: { colourId: string; code: string; name: string; hexCode: string }
  }>('/admin/colour-inventory/colours', {
    method: 'POST',
    body: JSON.stringify({ databaseKey, name, ...(hexCode ? { hexCode } : {}) }),
  })
}

export function adminColourInventoryRemoveColour(input: {
  databaseKey: string
  productId: string
  colourId: string
}) {
  return request<ColourInventoryProduct>('/admin/colour-inventory/unmap', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function adminMissingImages(databaseKey: string) {
  const params = new URLSearchParams({ databaseKey })
  return request<{ databaseKey: string; databaseLabel: string; count: number }>(
    `/admin/catalogue/missing-images?${params}`,
  )
}

export function adminUnpublishMissingImages(databaseKey: string) {
  return request<{ databaseKey: string; matched: number; modified: number; ids: string[] }>(
    '/admin/catalogue/unpublish-missing-images',
    {
      method: 'POST',
      body: JSON.stringify({ databaseKey }),
    },
  )
}

export function adminEnquiries() {
  return request<AdminEnquiry[]>('/admin/enquiries')
}

export type EnquiryAdminStatus = 'new' | 'received' | 'not_received' | 'closed'

export function adminUpdateEnquiry(id: string, status: EnquiryAdminStatus, adminNote?: string) {
  return request<AdminEnquiry>(`/admin/enquiries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, adminNote }),
  })
}

export type AdminQuotation = {
  id: string
  quoteNo: string
  requestId: string
  channel: 'enquiry' | 'whatsapp' | 'request'
  status: QuoteStatus
  retailer: {
    businessName: string
    contactName: string
    email: string
    phone: string
    city?: string
  }
  lines: Array<{
    name: string
    sku: string
    quantity: number
    unitPrice: number
    originalUnitPrice?: number
    unitDiscount?: number
    lineDiscount?: number
    amount: number
    databaseLabel?: string
    databaseKey?: string
    productId?: string
  }>
  subtotal: number
  gstRate: number
  gstAmount: number
  grandTotal: number
  originalSubtotal?: number
  originalGstAmount?: number
  originalGrandTotal?: number
  totalSaved?: number
  customerNote: string
  offerNote: string
  adminNote: string
  declineReason: string
  orderId: string
  orderNo: string
  emailedCustomer: boolean
  emailedManagement: boolean
  createdAt: string
  updatedAt: string
  lineCount: number
  hasPdf: boolean
  pdfUrl: string
}

export function adminQuotations() {
  return request<AdminQuotation[]>('/admin/quotations')
}

export function adminReplyQuotation(
  id: string,
  input: {
    action: 'approve' | 'offer' | 'decline'
    lines?: Array<{ name?: string; sku?: string; quantity: number; unitPrice: number }>
    offerNote?: string
    adminNote?: string
    declineReason?: string
  },
) {
  return request<AdminQuotation>(`/admin/quotations/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function adminDownloadQuotationPdf(id: string, quoteNo: string) {
  const response = await fetch(`${API_URL}/admin/quotations/${encodeURIComponent(id)}/pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${quoteNo || id}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export interface AdminStaff {
  id: string
  name: string
  email: string
  phone: string
  role?: StaffRole
  sharedPassword: string
  createdAt: string
  updatedAt: string
}

export function adminStaff() {
  return request<AdminStaff[]>('/admin/staff')
}

export function adminCreateStaff(input: {
  name: string
  email: string
  phone: string
  password: string
  role?: StaffRole
}) {
  return request<AdminStaff>('/admin/staff', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function adminResetStaffPassword(id: string, password: string) {
  return request<AdminStaff>(`/admin/staff/${encodeURIComponent(id)}/password`, {
    method: 'PATCH',
    body: JSON.stringify({ password }),
  })
}

export function adminDeleteStaff(id: string) {
  return request<{ ok: boolean }>(`/admin/staff/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface AdminAccessRequest {
  id: string
  email: string
  businessName: string
  contactName: string
  phone: string
  city: string
  personalInbox: boolean
  status: string
  accessLevel: 'full' | 'catalogue' | null
  createdAt: string
  updatedAt: string
}

export interface AdminEnquiry {
  _id: string
  requestId: string
  channel?: 'cart' | 'whatsapp'
  source?: 'product' | 'cart' | 'general'
  status?: EnquiryAdminStatus
  email: string
  accessLevel?: string
  retailer?: RetailerProfile
  note?: string
  adminNote?: string
  productName?: string
  databaseKey?: string
  productId?: string
  lines?: { databaseKey: string; productId: string; quantity: number; name?: string; sku?: string }[]
  results?: { databaseKey: string; databaseLabel: string; enquiryId: string; created: boolean }[]
  errors?: ApiError[]
  createdAt: string
  updatedAt?: string
}

export function productPath(product: Pick<StorefrontOffer, 'databaseKey' | 'productId'>) {
  return `/product/${encodeURIComponent(product.databaseKey)}/${encodeURIComponent(product.productId)}`
}

// --- Orders & Razorpay Payments ---

export interface CreateRazorpayOrderInput {
  customer: {
    name: string
    businessName?: string
    email: string
    phone: string
    address: string
    city: string
    state: string
    stateCode?: string
    pincode: string
    gstin?: string
  }
  lines: Array<{
    databaseKey: string
    productId: string
    /** Required for colour-tracked products. */
    colourId?: string
    quantity: number
  }>
  note?: string
  quotationId?: string
}

export interface RazorpayOrderInitResponse {
  orderId: string
  orderNo: string
  invoiceNo: string
  razorpayOrderId: string
  amount: number // in paise
  currency: string
  keyId: string
  grandTotal: number
  subtotal: number
  taxTotal: number
}

export interface VerifyPaymentInput {
  orderId: string
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
}

export interface VerifyPaymentResponse {
  success: boolean
  orderId: string
  orderNo: string
  invoiceNo: string
  grandTotal: number
  invoiceFileName: string
  customerEmailSent?: boolean
  adminEmailSent?: boolean
}

export interface OrderDetail {
  id: string
  orderNo: string
  invoiceNo: string
  status: 'pending' | 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled'
  customer: {
    name: string
    businessName?: string
    email: string
    phone: string
    address: string
    city: string
    state: string
    stateCode: string
    pincode: string
    gstin?: string
  }
  lines: Array<{
    productId: string
    databaseKey: string
    name: string
    sku: string
    hsn: string
    quantity: number
    bundlePieces: number
    totalPieces: number
    unitPrice: number
    mrp: number
    amount: number
  }>
  subtotal: number
  isInterState: boolean
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  taxTotal: number
  grandTotal: number
  payment: {
    gateway: string
    orderId: string
    paymentId?: string
    paidAt?: string
    amountPaid: number
    status: string
  }
  invoiceFileName?: string
  receiptFileName?: string
  statusRemarks?: string
  dispatchDetails?: {
    courierName?: string
    trackingNumber?: string
    trackingUrl?: string
    dispatchedAt?: string
  }
  customerEmailSent: boolean
  adminEmailSent: boolean
  createdAt: string
}

export interface AdminOrderSummary {
  id: string
  orderNo: string
  invoiceNo: string
  status: 'pending' | 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled'
  customer: {
    name: string
    businessName?: string
    email: string
    phone: string
    city: string
  }
  itemCount: number
  subtotal: number
  taxTotal: number
  grandTotal: number
  statusRemarks?: string
  dispatchDetails?: {
    courierName?: string
    trackingNumber?: string
    trackingUrl?: string
    dispatchedAt?: string
  }
  payment: {
    orderId: string
    paymentId?: string
    status: string
  }
  customerEmailSent: boolean
  adminEmailSent: boolean
  /** Databases where deducting stock for this paid order failed (retry from the admin portal). */
  stockSyncFailed?: string[]
  stockSync?: Record<string, { status: 'done' | 'failed'; error?: string; updatedAt?: string }>
  stockDeductedAt?: string
  stockRestockedAt?: string
  createdAt: string
}

export function adminRetryStockSync(id: string) {
  return request<{
    ok: boolean
    skipped: boolean
    failed: string[]
    stockSyncFailed: string[]
    stockDeductedAt?: string
    stockRestockedAt?: string
  }>(`/admin/orders/${encodeURIComponent(id)}/retry-stock-sync`, { method: 'POST' })
}

export function createRazorpayOrder(input: CreateRazorpayOrderInput) {
  return request<RazorpayOrderInitResponse>('/storefront/orders/razorpay/create', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function cancelRazorpayOrder(id: string) {
  return request(`/storefront/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}

export function verifyPayment(input: VerifyPaymentInput) {
  return request<VerifyPaymentResponse>('/storefront/orders/razorpay/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function fetchOrder(id: string) {
  return request<OrderDetail>(`/storefront/orders/${encodeURIComponent(id)}`)
}

export function searchStorefrontOrders(params: { phone?: string; email?: string; orderNo?: string }) {
  const q = new URLSearchParams()
  if (params.phone) q.set('phone', params.phone)
  if (params.email) q.set('email', params.email)
  if (params.orderNo) q.set('orderNo', params.orderNo)
  return request<OrderDetail[]>(`/storefront/orders?${q.toString()}`)
}

export async function downloadReceiptPdf(id: string, orderNo: string) {
  const response = await fetch(`${API_URL}/storefront/orders/${encodeURIComponent(id)}/receipt-pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `Receipt-${orderNo || 'Order'}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export async function downloadInvoicePdf(id: string, invoiceNo: string) {
  const response = await fetch(`${API_URL}/storefront/orders/${encodeURIComponent(id)}/invoice-pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${invoiceNo || 'Tax-Invoice'}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function adminOrders(limit = 100) {
  const params = new URLSearchParams({ limit: String(limit) })
  return request<AdminOrderSummary[]>(`/admin/orders?${params}`)
}

export function adminOrder(id: string) {
  return request<OrderDetail>(`/admin/orders/${encodeURIComponent(id)}`)
}

export async function adminDownloadInvoicePdf(id: string, invoiceNo: string) {
  const response = await fetch(`${API_URL}/admin/orders/${encodeURIComponent(id)}/invoice-pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${invoiceNo || 'Tax-Invoice'}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export async function adminDownloadReceiptPdf(id: string, orderNo: string) {
  const response = await fetch(`${API_URL}/admin/orders/${encodeURIComponent(id)}/receipt-pdf`, {
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiRequestError(payload?.message || `Download failed (${response.status})`, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `Receipt-${orderNo || 'Order'}.pdf`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function adminResendInvoiceEmail(id: string) {
  return request<{ sent: boolean }>(`/admin/orders/${encodeURIComponent(id)}/resend-email`, {
    method: 'POST',
  })
}

export function adminUpdateOrderStatus(
  id: string,
  params: {
    status: 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled'
    statusRemarks?: string
    courierName?: string
    trackingNumber?: string
    trackingUrl?: string
    sendEmail?: boolean
  },
) {
  return request<{ ok: boolean; status: string; invoiceNo?: string }>(
    `/admin/orders/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(params),
    },
  )
}
