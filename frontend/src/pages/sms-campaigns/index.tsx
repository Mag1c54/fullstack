import { Tabs } from 'antd'
import { usePermissions } from '@/entities/session/model'
import { AccessDenied, PageHeader } from '@/shared/ui'
import { CampaignsTab } from './campaigns-tab'
import { MessagesTab } from './messages-tab'
import { OptOutsTab } from './opt-outs-tab'
import { TemplatesTab } from './templates-tab'

export function SmsCampaignsPage() {
  const { canWrite } = usePermissions()

  return (
    <>
      <PageHeader
        title="SMS campaigns"
        subtitle="SMS.ru/mock provider, templates, BullMQ campaigns, opt-outs and delivery statuses (/api/v1/sms)."
      />
      {!canWrite ? (
        <AccessDenied
          message="Admin or manager role required"
          description="SMS endpoints require the admin or manager role."
        />
      ) : (
        <Tabs
          defaultActiveKey="campaigns"
          items={[
            { key: 'campaigns', label: 'Campaigns', children: <CampaignsTab /> },
            { key: 'templates', label: 'Templates', children: <TemplatesTab /> },
            { key: 'messages', label: 'Messages', children: <MessagesTab /> },
            { key: 'opt-outs', label: 'Opt-outs', children: <OptOutsTab /> },
          ]}
        />
      )}
    </>
  )
}
