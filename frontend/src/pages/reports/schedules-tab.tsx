import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Popconfirm, Select, Space, Switch } from 'antd'
import type { TableProps } from 'antd'
import { reportsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { REPORT_FORMAT_OPTIONS, REPORT_MANAGER_TYPE_OPTIONS, REPORT_TYPE_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag, DataTable, FilterBar, FormModal } from '@/shared/ui'
import type { CreateReportSchedulePayload, ReportFormat, ReportSchedule, ReportType } from '@/shared/types/api'

type ScheduleForm = {
  type: ReportType
  format: ReportFormat
  cron: string
  recipients?: string[]
  enabled: boolean
}

export function SchedulesTab() {
  const { isAdmin } = usePermissions()
  const typeOptions = isAdmin ? REPORT_TYPE_OPTIONS : REPORT_MANAGER_TYPE_OPTIONS
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<ScheduleForm, ReportSchedule>()

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['reports', 'schedules', params],
    queryFn: () => reportsApi.listSchedules(params),
  })

  const saveMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CreateReportSchedulePayload }) =>
      id ? reportsApi.updateSchedule(id, payload) : reportsApi.createSchedule(payload),
    successMessage: (_data, variables) => (variables.id ? 'Schedule updated' : 'Schedule created'),
    invalidateKeys: [['reports', 'schedules']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: reportsApi.removeSchedule,
    successMessage: 'Schedule deleted',
    invalidateKeys: [['reports', 'schedules']],
  })

  const columns: TableProps<ReportSchedule>['columns'] = [
    {
      title: 'Report',
      dataIndex: 'type',
      width: 130,
      render: (value: string) => value,
    },
    {
      title: 'Format',
      dataIndex: 'format',
      width: 90,
      render: (value: string) => value.toUpperCase(),
    },
    { title: 'Cron (UTC)', dataIndex: 'cron', width: 160 },
    {
      title: 'Recipients',
      dataIndex: 'recipients',
      render: (value: string[]) => (value.length > 0 ? value.join(', ') : '-'),
    },
    {
      title: 'Enabled',
      dataIndex: 'enabled',
      width: 90,
      render: (value: boolean) => <BooleanTag value={value} />,
    },
    {
      title: 'Next run',
      dataIndex: 'nextRunAt',
      width: 180,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Last run',
      dataIndex: 'lastRunAt',
      width: 180,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      render: (_: unknown, record) => (
        <Space size="small">
          <Button
            size="small"
            onClick={() =>
              editor.openEdit(record, {
                type: record.type,
                format: record.format,
                cron: record.cron,
                recipients: record.recipients,
                enabled: record.enabled,
              })
            }
          >
            Edit
          </Button>
          <Popconfirm
            title="Delete schedule?"
            onConfirm={() => deleteMutation.mutate(record.id)}
            okText="Delete"
            cancelText="Cancel"
          >
            <Button size="small" danger>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      <FilterBar>
        <Button
          type="primary"
          onClick={() => editor.openCreate({ type: 'orders', format: 'xlsx', cron: '0 9 * * 1', enabled: true })}
        >
          Create schedule
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1300}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <FormModal<ScheduleForm>
        open={editor.open}
        title={editor.editing ? 'Edit report schedule' : 'Create report schedule'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={620}
        onFinish={(values) => {
          const payload: CreateReportSchedulePayload = {
            type: values.type,
            format: values.format,
            cron: values.cron.trim(),
            recipients: values.recipients?.map((email) => email.trim()).filter(Boolean),
            enabled: values.enabled,
          }
          saveMutation.mutate({ id: editor.editing?.id, payload })
        }}
      >
        <Form.Item name="type" label="Report type" rules={[{ required: true }]}>
          <Select options={typeOptions} />
        </Form.Item>
        <Form.Item name="format" label="Format" rules={[{ required: true }]}>
          <Select options={REPORT_FORMAT_OPTIONS} />
        </Form.Item>
        <Form.Item
          name="cron"
          label="Cron expression (UTC)"
          rules={[{ required: true, max: 120 }]}
          extra="Standard 5/6-field cron, e.g. 0 9 * * 1 — every Monday at 09:00 UTC."
        >
          <Input placeholder="0 9 * * 1" />
        </Form.Item>
        <Form.Item name="recipients" label="Email recipients">
          <Select mode="tags" tokenSeparators={[',', ' ']} placeholder="admin@example.com" open={false} />
        </Form.Item>
        <Form.Item name="enabled" label="Enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
