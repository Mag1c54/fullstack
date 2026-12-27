import {
  ApiOutlined,
  ApartmentOutlined,
  AuditOutlined,
  BellOutlined,
  CreditCardOutlined,
  DashboardOutlined,
  FileTextOutlined,
  HeartOutlined,
  LogoutOutlined,
  MailOutlined,
  MessageOutlined,
  MobileOutlined,
  ProfileOutlined,
  ReloadOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Avatar, Dropdown, Layout, Menu, Space, Typography, theme } from 'antd'
import type { PropsWithChildren, ReactNode } from 'react'
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import { useSessionStore, clearSession, getRefreshToken } from '@/entities/session/model'
import { NotificationBell } from '@/features/notification-bell'
import { authApi } from '@/shared/api/endpoints'
import { refreshAccessToken } from '@/shared/api/http'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { getErrorMessage } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { UserRole } from '@/shared/types'
import { App as AntApp } from 'antd'

const { Header, Sider, Content } = Layout

type NavItem = {
  key: string
  icon: ReactNode
  label: ReactNode
  roles?: readonly UserRole[]
}

const navItems: NavItem[] = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: <Link to="/dashboard">Dashboard</Link> },
  { key: '/products', icon: <ShopOutlined />, label: <Link to="/products">Products</Link> },
  { key: '/orders', icon: <ShoppingCartOutlined />, label: <Link to="/orders">Orders</Link> },
  { key: '/users', icon: <UserOutlined />, label: <Link to="/users">Users</Link>, roles: ['admin'] },
  { key: '/departments', icon: <ApartmentOutlined />, label: <Link to="/departments">Departments</Link> },
  {
    key: '/employees',
    icon: <TeamOutlined />,
    label: <Link to="/employees">Employees</Link>,
    roles: ['admin', 'manager'],
  },
  { key: '/tasks', icon: <UnorderedListOutlined />, label: <Link to="/tasks">Tasks</Link> },
  { key: '/chat', icon: <MessageOutlined />, label: <Link to="/chat">Chat</Link> },
  { key: '/notifications', icon: <BellOutlined />, label: <Link to="/notifications">Notifications</Link> },
  {
    key: '/email-campaigns',
    icon: <MailOutlined />,
    label: <Link to="/email-campaigns">Email</Link>,
    roles: ['admin', 'manager'],
  },
  {
    key: '/sms-campaigns',
    icon: <MobileOutlined />,
    label: <Link to="/sms-campaigns">SMS</Link>,
    roles: ['admin', 'manager'],
  },
  { key: '/payments', icon: <CreditCardOutlined />, label: <Link to="/payments">Payments</Link> },
  {
    key: '/reports',
    icon: <FileTextOutlined />,
    label: <Link to="/reports">Reports</Link>,
    roles: ['admin', 'manager'],
  },
  { key: '/webhooks', icon: <ApiOutlined />, label: <Link to="/webhooks">Webhooks</Link>, roles: ['admin'] },
  { key: '/audit', icon: <AuditOutlined />, label: <Link to="/audit">Audit Logs</Link>, roles: ['admin'] },
  { key: '/health', icon: <HeartOutlined />, label: <Link to="/health">System / Health</Link> },
  { key: '/profile', icon: <ProfileOutlined />, label: <Link to="/profile">Profile</Link> },
]

export function AppLayout({ children }: PropsWithChildren) {
  const location = useLocation()
  const navigate = useNavigate()
  const { message } = AntApp.useApp()
  const user = useSessionStore((s) => s.user)
  const { token } = theme.useToken()

  const visibleNavItems = navItems.filter(
    (item) => !item.roles || (user?.role !== undefined && item.roles.includes(user.role)),
  )

  const selected =
    visibleNavItems.find((i) => location.pathname === i.key || location.pathname.startsWith(i.key + '/'))?.key ??
    '/dashboard'

  const onRefreshToken = async () => {
    const refreshToken = getRefreshToken()
    if (!refreshToken) {
      message.warning('No refresh token in session')
      return
    }
    const accessToken = await refreshAccessToken()
    if (accessToken) {
      message.success('Tokens refreshed')
    } else {
      message.error('Session expired. Please sign in again.')
      navigate('/login', { replace: true })
    }
  }

  const onLogout = async () => {
    try {
      await authApi.logout()
    } catch (e) {
      // token may already be invalid; still clear locally
      console.warn('logout failed:', getErrorMessage(e))
    } finally {
      clearSession()
      navigate('/login', { replace: true })
      message.success('Logged out')
    }
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider breakpoint="lg" collapsedWidth={64} style={{ borderRight: '1px solid rgba(255,255,255,0.06)' }}>
        <div
          style={{
            height: 56,
            display: 'flex',
            alignItems: 'center',
            padding: '0 20px',
            color: '#fff',
            fontWeight: 700,
            fontSize: 16,
            letterSpacing: 0.2,
          }}
        >
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Fullstack Admin</span>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selected]}
          items={visibleNavItems.map(({ key, icon, label }) => ({ key, icon, label }))}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: token.colorBgContainer,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <Typography.Text strong style={{ fontSize: 15 }}>
            API Test Console
          </Typography.Text>
          <Space size={12}>
            <NotificationBell />
            {user?.role && <StatusTag value={user.role} colors={STATUS_COLORS.role} />}
            <Dropdown
              menu={{
                items: [
                  { key: 'profile', icon: <ProfileOutlined />, label: 'Profile', onClick: () => navigate('/profile') },
                  { key: 'refresh', icon: <ReloadOutlined />, label: 'Refresh token', onClick: onRefreshToken },
                  { type: 'divider' },
                  { key: 'logout', icon: <LogoutOutlined />, label: 'Logout', danger: true, onClick: onLogout },
                ],
              }}
            >
              <Space style={{ cursor: 'pointer' }}>
                <Avatar size="small" icon={<UserOutlined />} />
                <span style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name || user?.email || 'User'}
                </span>
              </Space>
            </Dropdown>
          </Space>
        </Header>
        <Content style={{ padding: 24 }}>
          <div style={{ maxWidth: 1480, margin: '0 auto' }}>{children ?? <Outlet />}</div>
        </Content>
      </Layout>
    </Layout>
  )
}
