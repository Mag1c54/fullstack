# Payments

Use when changing payment creation, webhooks, refunds or order paid transition.

- Module lives in `auth-service/src/payments` in `auth_db`; orders are updated in
  the same DB transaction.
- Provider adapter `PaymentProvider`; `yookassa` via REST/fetch with Basic auth
  when configured, `mock` provider in dev/test returns local confirmation URL.
- Amounts are integer minor units (kopecks); currency RUB.
- Statuses: `pending|waiting_for_capture|succeeded|canceled|failed|refunded|
partially_refunded`; transitions validated in service.
- `Idempotency-Key` header required/recommended: unique `idempotencyKey`
  returns the existing payment. One active payment per order.
- Webhook: raw body, provider signature/IP check, idempotent `payment_events`
  unique `(provider, providerEventId)`, re-fetch payment state when provider API
  is configured, validate amount/currency/order, update payment + order `paid`
  atomically; return 200 quickly; invalid signature -> 401.
- Refunds create `refunds` rows and update payment/order state; audit all
  mutations. No card data stored.
- Tests: state machine, idempotency, webhook replay/invalid signature, amount
  mismatch, refund, order paid transition.
