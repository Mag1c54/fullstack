import { Button, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Typography } from 'antd'
import { REPORT_FORMAT_OPTIONS, REPORT_JOB_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, VersionedDataTable } from '@/shared/ui'
import { useJobsTab } from './use-jobs-tab'
import type { JobForm } from './use-jobs-tab'

export function JobsTab() {
  const {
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
    downloadError,
    createMutation,
    resetFilters,
    openCreate,
    closeCreate,
    submitCreate,
  } = useJobsTab()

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
        <Button onClick={resetFilters}>Reset</Button>
        <Button type="primary" onClick={openCreate}>
          New report
        </Button>
      </FilterBar>

      {downloadError && (
        <Typography.Paragraph type="danger" style={{ marginTop: 0 }}>
          {downloadError}
        </Typography.Paragraph>
      )}

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1200} />

      <Modal
        title="Generate report"
        open={createOpen}
        onCancel={closeCreate}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        closable={!createMutation.isPending}
        mask={{ closable: !createMutation.isPending }}
        keyboard={!createMutation.isPending}
        cancelButtonProps={{ disabled: createMutation.isPending }}
        destroyOnHidden
        width={640}
      >
        <Form<JobForm> form={form} layout="vertical" onFinish={submitCreate}>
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
