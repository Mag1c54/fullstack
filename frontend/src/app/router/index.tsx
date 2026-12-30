import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { Spin } from 'antd'
import { AppLayout } from '@/widgets/app-layout'
import { RouteErrorElement } from '../error-boundary'
import { ProtectedRoute, PublicOnlyRoute, RoleRoute } from './guards'

const LoginPage = lazy(() => import('@/pages/login').then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import('@/pages/register').then((m) => ({ default: m.RegisterPage })))
const DashboardPage = lazy(() => import('@/pages/dashboard').then((m) => ({ default: m.DashboardPage })))
const ProductsPage = lazy(() => import('@/pages/products').then((m) => ({ default: m.ProductsPage })))
const OrdersPage = lazy(() => import('@/pages/orders').then((m) => ({ default: m.OrdersPage })))
const UsersPage = lazy(() => import('@/pages/users').then((m) => ({ default: m.UsersPage })))
const DepartmentsPage = lazy(() => import('@/pages/departments').then((m) => ({ default: m.DepartmentsPage })))
const EmployeesPage = lazy(() => import('@/pages/employees').then((m) => ({ default: m.EmployeesPage })))
const TasksPage = lazy(() => import('@/pages/tasks').then((m) => ({ default: m.TasksPage })))
const ChatPage = lazy(() => import('@/pages/chat').then((m) => ({ default: m.ChatPage })))
const AuditPage = lazy(() => import('@/pages/audit').then((m) => ({ default: m.AuditPage })))
const ProfilePage = lazy(() => import('@/pages/profile').then((m) => ({ default: m.ProfilePage })))
const HealthPage = lazy(() => import('@/pages/health').then((m) => ({ default: m.HealthPage })))
const NotificationsPage = lazy(() => import('@/pages/notifications').then((m) => ({ default: m.NotificationsPage })))
const EmailCampaignsPage = lazy(() =>
  import('@/pages/email-campaigns').then((m) => ({ default: m.EmailCampaignsPage })),
)
const SmsCampaignsPage = lazy(() => import('@/pages/sms-campaigns').then((m) => ({ default: m.SmsCampaignsPage })))
const PaymentsPage = lazy(() => import('@/pages/payments').then((m) => ({ default: m.PaymentsPage })))
const ReportsPage = lazy(() => import('@/pages/reports').then((m) => ({ default: m.ReportsPage })))
const WebhooksPage = lazy(() => import('@/pages/webhooks').then((m) => ({ default: m.WebhooksPage })))
const OAuthCallbackPage = lazy(() => import('@/pages/oauth-callback').then((m) => ({ default: m.OAuthCallbackPage })))

function withSuspense(element: ReactNode) {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin size="large" />
        </div>
      }
    >
      {element}
    </Suspense>
  )
}

const router = createBrowserRouter([
  {
    errorElement: <RouteErrorElement />,
    children: [
      {
        element: <PublicOnlyRoute />,
        children: [
          { path: '/login', element: withSuspense(<LoginPage />) },
          { path: '/register', element: withSuspense(<RegisterPage />) },
        ],
      },
      { path: '/oauth/callback', element: withSuspense(<OAuthCallbackPage />) },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { path: '/', element: <Navigate to="/dashboard" replace /> },
              { path: '/dashboard', element: withSuspense(<DashboardPage />) },
              { path: '/products', element: withSuspense(<ProductsPage />) },
              { path: '/orders', element: withSuspense(<OrdersPage />) },
              { path: '/departments', element: withSuspense(<DepartmentsPage />) },
              { path: '/tasks', element: withSuspense(<TasksPage />) },
              { path: '/chat', element: withSuspense(<ChatPage />) },
              { path: '/notifications', element: withSuspense(<NotificationsPage />) },
              { path: '/payments', element: withSuspense(<PaymentsPage />) },
              { path: '/profile', element: withSuspense(<ProfilePage />) },
              { path: '/health', element: withSuspense(<HealthPage />) },
              {
                element: <RoleRoute roles={['admin']} />,
                children: [
                  { path: '/users', element: withSuspense(<UsersPage />) },
                  { path: '/webhooks', element: withSuspense(<WebhooksPage />) },
                  { path: '/audit', element: withSuspense(<AuditPage />) },
                ],
              },
              {
                element: <RoleRoute roles={['admin', 'manager']} />,
                children: [
                  { path: '/employees', element: withSuspense(<EmployeesPage />) },
                  { path: '/email-campaigns', element: withSuspense(<EmailCampaignsPage />) },
                  { path: '/sms-campaigns', element: withSuspense(<SmsCampaignsPage />) },
                  { path: '/reports', element: withSuspense(<ReportsPage />) },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
