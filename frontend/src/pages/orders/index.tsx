import { useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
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
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Dayjs } from 'dayjs';
import { PageHeader } from '@/shared/ui/PageHeader';
import { ordersApi } from '@/shared/api/endpoints';
import { formatDate, formatMoney, getErrorMessage } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { Order, OrderStatus } from '@/shared/types/api';

const statuses: OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];
const nextStatuses: Record<OrderStatus, OrderStatus[]> = {
  pending: ['paid'],
  paid: ['shipped'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
const statusColor: Record<OrderStatus, string> = {
  pending: 'gold',
  paid: 'blue',
  shipped: 'geekblue',
  delivered: 'green',
  cancelled: 'red',
};

type OrderForm = {
  shippingAddress: string;
  notes?: string;
  items: { productId: number; quantity: number }[];
};

export function OrdersPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const role = useSessionStore((s) => s.user?.role);
  const isStaff = role === 'admin' || role === 'manager';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [statusFilter, setStatusFilter] = useState<OrderStatus>();
  const [userIdFilter, setUserIdFilter] = useState<number>();
  const [searchDraft, setSearchDraft] = useState('');
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm<OrderForm>();
  const [detail, setDetail] = useState<Order | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const filters = {
    status: statusFilter,
    userId: userIdFilter,
    search: searchDraft || undefined,
    dateFrom: range?.[0] ? range[0].startOf('day').toISOString() : undefined,
    dateTo: range?.[1] ? range[1].endOf('day').toISOString() : undefined,
  };

  const params = { page, limit, ...filters, sortBy, order };

  const listQuery = useQuery({
    queryKey: ['orders', params],
    queryFn: () => ordersApi.list(params),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['orders'] });
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };

  const createMutation = useMutation({
    mutationFn: ordersApi.create,
    onSuccess: () => {
      message.success('Order created');
      setCreateOpen(false);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => ordersApi.updateStatus(id, status),
    onSuccess: () => {
      message.success('Status updated');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const cancelMutation = useMutation({
    mutationFn: ordersApi.cancel,
    onSuccess: () => {
      message.success('Order cancelled');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const openDetail = async (id: number) => {
    try {
      setDetail(await ordersApi.get(id));
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const columns: ColumnsType<Order> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Order #', dataIndex: 'orderNumber', width: 180 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 140,
      render: (v: OrderStatus) => <Tag color={statusColor[v]}>{v}</Tag>,
    },
    { title: 'Total', dataIndex: 'total', width: 120, render: (v: number | string) => formatMoney(v) },
    { title: 'User', dataIndex: 'userId', width: 90 },
    {
      title: 'Items',
      key: 'items',
      width: 80,
      render: (_, r) => r.items?.length ?? 0,
    },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 320,
      render: (_, record) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => void openDetail(record.id)}>View</Button>
          {isStaff && nextStatuses[record.status].length > 0 && (
            <Select
              key={record.status}
              size="small"
              placeholder="Set status"
              style={{ width: 130 }}
              options={nextStatuses[record.status].map((s) => ({ value: s, label: s }))}
              onChange={(status) => statusMutation.mutate({ id: record.id, status })}
            />
          )}
          {record.status === 'pending' || record.status === 'paid' ? (
            <Popconfirm title="Cancel order and restore stock?" onConfirm={() => cancelMutation.mutate(record.id)} okText="Cancel order" okButtonProps={{ danger: true }}>
              <Button size="small" danger>Cancel</Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Ownership rules, status transitions and transactional stock changes."
        extra={<Button type="primary" onClick={() => { form.resetFields(); form.setFieldsValue({ items: [{ productId: 1, quantity: 1 }] }); setCreateOpen(true); }}>Create order</Button>}
      />

      <Card className="page-card mb-16">
        <Space wrap>
          <Input.Search
            placeholder="Search order # / customer"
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
          {isStaff && (
            <InputNumber
              placeholder="User ID"
              min={1}
              value={userIdFilter}
              onChange={(v) => { setUserIdFilter(v ?? undefined); setPage(1); }}
              style={{ width: 110 }}
            />
          )}
          <DatePicker.RangePicker
            value={range}
            onChange={(v) => { setRange(v as [Dayjs | null, Dayjs | null] | null); setPage(1); }}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 150 }}
            options={[
              { value: 'createdAt', label: 'Created' },
              { value: 'total', label: 'Total' },
              { value: 'status', label: 'Status' },
              { value: 'orderNumber', label: 'Order #' },
            ]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[
              { value: 'asc', label: 'ASC' },
              { value: 'desc', label: 'DESC' },
            ]}
          />
          <Button onClick={() => { setStatusFilter(undefined); setUserIdFilter(undefined); setSearchDraft(''); setRange(null); setPage(1); }}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.data ?? []}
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
        title="Create order"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        width={680}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => createMutation.mutate(v)}>
          <Form.Item name="shippingAddress" label="Shipping address" rules={[{ required: true, min: 5 }]}>
            <Input.TextArea rows={2} placeholder="221B Baker Street, London" />
          </Form.Item>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.List name="items">
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space key={field.key} align="baseline" style={{ display: 'flex' }}>
                    <Form.Item
                      name={[field.name, 'productId']}
                      label={field.name === 0 ? 'Product ID' : undefined}
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={1} placeholder="1" />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'quantity']}
                      label={field.name === 0 ? 'Quantity' : undefined}
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={1} max={100} placeholder="1" />
                    </Form.Item>
                    {fields.length > 1 && (
                      <MinusCircleOutlined onClick={() => remove(field.name)} style={{ color: '#ef4444' }} />
                    )}
                  </Space>
                ))}
                <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ productId: 1, quantity: 1 })}>
                  Add item
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Drawer title={detail ? `Order #${detail.id}` : 'Order'} open={detailOpen} onClose={() => setDetailOpen(false)} width={560}>
        {detail && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div className="kv">
              <span className="k">Order number</span><span>{detail.orderNumber}</span>
              <span className="k">Status</span><span><Tag color={statusColor[detail.status]}>{detail.status}</Tag></span>
              <span className="k">Total</span><span>{formatMoney(detail.total)}</span>
              <span className="k">User ID</span><span>{detail.userId}</span>
              <span className="k">Address</span><span>{detail.shippingAddress}</span>
              <span className="k">Notes</span><span>{detail.notes ?? '-'}</span>
              <span className="k">Created</span><span>{formatDate(detail.createdAt)}</span>
            </div>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={detail.items}
              columns={[
                { title: 'Product', dataIndex: 'productName', render: (_: unknown, r) => `${r.productName} (${r.productSku})` },
                { title: 'Qty', dataIndex: 'quantity', width: 70 },
                { title: 'Unit price', dataIndex: 'unitPrice', render: (v: number | string) => formatMoney(v) },
              ]}
            />
            <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
          </Space>
        )}
      </Drawer>
    </>
  );
}

