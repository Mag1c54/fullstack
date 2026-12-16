import { useState } from 'react';
import {
  App,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Upload,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { UploadProps } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/shared/ui/PageHeader';
import { departmentsApi, employeesApi } from '@/shared/api/endpoints';
import { formatDate, formatMoney, getErrorMessage } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { Employee } from '@/shared/types/api';
import type { EmployeeStatus } from '@/shared/types';

const statuses: EmployeeStatus[] = ['active', 'inactive', 'on_leave'];
const statusColor: Record<EmployeeStatus, string> = {
  active: 'green',
  inactive: 'default',
  on_leave: 'gold',
};

type EmployeeForm = {
  name: string;
  email: string;
  position?: string;
  salary?: number;
  status?: EmployeeStatus;
  departmentId?: number;
};

export function EmployeesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const role = useSessionStore((s) => s.user?.role);
  const canWrite = role === 'admin' || role === 'manager';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [searchDraft, setSearchDraft] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus>();
  const [departmentFilter, setDepartmentFilter] = useState<number>();
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form] = Form.useForm<EmployeeForm>();
  const [detail, setDetail] = useState<Employee | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'options'],
    queryFn: () => departmentsApi.list({ page: 1, limit: 100 }),
  });

  const params = {
    page,
    limit,
    search: searchDraft || undefined,
    status: statusFilter,
    departmentId: departmentFilter,
    sortBy,
    order,
  };

  const listQuery = useQuery({
    queryKey: ['employees', params],
    queryFn: () => employeesApi.list(params),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['employees'] });

  const saveMutation = useMutation({
    mutationFn: (values: EmployeeForm) =>
      editing ? employeesApi.update(editing.id, values) : employeesApi.create(values),
    onSuccess: () => {
      message.success(editing ? 'Employee updated' : 'Employee created');
      setEditorOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const removeMutation = useMutation({
    mutationFn: employeesApi.remove,
    onSuccess: () => {
      message.success('Employee deleted');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const imageMutation = useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => employeesApi.uploadImage(id, file),
    onSuccess: () => {
      message.success('Image uploaded');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const deleteImageMutation = useMutation({
    mutationFn: employeesApi.deleteImage,
    onSuccess: () => {
      message.success('Image removed');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const uploadRequest = (id: number): UploadProps['customRequest'] => (options) => {
    imageMutation.mutate(
      { id, file: options.file as File },
      {
        onSuccess: () => options.onSuccess?.({}),
        onError: (e) => options.onError?.(e as Error),
      },
    );
  };

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ status: 'active' });
    setEditorOpen(true);
  };

  const openEdit = (e: Employee) => {
    setEditing(e);
    form.setFieldsValue({
      name: e.name,
      email: e.email,
      position: e.position ?? undefined,
      salary: e.salary === null ? undefined : Number(e.salary),
      status: e.status,
      departmentId: e.departmentId ?? undefined,
    });
    setEditorOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      setDetail(await employeesApi.get(id));
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const columns: ColumnsType<Employee> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Email', dataIndex: 'email', ellipsis: true },
    { title: 'Position', dataIndex: 'position', render: (v: string | null) => v ?? '-' },
    { title: 'Department', dataIndex: ['department', 'name'], render: (_: unknown, r) => r.department?.name ?? '-' },
    { title: 'Salary', dataIndex: 'salary', width: 120, render: (v: number | string | null) => (v === null ? '-' : formatMoney(v)) },
    { title: 'Status', dataIndex: 'status', width: 110, render: (v: EmployeeStatus) => <Tag color={statusColor[v]}>{v}</Tag> },
    {
      title: 'Image',
      dataIndex: 'imageKey',
      width: 160,
      render: (v: string | null, record) => (
        <Space size="small">
          <Tag color={v ? 'blue' : 'default'}>{v ? 'yes' : 'no'}</Tag>
          {canWrite && (
            <>
              <Upload showUploadList={false} customRequest={uploadRequest(record.id)}>
                <Button size="small">Upload</Button>
              </Upload>
              {v && (
                <Popconfirm title="Remove image?" onConfirm={() => deleteImageMutation.mutate(record.id)} okText="Remove" okButtonProps={{ danger: true }}>
                  <Button size="small" danger>Remove</Button>
                </Popconfirm>
              )}
            </>
          )}
        </Space>
      ),
    },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => void openDetail(record.id)}>View</Button>
          {canWrite && <Button size="small" onClick={() => openEdit(record)}>Edit</Button>}
          {role === 'admin' && (
            <Popconfirm title="Delete employee?" onConfirm={() => removeMutation.mutate(record.id)} okText="Delete" okButtonProps={{ danger: true }}>
              <Button size="small" danger>Delete</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const departmentOptions = (departmentsQuery.data?.items ?? []).map((d) => ({ value: d.id, label: d.name }));

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle="CRUD plus S3-compatible image upload (field name: image)."
        extra={canWrite ? <Button type="primary" onClick={openCreate}>Create employee</Button> : undefined}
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
            placeholder="Status"
            allowClear
            options={statuses.map((s) => ({ value: s, label: s }))}
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1); }}
            style={{ width: 150 }}
          />
          <Select
            placeholder="Department"
            allowClear
            options={departmentOptions}
            value={departmentFilter}
            onChange={(v) => { setDepartmentFilter(v); setPage(1); }}
            style={{ width: 200 }}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 150 }}
            options={[
              { value: 'createdAt', label: 'Created' },
              { value: 'name', label: 'Name' },
              { value: 'email', label: 'Email' },
              { value: 'salary', label: 'Salary' },
              { value: 'status', label: 'Status' },
            ]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[{ value: 'asc', label: 'ASC' }, { value: 'desc', label: 'DESC' }]}
          />
          <Button onClick={() => { setSearchDraft(''); setStatusFilter(undefined); setDepartmentFilter(undefined); setPage(1); }}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.items ?? []}
          loading={listQuery.isLoading}
          scroll={{ x: 1300 }}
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
        title={editing ? `Edit employee #${editing.id}` : 'Create employee'}
        open={editorOpen}
        onCancel={() => { setEditorOpen(false); setEditing(null); }}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
        width={600}
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="position" label="Position">
            <Input />
          </Form.Item>
          <Space size="middle" style={{ display: 'flex' }}>
            <Form.Item name="salary" label="Salary" style={{ flex: 1 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label="Status" style={{ flex: 1 }}>
              <Select options={statuses.map((s) => ({ value: s, label: s }))} />
            </Form.Item>
            <Form.Item name="departmentId" label="Department" style={{ flex: 1 }}>
              <Select allowClear options={departmentOptions} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>

      <Drawer title={detail ? `Employee #${detail.id}` : 'Employee'} open={detailOpen} onClose={() => setDetailOpen(false)} width={520}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}

