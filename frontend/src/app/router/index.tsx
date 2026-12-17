import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { Spin } from 'antd'
import { AppLayout } from '@/widgets/app-layout'
import { ProtectedRoute, PublicOnlyRoute } from './guards'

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
    element: <PublicOnlyRoute />,
    children: [
      { path: '/login', element: withSuspense(<LoginPage />) },
      { path: '/register', element: withSuspense(<RegisterPage />) },
    ],
  },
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
          { path: '/users', element: withSuspense(<UsersPage />) },
          { path: '/departments', element: withSuspense(<DepartmentsPage />) },
          { path: '/employees', element: withSuspense(<EmployeesPage />) },
          { path: '/tasks', element: withSuspense(<TasksPage />) },
          { path: '/chat', element: withSuspense(<ChatPage />) },
          { path: '/audit', element: withSuspense(<AuditPage />) },
          { path: '/profile', element: withSuspense(<ProfilePage />) },
          { path: '/health', element: withSuspense(<HealthPage />) },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
