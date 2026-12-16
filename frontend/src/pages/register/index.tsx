import { App, Button, Card, Form, Input, Typography } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/shared/api/endpoints';
import { setSession } from '@/entities/session/model';
import { getErrorMessage } from '@/shared/lib/utils';
import type { RegisterPayload } from '@/shared/types/api';

export function RegisterPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();

  const mutation = useMutation({
    mutationFn: authApi.register,
    onSuccess: (data) => {
      setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken });
      message.success('Account created');
      navigate('/dashboard', { replace: true });
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  return (
    <div className="auth-shell">
      <Card className="auth-card">
        <div className="auth-brand">
          <h1>Create account</h1>
          <p>Register a new user via /api/v1/auth/register</p>
        </div>
        <Form<RegisterPayload> layout="vertical" onFinish={(v) => mutation.mutate(v)}>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input placeholder="Jane Doe" />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="jane@example.com" autoComplete="email" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[{ required: true, min: 8, message: 'Min 8 chars, upper/lower/digit' }]}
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
      </Card>
    </div>
  );
}
