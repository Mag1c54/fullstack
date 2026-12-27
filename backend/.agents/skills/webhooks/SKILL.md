# Webhooks

Use when changing outgoing webhook endpoints/deliveries or incoming webhooks in
`notification-service`.

- Outgoing endpoint CRUD + deliveries in `notification_db`; secret returned once
  on create/rotate, stored encrypted with `WEBHOOK_ENC_KEY` (fallback derived
  from internal key in dev). Rotation keeps previous secret valid for overlap.
- Signature: `X-Webhook-Id`, `X-Webhook-Event`, `X-Webhook-Timestamp`,
  `X-Webhook-Signature: sha256=<hex>` = HMAC-SHA256(secret,
  `${timestamp}.${rawBody}`); constant-time verify, timestamp window ±5 min.
- Delivery via BullMQ `webhooks` with exponential retries, delivery log
  (`pending|success|failed`), manual retry creates a new attempt; disabled
  endpoints are skipped.
- SSRF guard: HTTPS required in production; reject userinfo, loopback/private/
  link-local/CGNAT/metadata IPv4/IPv6 hosts; no redirects; timeout and response
  size cap.
- Incoming generic webhook `POST /api/v1/webhooks/incoming/:provider` plus
  provider-specific endpoints verify raw-body HMAC, deduplicate event id,
  return 2xx quickly.
- Tests: signature verify/rotation, SSRF validator, backoff, delivery retry,
  incoming invalid signature and replay.
