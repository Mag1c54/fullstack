import { useState } from 'react';
import {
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
import { departmentsApi } from '@/shared/api/endpoints';
import { formatDate, getErrorMessage } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { Department } from '@/shared/types/api';

type DepartmentForm = { name: string; description?: string; isActive?: boolean };

export function DepartmentsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const role = useSessionStore((s) => s.user?.role);
  const canWrite = role === 'admin' || role === 'manager';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [searchDraft, setSearchDraft] = useState('');
  const [activeFilter, setActiveFilter] = useState<boolean>();
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [form] = Form.useForm<DepartmentForm>();
  const [detail, setDetail] = useState<Department | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const params = {
    page,
    limit,
    search: searchDraft || undefined,
    isActive: activeFilter,
    sortBy,
    order,
  };

  const listQuery = useQuery({
    queryKey: ['departments', params],
    queryFn: () => departmentsApi.list(params),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['departments'] });
    void queryClient.invalidateQueries({ queryKey: ['departments', 'dashboard'] });
  };

  const saveMutation = useMutation({
    mutationFn: (values: DepartmentForm) =>
      editing ? departmentsApi.update(editing.id, values) : departmentsApi.create(values),
    onSuccess: () => {
      message.success(editing ? 'Department updated' : 'Department created');
      setEditorOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const removeMutation = useMutation({
    mutationFn: departmentsApi.remove,
    onSuccess: () => {
      message.success('Department deactivated');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ isActive: true });
    setEditorOpen(true);
  };

  const openEdit = (d: Department) => {
    setEditing(d);
    form.setFieldsValue({ name: d.name, description: d.description ?? undefined, isActive: d.isActive });
    setEditorOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      setDetail(await departmentsApi.get(id));
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const columns: ColumnsType<Department> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Description', dataIndex: 'description', ellipsis: true, render: (v: string | null) => v ?? '-' },
    { title: 'Active', dataIndex: 'isActive', width: 90, render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'yes' : 'no'}</Tag> },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 230,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => void openDetail(record.id)}>View</Button>
          {canWrite && <Button size="small" onClick={() => openEdit(record)}>Edit</Button>}
          {role === 'admin' && record.isActive && (
            <Popconfirm title="Deactivate department?" onConfirm={() => removeMutation.mutate(record.id)} okText="Deactivate" okButtonProps={{ danger: true }}>
              <Button size="small" danger>Delete</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Raw entity endpoints (no data wrapper) with Redis-cached reads."
        extra={canWrite ? <Button type="primary" onClick={openCreate}>Create department</Button> : undefined}
      />

      <Card className="page-card mb-16">
        <Space wrap>
          <Input.Search
            placeholder="Search name/description"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onSearch={() => setPage(1)}
            allowClear
            style={{ width: 260 }}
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
            style={{ width: 140 }}
            options={[{ value: 'createdAt', label: 'Created' }, { value: 'name', label: 'Name' }]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[{ value: 'asc', label: 'ASC' }, { value: 'desc', label: 'DESC' }]}
          />
          <Button onClick={() => { setSearchDraft(''); setActiveFilter(undefined); setPage(1); }}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.items ?? []}
          loading={listQuery.isLoading}
          scroll={{ x: 900 }}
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
        title={editing ? `Edit department #${editing.id}` : 'Create department'}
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
          <Form.Item name="description" label="Description" rules={[{ min: 2 }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer title={detail ? `Department #${detail.id}` : 'Department'} open={detailOpen} onClose={() => setDetailOpen(false)} width={480}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}
