import { useState } from 'react';
import { Alert, Button, Card, DatePicker, Drawer, Input, InputNumber, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import type { Dayjs } from 'dayjs';
import { PageHeader } from '@/shared/ui/PageHeader';
import { auditApi } from '@/shared/api/endpoints';
import { formatDate } from '@/shared/lib/utils';
import { useSessionStore } from '@/entities/session/model';
import type { AuditLog } from '@/shared/types/api';

const actions = [
  'auth.registered',
  'auth.login',
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.profile_updated',
  'product.created',
  'product.updated',
  'product.deactivated',
  'order.created',
  'order.status_changed',
  'order.cancelled',
  'seed.run',
];
const entityTypes = ['user', 'product', 'order', 'system'];

export function AuditPage() {
  const role = useSessionStore((s) => s.user?.role);
  const isAdmin = role === 'admin';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [actionFilter, setActionFilter] = useState<string>();
  const [entityFilter, setEntityFilter] = useState<string>();
  const [actorDraft, setActorDraft] = useState<number>();
  const [searchDraft, setSearchDraft] = useState('');
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [detail, setDetail] = useState<AuditLog | null>(null);

  const params = {
    page,
    limit,
    action: actionFilter,
    entityType: entityFilter,
    actorId: actorDraft,
    search: searchDraft || undefined,
    dateFrom: range?.[0] ? range[0].startOf('day').toISOString() : undefined,
    dateTo: range?.[1] ? range[1].endOf('day').toISOString() : undefined,
    sortBy,
    order,
  };

  const listQuery = useQuery({
    queryKey: ['audit', params],
    queryFn: () => auditApi.list(params),
    enabled: isAdmin,
  });

  const columns: ColumnsType<AuditLog> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Action', dataIndex: 'action', width: 200, render: (v: string) => <Tag color="blue">{v}</Tag> },
    { title: 'Entity', key: 'entity', width: 170, render: (_, r) => (r.entityType ? `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` : '-') },
    { title: 'Actor', dataIndex: 'actorId', width: 90, render: (v: number | null) => v ?? '-' },
    { title: 'Request ID', dataIndex: 'requestId', ellipsis: true, render: (v: string | null) => v ?? '-' },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 90,
      render: (_, record) => <Button size="small" onClick={() => setDetail(record)}>View</Button>,
    },
  ];

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Audit Logs" subtitle="Admin-only endpoint." />
        <Alert type="warning" showIcon message="Admin role required" description="GET /api/v1/audit-logs is restricted to admins." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Audit Logs" subtitle="Persisted events with action/entity/actor/date filters." />

      <Card className="page-card mb-16">
        <Space wrap>
          <Select
            placeholder="Action"
            allowClear
            showSearch
            options={actions.map((a) => ({ value: a, label: a }))}
            value={actionFilter}
            onChange={(v) => { setActionFilter(v); setPage(1); }}
            style={{ width: 200 }}
          />
          <Select
            placeholder="Entity type"
            allowClear
            options={entityTypes.map((e) => ({ value: e, label: e }))}
            value={entityFilter}
            onChange={(v) => { setEntityFilter(v); setPage(1); }}
            style={{ width: 160 }}
          />
          <InputNumber
            placeholder="Actor ID"
            min={1}
            value={actorDraft}
            onChange={(v) => { setActorDraft(v ?? undefined); setPage(1); }}
            style={{ width: 120 }}
          />
          <Input.Search
            placeholder="Search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onSearch={() => setPage(1)}
            allowClear
            style={{ width: 200 }}
          />
          <DatePicker.RangePicker value={range} onChange={(v) => { setRange(v as [Dayjs | null, Dayjs | null] | null); setPage(1); }} />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 150 }}
            options={[
              { value: 'createdAt', label: 'Created' },
              { value: 'action', label: 'Action' },
              { value: 'entityType', label: 'Entity type' },
            ]}
          />
          <Select
            value={order}
            onChange={setOrder}
            style={{ width: 100 }}
            options={[{ value: 'asc', label: 'ASC' }, { value: 'desc', label: 'DESC' }]}
          />
          <Button onClick={() => { setActionFilter(undefined); setEntityFilter(undefined); setActorDraft(undefined); setSearchDraft(''); setRange(null); setPage(1); }}>Reset</Button>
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

      <Drawer title={detail ? `Audit log #${detail.id}` : 'Audit log'} open={!!detail} onClose={() => setDetail(null)} width={520}>
        <pre className="pre-json">{JSON.stringify(detail, null, 2)}</pre>
      </Drawer>
    </>
  );
}

