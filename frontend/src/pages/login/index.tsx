import { useState } from 'react';
import { App, Button, Card, Form, Input, Modal, Typography } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/shared/api/endpoints';
import { setSession } from '@/entities/session/model';
import { getErrorMessage } from '@/shared/lib/utils';
import type { LoginPayload } from '@/shared/types/api';

type ForgotForm = { email: string };
type ResetForm = { email: string; code: string; newPassword: string };

export function LoginPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [form] = Form.useForm<LoginPayload>();
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [forgotForm] = Form.useForm<ForgotForm>();
  const [resetForm] = Form.useForm<ResetForm>();

  const loginMutation = useMutation({
    mutationFn: authApi.login,
    onSuccess: (data) => {
      setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken });
      message.success('Logged in');
      navigate('/dashboard', { replace: true });
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const forgotMutation = useMutation({
    mutationFn: authApi.forgotPassword,
    onSuccess: (data, variables) => {
      const code = data.code ?? data.devCode ?? null;
      setDevCode(code);
      resetForm.setFieldsValue({ email: variables.email, code: code ?? '' });
      message.success('Reset code generated');
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const resetMutation = useMutation({
    mutationFn: authApi.resetPassword,
    onSuccess: () => {
      message.success('Password reset. You can sign in now.');
      setResetOpen(false);
      setDevCode(null);
      forgotForm.resetFields();
      resetForm.resetFields();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  return (
    <div className="auth-shell">
      <Card className="auth-card">
        <div className="auth-brand">
          <h1>Sign in</h1>
          <p>Access the API test console</p>
        </div>
        <Form<LoginPayload> form={form} layout="vertical" onFinish={(v) => loginMutation.mutate(v)} initialValues={{ email: 'admin@example.com', password: 'Admin123!' }}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="admin@example.com" autoComplete="email" />
          </Form.Item>
          <Form.Item name="password" label="Password" rules={[{ required: true }]}>
            <Input.Password placeholder="Password" autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loginMutation.isPending}>
            Sign in
          </Button>
        </Form>
        <div style={{ marginTop: 12, textAlign: 'right' }}>
          <Button type="link" size="small" onClick={() => setForgotOpen(true)} style={{ padding: 0 }}>
            Forgot password?
          </Button>
        </div>
        <Typography.Paragraph style={{ marginTop: 8, marginBottom: 0, textAlign: 'center' }}>
          No account? <Link to="/register">Register</Link>
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0, fontSize: 12 }}>
          Seeded: admin@example.com / Admin123! · manager@example.com / Manager123! · user@example.com / User123!
        </Typography.Paragraph>
      </Card>

      <Modal
        title="Forgot password"
        open={forgotOpen}
        onCancel={() => setForgotOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form form={forgotForm} layout="vertical" onFinish={(v) => forgotMutation.mutate(v)}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="user@example.com" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={forgotMutation.isPending}>
            Generate reset code
          </Button>
        </Form>
        {devCode && (
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            Dev code: <Typography.Text code>{devCode}</Typography.Text>
          </Typography.Paragraph>
        )}
        <Button
          type="link"
          onClick={() => { setForgotOpen(false); setResetOpen(true); }}
          style={{ paddingLeft: 0, marginTop: 8 }}
        >
          I already have a code
        </Button>
      </Modal>

      <Modal
        title="Reset password"
        open={resetOpen}
        onCancel={() => setResetOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form form={resetForm} layout="vertical" onFinish={(v) => resetMutation.mutate(v)}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="code" label="Reset code" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="newPassword" label="New password" rules={[{ required: true, min: 8 }]} extra="Min 8 chars with uppercase, lowercase and a digit.">
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={resetMutation.isPending}>
            Reset password
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
