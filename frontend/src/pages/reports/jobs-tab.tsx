import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import type { Dayjs } from 'dayjs'
import { reportsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { useApiMutation, useTableState } from '@/shared/hooks'
import {
  REPORT_FORMAT_OPTIONS,
  REPORT_JOB_STATUS_OPTIONS,
  REPORT_MANAGER_TYPE_OPTIONS,
  REPORT_TYPE_OPTIONS,
  STATUS_COLORS,
} from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, FilterBar, StatusTag } from '@/shared/ui'
import type {
  CreateReportJobPayload,
  ReportFormat,
  ReportJob,
  ReportJobStatus,
  ReportParams,
  ReportType,
} from '@/shared/types/api'

type JobForm = {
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

export function JobsTab() {
  const { isAdmin } = usePermissions()
  const typeOptions = isAdmin ? REPORT_TYPE_OPTIONS : REPORT_MANAGER_TYPE_OPTIONS
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<ReportJobStatus>()
  const [typeFilter, setTypeFilter] = useState<ReportType>()
  const [createOpen, setCreateOpen] = useState(false)
  const [form] = Form.useForm<JobForm>()
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const params = {
    page: table.page,
    limit: table.limit,
    status: statusFilter,
    type: typeFilter,
  }

  const listQuery = useQuery({
    queryKey: ['reports', 'jobs', params],
    queryFn: () => reportsApi.listJobs(params),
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

  return (
    <>
      <FilterBar>
        <Select
          placeholder="Status"
          allowClear
          options={REPORT_JOB_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(value) => {
            setStatusFilter(value)
            table.resetPage()
          }}
          style={{ width: 170 }}
        />
        <Select
          placeholder="Report type"
          allowClear
          options={typeOptions}
          value={typeFilter}
          onChange={(value) => {
            setTypeFilter(value)
            table.resetPage()
          }}
          style={{ width: 170 }}
        />
        <Button
          onClick={() => {
            setStatusFilter(undefined)
            setTypeFilter(undefined)
            table.resetPage()
          }}
        >
          Reset
        </Button>
        <Button
          type="primary"
          onClick={() => {
            form.resetFields()
            form.setFieldsValue({ type: 'orders', format: 'xlsx' })
            setCreateOpen(true)
          }}
        >
          New report
        </Button>
      </FilterBar>

      {downloadError && (
        <Typography.Paragraph type="danger" style={{ marginTop: 0 }}>
          {downloadError}
        </Typography.Paragraph>
      )}

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1200}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <Modal
        title="Generate report"
        open={createOpen}
        onCancel={() => {
          if (createMutation.isPending) return
          setCreateOpen(false)
          form.resetFields()
        }}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        closable={!createMutation.isPending}
        mask={{ closable: !createMutation.isPending }}
        keyboard={!createMutation.isPending}
        cancelButtonProps={{ disabled: createMutation.isPending }}
        destroyOnHidden
        width={640}
      >
        <Form<JobForm>
          form={form}
          layout="vertical"
          onFinish={(values) =>
            createMutation.mutate({
              type: values.type,
              format: values.format,
              params: buildParams(values),
            })
          }
        >
          <Form.Item name="type" label="Report type" rules={[{ required: true }]}>
            <Select options={typeOptions} />
          </Form.Item>
          <Form.Item name="format" label="Format" rules={[{ required: true }]}>
            <Select options={REPORT_FORMAT_OPTIONS} />
          </Form.Item>
          <Form.Item name="dateRange" label="Date range (optional)">
            <DatePicker.RangePicker showTime style={{ width: '100%' }} />
          </Form.Item>
          <Space style={{ width: '100%' }} size="middle" wrap>
            <Form.Item name="status" label="Status filter">
              <Input placeholder="paid" allowClear />
            </Form.Item>
            <Form.Item name="category" label="Category">
              <Input placeholder="electronics" allowClear />
            </Form.Item>
            <Form.Item name="action" label="Audit action">
              <Input placeholder="order.created" allowClear />
            </Form.Item>
            <Form.Item name="role" label="User role">
              <Input placeholder="admin" allowClear />
            </Form.Item>
            <Form.Item name="userId" label="User ID">
              <InputNumber min={1} style={{ width: 110 }} />
            </Form.Item>
            <Form.Item name="departmentId" label="Department ID">
              <InputNumber min={1} style={{ width: 130 }} />
            </Form.Item>
            <Form.Item name="assignedEmployeeId" label="Assignee ID">
              <InputNumber min={1} style={{ width: 120 }} />
            </Form.Item>
          </Space>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Only filters relevant to the selected report type are applied by the service.
          </Typography.Paragraph>
        </Form>
      </Modal>
    </>
  )
}
