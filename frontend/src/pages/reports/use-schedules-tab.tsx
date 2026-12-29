import { Button, Popconfirm, Space } from 'antd'
import type { TableProps } from 'antd'
import { usePermissions } from '@/entities/session/model'
import { reportsApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { REPORT_MANAGER_TYPE_OPTIONS, REPORT_TYPE_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag } from '@/shared/ui'
import type {
  CreateReportSchedulePayload,
  ReportFormat,
  ReportSchedule,
  ReportScheduleListResponse,
  ReportType,
} from '@/shared/types/api'

type ScheduleForm = {
  type: ReportType
  format: ReportFormat
  cron: string
  recipients?: string[]
  enabled: boolean
}

export function useSchedulesTab() {
  const { isAdmin } = usePermissions()
  const typeOptions = isAdmin ? REPORT_TYPE_OPTIONS : REPORT_MANAGER_TYPE_OPTIONS
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<ScheduleForm, ReportSchedule>()

  const list = useTableQuery<ReportScheduleListResponse, ReportSchedule>({
    table,
    includeSort: false,
    queryKey: (params) => ['reports', 'schedules', params],
    queryFn: (params) => reportsApi.listSchedules(params),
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

  const openCreate = () => editor.openCreate({ type: 'orders', format: 'xlsx', cron: '0 9 * * 1', enabled: true })

  const submit = (values: ScheduleForm) => {
    const payload: CreateReportSchedulePayload = {
      type: values.type,
      format: values.format,
      cron: values.cron.trim(),
      recipients: values.recipients?.map((email) => email.trim()).filter(Boolean),
      enabled: values.enabled,
    }
    saveMutation.mutate({ id: editor.editing?.id, payload })
  }

  return { table, editor, list, saveMutation, typeOptions, columns, openCreate, submit }
}
