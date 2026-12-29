import { useState } from 'react'
import { Button, Form, Popconfirm, Progress, Space, Typography } from 'antd'
import type { TableProps } from 'antd'
import type { Dayjs } from 'dayjs'
import { usePermissions } from '@/entities/session/model'
import { reportsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import { REPORT_MANAGER_TYPE_OPTIONS, REPORT_TYPE_OPTIONS, STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type {
  CreateReportJobPayload,
  ReportFormat,
  ReportJob,
  ReportJobListResponse,
  ReportJobStatus,
  ReportParams,
  ReportType,
} from '@/shared/types/api'

export type JobForm = {
  type: ReportType
  format: ReportFormat
  dateRange?: [Dayjs | null, Dayjs | null] | null
  status?: string
  category?: string
  action?: string
  role?: string
  userId?: number
  departmentId?: number
  assignedEmployeeId?: number
}

function buildParams(values: JobForm): ReportParams | undefined {
  const params: ReportParams = {}
  if (values.dateRange?.[0]) params.dateFrom = values.dateRange[0].startOf('day').toISOString()
  if (values.dateRange?.[1]) params.dateTo = values.dateRange[1].endOf('day').toISOString()
  if (values.status?.trim()) params.status = values.status.trim()
  if (values.category?.trim()) params.category = values.category.trim()
  if (values.action?.trim()) params.action = values.action.trim()
  if (values.role?.trim()) params.role = values.role.trim()
  if (values.userId) params.userId = values.userId
  if (values.departmentId) params.departmentId = values.departmentId
  if (values.assignedEmployeeId) params.assignedEmployeeId = values.assignedEmployeeId
  return Object.keys(params).length > 0 ? params : undefined
}

export function useJobsTab() {
  const { isAdmin } = usePermissions()
  const typeOptions = isAdmin ? REPORT_TYPE_OPTIONS : REPORT_MANAGER_TYPE_OPTIONS
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<ReportJobStatus>()
  const [typeFilter, setTypeFilter] = useState<ReportType>()
  const [createOpen, setCreateOpen] = useState(false)
  const [form] = Form.useForm<JobForm>()
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const list = useTableQuery<ReportJobListResponse, ReportJob>({
    table,
    includeSort: false,
    filters: {
      status: statusFilter,
      type: typeFilter,
    },
    queryKey: (params) => ['reports', 'jobs', params],
    queryFn: (params) => reportsApi.listJobs(params),
    refetchInterval: (query) => {
      const jobs = query.state.data?.data ?? []
      return jobs.some((job) => job.status === 'queued' || job.status === 'processing') ? 3000 : false
    },
  })

  const createMutation = useApiMutation({
    mutationFn: (payload: CreateReportJobPayload) => reportsApi.createJob(payload),
    successMessage: 'Report job queued',
    invalidateKeys: [['reports', 'jobs']],
    onSuccess: () => {
      setCreateOpen(false)
      form.resetFields()
    },
  })

  const deleteMutation = useApiMutation({
    mutationFn: reportsApi.removeJob,
    successMessage: 'Report job deleted',
    invalidateKeys: [['reports', 'jobs']],
  })

  const download = async (job: ReportJob) => {
    setDownloadingId(job.id)
    setDownloadError(null)
    try {
      const { blob, fileName } = await reportsApi.downloadJob(job.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName ?? job.fileName ?? `report-${job.id}.${job.format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setDownloadError(getErrorMessage(e))
    } finally {
      setDownloadingId(null)
    }
  }

  const columns: TableProps<ReportJob>['columns'] = [
    {
      title: 'Report',
      dataIndex: 'type',
      width: 130,
      render: (value: string) => <StatusTag value={value} />,
    },
    {
      title: 'Format',
      dataIndex: 'format',
      width: 90,
      render: (value: string) => value.toUpperCase(),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 140,
      render: (value: string, record) => (
        <Space direction="vertical" size={2}>
          <StatusTag value={value} colors={STATUS_COLORS.report} />
          {record.status === 'processing' && <Progress percent={record.progress} size="small" />}
        </Space>
      ),
    },
    {
      title: 'File',
      dataIndex: 'fileName',
      width: 220,
      render: (value: string | null, record) =>
        value ? (
          <Typography.Text>
            {value}
            {record.sizeBytes ? ` (${Math.max(1, Math.round(record.sizeBytes / 1024))} KB)` : ''}
          </Typography.Text>
        ) : (
          '-'
        ),
    },
    {
      title: 'Error',
      dataIndex: 'error',
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 200,
      render: (_: unknown, record) => (
        <Space size="small">
          {record.status === 'completed' && (
            <Button
              size="small"
              type="primary"
              loading={downloadingId === record.id}
              onClick={() => void download(record)}
            >
              Download
            </Button>
          )}
          <Popconfirm
            title="Delete report job and its file?"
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

  const resetFilters = () => {
    setStatusFilter(undefined)
    setTypeFilter(undefined)
    table.resetPage()
  }

  const openCreate = () => {
    form.resetFields()
    form.setFieldsValue({ type: 'orders', format: 'xlsx' })
    setCreateOpen(true)
  }

  const closeCreate = () => {
    if (createMutation.isPending) return
    setCreateOpen(false)
    form.resetFields()
  }

  const submitCreate = (values: JobForm) => {
    createMutation.mutate({
      type: values.type,
      format: values.format,
      params: buildParams(values),
    })
  }

  return {
    table,
    list,
    form,
    typeOptions,
    columns,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    createOpen,
    downloadingId,
    downloadError,
    createMutation,
    resetFilters,
    openCreate,
    closeCreate,
    submitCreate,
  }
}
