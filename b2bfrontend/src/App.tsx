import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AccessGate } from '@/components/access/AccessGate'
import { Layout } from '@/components/layout/Layout'
import { isComingSoonEnabled } from '@/lib/featureFlags'
import { ComingSoonPage } from '@/pages/ComingSoonPage'
import { UnlockPage } from '@/pages/UnlockPage'
import { SetPasswordPage } from '@/pages/SetPasswordPage'

const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })))
const CategoryPage = lazy(() => import('@/pages/CategoryPage').then((m) => ({ default: m.CategoryPage })))
const ProductPage = lazy(() => import('@/pages/ProductPage').then((m) => ({ default: m.ProductPage })))
const AboutPage = lazy(() => import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage })))
const ContactPage = lazy(() => import('@/pages/ContactPage').then((m) => ({ default: m.ContactPage })))
const CartPage = lazy(() => import('@/pages/CartPage').then((m) => ({ default: m.CartPage })))
const OrdersPage = lazy(() => import('@/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })))
const EnquiriesPage = lazy(() => import('@/pages/EnquiriesPage').then((m) => ({ default: m.EnquiriesPage })))
const OrderSuccessPage = lazy(() => import('@/pages/OrderSuccessPage').then((m) => ({ default: m.OrderSuccessPage })))
const WishlistPage = lazy(() => import('@/pages/WishlistPage').then((m) => ({ default: m.WishlistPage })))
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const AdminLoginPage = lazy(() => import('@/pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })))
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })))
const AdminRequestsPage = lazy(() => import('@/pages/admin/AdminRequestsPage').then((m) => ({ default: m.AdminRequestsPage })))
const AdminCataloguePage = lazy(() => import('@/pages/admin/AdminCataloguePage').then((m) => ({ default: m.AdminCataloguePage })))
const AdminColourInventoryPage = lazy(() => import('@/pages/admin/AdminColourInventoryPage').then((m) => ({ default: m.AdminColourInventoryPage })))
const AdminEnquiriesPage = lazy(() => import('@/pages/admin/AdminEnquiriesPage').then((m) => ({ default: m.AdminEnquiriesPage })))
const AdminQuotationsPage = lazy(() => import('@/pages/admin/AdminQuotationsPage').then((m) => ({ default: m.AdminQuotationsPage })))
const AdminOrdersPage = lazy(() => import('@/pages/admin/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage })))
const AdminStaffPage = lazy(() => import('@/pages/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage })))
const AdminContentPage = lazy(() => import('@/pages/admin/AdminContentPage').then((m) => ({ default: m.AdminContentPage })))
const AdminSettingsPage = lazy(() => import('@/pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })))

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand/40 border-t-brand" />
    </div>
  )
}

export default function App() {
  if (isComingSoonEnabled) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<ComingSoonPage />} />
        </Routes>
      </BrowserRouter>
    )
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="access" element={<UnlockPage />} />
          <Route path="set-password" element={<SetPasswordPage />} />
          <Route path="admin/login" element={<AdminLoginPage />} />
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<AdminRequestsPage />} />
            <Route path="catalogue" element={<AdminCataloguePage />} />
            <Route path="colour-inventory" element={<AdminColourInventoryPage />} />
            <Route path="enquiries" element={<AdminEnquiriesPage />} />
            <Route path="quotations" element={<AdminQuotationsPage />} />
            <Route path="orders" element={<AdminOrdersPage />} />
            <Route path="staff" element={<AdminStaffPage />} />
            <Route path="content" element={<AdminContentPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>
          <Route
            element={
              <AccessGate>
                <Layout />
              </AccessGate>
            }
          >
            <Route index element={<HomePage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="enquiries" element={<EnquiriesPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="order-success/:orderId" element={<OrderSuccessPage />} />
            <Route path="wishlist" element={<WishlistPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="product/:databaseKey/:productId" element={<ProductPage />} />
            <Route path="collections" element={<CategoryPage />} />
            <Route path=":categoryId/*" element={<CategoryPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
