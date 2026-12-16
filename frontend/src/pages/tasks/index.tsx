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
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/shared/ui/PageHeader';
import { employeesApi, tasksApi } from '@/shared/api/endpoints';
import { formatDate, getErrorMessage } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { Task } from '@/shared/types/api';
import type { TaskStatus } from '@/shared/types';

const statuses: TaskStatus[] = ['todo', 'in_progress', 'done'];
const statusColor: Record<TaskStatus, string> = {
  todo: 'default',
  in_progress: 'blue',
  done: 'green',
};

type TaskForm = {
  title: string;
  description?: string;
  status?: TaskStatus;
  assignedEmployeeId?: number;
};

export function TasksPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const role = useSessionStore((s) => s.user?.role);
  const canWrite = role === 'admin' || role === 'manager';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [searchDraft, setSearchDraft] = useState('');
  const [statusFilter, setStatusFilter] = useState<TaskStatus>();
  const [employeeFilter, setEmployeeFilter] = useState<number>();
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [form] = Form.useForm<TaskForm>();
  const [detail, setDetail] = useState<Task | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const employeesQuery = useQuery({
    queryKey: ['employees', 'options'],
    queryFn: () => employeesApi.list({ page: 1, limit: 100 }),
  });

  const params = {
    page,
    limit,
    search: searchDraft || undefined,
    status: statusFilter,
    assignedEmployeeId: employeeFilter,
    sortBy,
    order,
  };

  const listQuery = useQuery({
    queryKey: ['tasks', params],
    queryFn: () => tasksApi.list(params),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['tasks'] });

  const saveMutation = useMutation({
    mutationFn: (values: TaskForm) =>
      editing ? tasksApi.update(editing.id, values) : tasksApi.create(values),
    onSuccess: () => {
      message.success(editing ? 'Task updated' : 'Task created');
      setEditorOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const removeMutation = useMutation({
    mutationFn: tasksApi.remove,
    onSuccess: () => {
      message.success('Task deleted');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ status: 'todo' });
    setEditorOpen(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    form.setFieldsValue({
      title: t.title,
      description: t.description ?? undefined,
      status: t.status,
      assignedEmployeeId: t.assignedEmployeeId ?? undefined,
    });
    setEditorOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      setDetail(await tasksApi.get(id));
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const employeeOptions = (employeesQuery.data?.items ?? []).map((e) => ({ value: e.id, label: `${e.name} (#${e.id})` }));

  const columns: ColumnsType<Task> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Title', dataIndex: 'title' },
    { title: 'Description', dataIndex: 'description', ellipsis: true, render: (v: string | null) => v ?? '-' },
    { title: 'Status', dataIndex: 'status', width: 130, render: (v: TaskStatus) => <Tag color={statusColor[v]}>{v}</Tag> },
    {
      title: 'Assignee',
      dataIndex: 'assignedEmployee',
      width: 200,
      render: (_: unknown, r) => (r.assignedEmployee ? `${r.assignedEmployee.name} (#${r.assignedEmployee.id})` : '-'),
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
            <Popconfirm title="Delete task?" onConfirm={() => removeMutation.mutate(record.id)} okText="Delete" okButtonProps={{ danger: true }}>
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
        title="Tasks"
        subtitle="CRUD; creation enqueues a BullMQ job and publishes a Redis event."
        extra={canWrite ? <Button type="primary" onClick={openCreate}>Create task</Button> : undefined}
      />

      <Card className="page-card mb-16">
        <Space wrap>
          <Input.Search
            placeholder="Search title/description"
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
            placeholder="Assignee"
            allowClear
            options={employeeOptions}
            value={employeeFilter}
            onChange={(v) => { setEmployeeFilter(v); setPage(1); }}
            style={{ width: 200 }}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 140 }}
            options={[
              { value: 'createdAt', label: 'Created' },
              { value: 'title', label: 'Title' },
              { value: 'status', label: 'Status' },
            ]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[{ value: 'asc', label: 'ASC' }, { value: 'desc', label: 'DESC' }]}
          />
          <Button onClick={() => { setSearchDraft(''); setStatusFilter(undefined); setEmployeeFilter(undefined); setPage(1); }}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.items ?? []}
          loading={listQuery.isLoading}
          scroll={{ x: 1100 }}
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
        title={editing ? `Edit task #${editing.id}` : 'Create task'}
        open={editorOpen}
        onCancel={() => { setEditorOpen(false); setEditing(null); }}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
        width={560}
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          <Form.Item name="title" label="Title" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space size="middle" style={{ display: 'flex' }}>
            <Form.Item name="status" label="Status" style={{ flex: 1 }}>
              <Select options={statuses.map((s) => ({ value: s, label: s }))} />
            </Form.Item>
            <Form.Item name="assignedEmployeeId" label="Assignee" style={{ flex: 2 }}>
              <Select allowClear options={employeeOptions} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>

      <Drawer title={detail ? `Task #${detail.id}` : 'Task'} open={detailOpen} onClose={() => setDetailOpen(false)} width={500}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}

