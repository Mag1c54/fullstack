import { Tabs } from 'antd'
import { usePermissions } from '@/entities/session/model'
import { AccessDenied, PageHeader } from '@/shared/ui'
import { JobsTab } from './jobs-tab'
import { SchedulesTab } from './schedules-tab'

export function ReportsPage() {
  const { canWrite } = usePermissions()

  return (
    <>
      <PageHeader title="Reports" subtitle="PDF / Excel / CSV report jobs and scheduled reports (/api/v1/reports)." />
      {!canWrite ? (
        <AccessDenied
          message="Admin or manager role required"
          description="Report generation is not available for this role."
        />
      ) : (
        <Tabs
          defaultActiveKey="jobs"
          items={[
            { key: 'jobs', label: 'Report jobs', children: <JobsTab /> },
            { key: 'schedules', label: 'Schedules', children: <SchedulesTab /> },
          ]}
        />
      )}
    </>
  )
}
