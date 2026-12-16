import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/shared/ui/PageHeader';
import { usersApi } from '@/shared/api/endpoints';
import { formatDate, getErrorMessage } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { User, UserRole } from '@/shared/types/api';

const roles: UserRole[] = ['admin', 'manager', 'user'];

type UserForm = {
  name: string;
  email: string;
  password?: string;
  role?: UserRole;
  isActive?: boolean;
};

export function UsersPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const currentUser = useSessionStore((s) => s.user);
  const isAdmin = currentUser?.role === 'admin';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [searchDraft, setSearchDraft] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole>();
  const [activeFilter, setActiveFilter] = useState<boolean>();
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form] = Form.useForm<UserForm>();
  const [detail, setDetail] = useState<User | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const params = {
    page,
    limit,
    search: searchDraft || undefined,
    role: roleFilter,
    isActive: activeFilter,
    sortBy,
    order,
  };

  const listQuery = useQuery({
    queryKey: ['users', params],
    queryFn: () => usersApi.list(params),
    enabled: isAdmin,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    void queryClient.invalidateQueries({ queryKey: ['users', 'dashboard'] });
  };

  const saveMutation = useMutation({
    mutationFn: async (values: UserForm) => {
      if (editing) {
        return usersApi.update(editing.id, {
          name: values.name,
          email: values.email,
          role: values.role,
          isActive: values.isActive,
          ...(values.password ? { password: values.password } : {}),
        });
      }
      if (!values.password) throw new Error('Password is required');
      return usersApi.create({
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
      });
    },
    onSuccess: () => {
      message.success(editing ? 'User updated' : 'User created');
      setEditorOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const removeMutation = useMutation({
    mutationFn: usersApi.remove,
    onSuccess: () => {
      message.success('User deactivated');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ role: 'user', isActive: true });
    setEditorOpen(true);
  };

  const openEdit = (user: User) => {
    setEditing(user);
    form.setFieldsValue({ name: user.name, email: user.email, role: user.role, isActive: user.isActive, password: undefined });
    setEditorOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      setDetail(await usersApi.get(id));
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const columns: ColumnsType<User> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Email', dataIndex: 'email', ellipsis: true },
    { title: 'Role', dataIndex: 'role', width: 110, render: (v: UserRole) => <Tag color={v === 'admin' ? 'red' : v === 'manager' ? 'blue' : 'default'}>{v}</Tag> },
    { title: 'Active', dataIndex: 'isActive', width: 90, render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'yes' : 'no'}</Tag> },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => void openDetail(record.id)}>View</Button>
          <Button size="small" onClick={() => openEdit(record)}>Edit</Button>
          {record.id !== currentUser?.id && record.isActive && (
            <Popconfirm title="Deactivate this user?" onConfirm={() => removeMutation.mutate(record.id)} okText="Deactivate" okButtonProps={{ danger: true }}>
              <Button size="small" danger>Deactivate</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Users" subtitle="Admin-only endpoints." />
        <Alert
          type="warning"
          showIcon
          message="Admin role required"
          description="GET/POST/PATCH/DELETE /api/v1/users are restricted to admins. Use admin@example.com / Admin123! to test them."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Admin CRUD with role/status filters and soft delete."
        extra={<Button type="primary" onClick={openCreate}>Create user</Button>}
      />

      <Card className="page-card mb-16">
        <Space wrap>
          <Input.Search
            placeholder="Search name/email"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onSearch={() => setPage(1)}
            allowClear
            style={{ width: 240 }}
          />
          <Select
            placeholder="Role"
            allowClear
            options={roles.map((r) => ({ value: r, label: r }))}
            value={roleFilter}
            onChange={(v) => { setRoleFilter(v); setPage(1); }}
            style={{ width: 140 }}
          />
          <Select
            placeholder="Active"
            allowClear
            options={[{ value: true, label: 'active' }, { value: false, label: 'inactive' }]}
            value={activeFilter}
            onChange={(v) => { setActiveFilter(v); setPage(1); }}
            style={{ width: 140 }}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 150 }}
            options={[
              { value: 'createdAt', label: 'Created' },
              { value: 'name', label: 'Name' },
              { value: 'email', label: 'Email' },
              { value: 'role', label: 'Role' },
            ]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[{ value: 'asc', label: 'ASC' }, { value: 'desc', label: 'DESC' }]}
          />
          <Button onClick={() => { setSearchDraft(''); setRoleFilter(undefined); setActiveFilter(undefined); setPage(1); }}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.data ?? []}
          loading={listQuery.isLoading}
          scroll={{ x: 1000 }}
          pagination={{
            current: page,
            pageSize: limit,
            total: listQuery.data?.meta.total ?? 0,
            showSizeChanger: true,
            onChange: (p, size) => { setPage(p); setLimit(size); },
          }}
        />
      </Card>

      <Modal
        title={editing ? `Edit user #${editing.id}` : 'Create user'}
        open={editorOpen}
        onCancel={() => { setEditorOpen(false); setEditing(null); }}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="password"
            label={editing ? 'New password (optional)' : 'Password'}
            rules={editing ? [{ min: 8 }] : [{ required: true, min: 8 }]}
            extra="Min 8 chars with uppercase, lowercase and a digit."
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item name="role" label="Role">
            <Select options={roles.map((r) => ({ value: r, label: r }))} />
          </Form.Item>
          {editing && (
            <Form.Item name="isActive" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Drawer title={detail ? `User #${detail.id}` : 'User'} open={detailOpen} onClose={() => setDetailOpen(false)} width={480}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}
