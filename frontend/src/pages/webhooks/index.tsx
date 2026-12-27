import { Tabs } from 'antd'
import { useSessionStore } from '@/entities/session/model'
import { AccessDenied, PageHeader } from '@/shared/ui'
import { DeliveriesTab } from './deliveries-tab'
import { EndpointsTab } from './endpoints-tab'
import { EventsTab } from './events-tab'

export function WebhooksPage() {
  const role = useSessionStore((s) => s.user?.role)

  return (
    <>
      <PageHeader
        title="Webhooks"
        subtitle="Outgoing HMAC-signed webhooks with retries, secret rotation and delivery journal (/api/v1/webhooks)."
      />
      {role !== 'admin' ? (
        <AccessDenied
          message="Admin role required"
          description="Webhook management endpoints are available to administrators only."
        />
      ) : (
        <Tabs
          defaultActiveKey="endpoints"
          items={[
            { key: 'endpoints', label: 'Endpoints', children: <EndpointsTab /> },
            { key: 'deliveries', label: 'Deliveries', children: <DeliveriesTab /> },
            { key: 'events', label: 'Events', children: <EventsTab /> },
          ]}
        />
      )}
    </>
  )
}
