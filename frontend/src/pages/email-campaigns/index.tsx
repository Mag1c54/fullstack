import { Tabs } from 'antd'
import { usePermissions } from '@/entities/session/model'
import { AccessDenied, PageHeader } from '@/shared/ui'
import { CampaignsTab } from './campaigns-tab'
import { SuppressionsTab } from './suppressions-tab'
import { TemplatesTab } from './templates-tab'

export function EmailCampaignsPage() {
  const { canWrite } = usePermissions()

  return (
    <>
      <PageHeader
        title="Email campaigns"
        subtitle="MJML/Handlebars templates, BullMQ campaigns and suppression list (/api/v1/email)."
      />
      {!canWrite ? (
        <AccessDenied
          message="Admin or manager role required"
          description="Email endpoints require the admin or manager role."
        />
      ) : (
        <Tabs
          defaultActiveKey="campaigns"
          items={[
            { key: 'campaigns', label: 'Campaigns', children: <CampaignsTab /> },
            { key: 'templates', label: 'Templates', children: <TemplatesTab /> },
            { key: 'suppressions', label: 'Suppressions', children: <SuppressionsTab /> },
          ]}
        />
      )}
    </>
  )
}
