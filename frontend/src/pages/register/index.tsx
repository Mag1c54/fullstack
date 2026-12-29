import { Button, Form, Input, Typography } from 'antd'
import { Link } from 'react-router-dom'
import { AuthShell } from '@/shared/ui'
import type { RegisterPayload } from '@/shared/types/api'
import { useRegisterPage } from './use-register'

export function RegisterPage() {
  const { mutation, submit } = useRegisterPage()

  return (
    <AuthShell title="Create account" subtitle="Register a new user via /api/v1/auth/register">
      <Form<RegisterPayload> layout="vertical" onFinish={submit}>
        <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
          <Input placeholder="Jane Doe" />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
          <Input placeholder="jane@example.com" autoComplete="email" />
        </Form.Item>
        <Form.Item
          name="password"
          label="Password"
          rules={[
            { required: true, message: 'Enter a password' },
            {
              pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/,
              message: 'Min 8 chars with uppercase, lowercase and a digit',
            },
          ]}
          extra="Must contain uppercase, lowercase and a digit."
        >
          <Input.Password placeholder="StrongPass1" autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" block loading={mutation.isPending}>
          Register
        </Button>
      </Form>
      <Typography.Paragraph style={{ marginTop: 16, marginBottom: 0, textAlign: 'center' }}>
        Already have an account? <Link to="/login">Sign in</Link>
      </Typography.Paragraph>
    </AuthShell>
  )
}
