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
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/shared/ui/PageHeader';
import { productsApi } from '@/shared/api/endpoints';
import { getErrorMessage, formatDate, formatMoney } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { Product, ProductV2 } from '@/shared/types/api';
import type { ProductCategory } from '@/shared/types';

const categories = [
  { value: 'electronics', label: 'Electronics' },
  { value: 'books', label: 'Books' },
  { value: 'home', label: 'Home' },
  { value: 'sports', label: 'Sports' },
  { value: 'other', label: 'Other' },
];

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
  { value: 'rating', label: 'Rating' },
  { value: 'stock', label: 'Stock' },
];

type ProductForm = {
  sku: string;
  name: string;
  description?: string;
  price: number;
  stock: number;
  category: ProductCategory;
  rating?: number;
  isActive?: boolean;
};

export function ProductsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const role = useSessionStore((s) => s.user?.role);
  const canWrite = role === 'admin' || role === 'manager';

  const [version, setVersion] = useState<'v1' | 'v2'>('v1');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [filters, setFilters] = useState<Record<string, string | number | boolean | undefined>>({});
  const [searchDraft, setSearchDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<string>();
  const [minPriceDraft, setMinPriceDraft] = useState<number>();
  const [maxPriceDraft, setMaxPriceDraft] = useState<number>();
  const [inStockDraft, setInStockDraft] = useState(false);
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form] = Form.useForm<ProductForm>();
  const [detail, setDetail] = useState<Product | ProductV2 | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const params = { page, limit, ...filters, sortBy, order };

  const listQuery = useQuery<{ data?: Product[]; meta?: { total: number } } | { items?: ProductV2[]; pagination?: { total: number } }>({
    queryKey: ['products', version, params],
    queryFn: () =>
      version === 'v1'
        ? productsApi.listV1(params)
        : productsApi.listV2(params),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['products', 'dashboard'] });
  };

  const saveMutation = useMutation({
    mutationFn: async (values: ProductForm) => {
      if (editing) {
        return version === 'v1'
          ? productsApi.updateV1(editing.id, values)
          : productsApi.updateV2(editing.id, values);
      }
      return version === 'v1' ? productsApi.createV1(values) : productsApi.createV2(values);
    },
    onSuccess: () => {
      message.success(editing ? 'Product updated' : 'Product created');
      setEditorOpen(false);
      setEditing(null);
      form.resetFields();
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => (version === 'v1' ? productsApi.removeV1(id) : productsApi.removeV2(id)),
    onSuccess: () => {
      message.success('Product deactivated');
      invalidate();
    },
    onError: (e) => message.error(getErrorMessage(e)),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ category: 'electronics', stock: 0, price: 1, isActive: true });
    setEditorOpen(true);
  };

  const openEdit = (product: Product) => {
    setEditing(product);
    form.setFieldsValue({
      sku: product.sku,
      name: product.name,
      description: product.description ?? undefined,
      price: Number(product.price),
      stock: product.stock,
      category: product.category,
      rating: product.rating === null ? undefined : Number(product.rating),
      isActive: product.isActive,
    });
    setEditorOpen(true);
  };

  const applyFilters = () => {
    setPage(1);
    setFilters({
      search: searchDraft || undefined,
      category: categoryDraft,
      minPrice: minPriceDraft,
      maxPrice: maxPriceDraft,
      inStock: inStockDraft ? true : undefined,
    });
  };

  const resetFilters = () => {
    setSearchDraft('');
    setCategoryDraft(undefined);
    setMinPriceDraft(undefined);
    setMaxPriceDraft(undefined);
    setInStockDraft(false);
    setFilters({});
    setPage(1);
  };

  const openDetail = async (id: number) => {
    try {
      const data = version === 'v1' ? await productsApi.getV1(id) : await productsApi.getV2(id);
      setDetail(data);
      setDetailOpen(true);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const rows: (Product | ProductV2)[] = version === 'v1'
    ? (listQuery.data as { data?: Product[] } | undefined)?.data ?? []
    : (listQuery.data as { items?: ProductV2[] } | undefined)?.items ?? [];

  const meta = version === 'v1'
    ? (listQuery.data as { meta?: { total: number } } | undefined)?.meta
    : (listQuery.data as { pagination?: { total: number } } | undefined)?.pagination;

  const columns: ColumnsType<Product | ProductV2> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'SKU', dataIndex: 'sku', width: 120 },
    { title: 'Name', dataIndex: 'name', ellipsis: true },
    { title: 'Category', dataIndex: 'category', width: 130, render: (v: string) => <Tag>{v}</Tag> },
    {
      title: 'Price',
      dataIndex: 'price',
      width: 120,
      render: (v: number | string) => formatMoney(v),
    },
    { title: 'Stock', dataIndex: 'stock', width: 90 },
    { title: 'Rating', dataIndex: 'rating', width: 90, render: (v: number | string | null) => (v === null ? '-' : v) },
    {
      title: 'Active',
      dataIndex: 'isActive',
      width: 90,
      render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'yes' : 'no'}</Tag>,
    },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 200,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => void openDetail(record.id)}>View</Button>
          {canWrite && <Button size="small" onClick={() => openEdit(record)}>Edit</Button>}
          {canWrite && (
            <Popconfirm
              title="Deactivate product?"
              onConfirm={() => removeMutation.mutate(record.id)}
              okText="Deactivate"
              okButtonProps={{ danger: true }}
            >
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
        title="Products"
        subtitle="v1 / v2 endpoints with filtering, sorting, search and CRUD."
        extra={
          <Space>
            <Segmented
              value={version}
              onChange={(v) => { setVersion(v as 'v1' | 'v2'); setPage(1); }}
              options={[
                { label: 'API v1', value: 'v1' },
                { label: 'API v2', value: 'v2' },
              ]}
            />
            {canWrite && <Button type="primary" onClick={openCreate}>Create product</Button>}
          </Space>
        }
      />

      <Card className="page-card mb-16">
        <Space wrap>
          <Input.Search
            placeholder="Search name/description"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onSearch={applyFilters}
            allowClear
            style={{ width: 240 }}
          />
          <Select
            placeholder="Category"
            allowClear
            options={categories}
            value={categoryDraft}
            onChange={setCategoryDraft}
            style={{ width: 160 }}
          />
          <InputNumber placeholder="Min price" min={0} value={minPriceDraft} onChange={(v) => setMinPriceDraft(v ?? undefined)} style={{ width: 120 }} />
          <InputNumber placeholder="Max price" min={0} value={maxPriceDraft} onChange={(v) => setMaxPriceDraft(v ?? undefined)} style={{ width: 120 }} />
          <Space>
            <span className="text-muted">In stock</span>
            <Switch checked={inStockDraft} onChange={setInStockDraft} />
          </Space>
          <Select value={sortBy} onChange={setSortBy} options={sortOptions} style={{ width: 140 }} />
          <Segmented value={order} onChange={(v) => setOrder(v as 'asc' | 'desc')} options={[{ label: 'ASC', value: 'asc' }, { label: 'DESC', value: 'desc' }]} />
          <Button type="primary" onClick={applyFilters}>Apply</Button>
          <Button onClick={resetFilters}>Reset</Button>
        </Space>
      </Card>

      <Card className="page-card">
        <Table
          rowKey="id"
          columns={columns}
          dataSource={rows}
          loading={listQuery.isLoading}
          scroll={{ x: 1200 }}
          pagination={{
            current: page,
            pageSize: limit,
            total: meta?.total ?? 0,
            showSizeChanger: true,
            onChange: (p, size) => { setPage(p); setLimit(size); },
          }}
        />
      </Card>

      <Modal
        title={editing ? `Edit product #${editing.id}` : 'Create product'}
        open={editorOpen}
        onCancel={() => { setEditorOpen(false); setEditing(null); }}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
        width={640}
      >
        <Form form={form} layout="vertical" onFinish={(values) => saveMutation.mutate(values)}>
          <Form.Item name="sku" label="SKU" rules={[{ required: true, min: 3 }, { pattern: /^[A-Za-z0-9-]+$/, message: 'letters, digits, dashes' }]}>
            <Input placeholder="ELEC-001" />
          </Form.Item>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description" rules={[{ min: 5 }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space size="middle" style={{ display: 'flex' }}>
            <Form.Item name="price" label="Price" rules={[{ required: true }]} style={{ flex: 1 }}>
              <InputNumber min={0.01} step={0.01} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="stock" label="Stock" rules={[{ required: true }]} style={{ flex: 1 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="rating" label="Rating" style={{ flex: 1 }}>
              <InputNumber min={0} max={5} step={0.1} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Form.Item name="category" label="Category" rules={[{ required: true }]}>
            <Select options={categories} />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer title={detail ? `Product #${detail.id}` : 'Product'} open={detailOpen} onClose={() => setDetailOpen(false)} width={520}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}

