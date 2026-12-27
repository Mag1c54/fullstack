# Reports export (PDF / XLSX / CSV)

Use when changing report generation in `report-service` (`report_db`, `:3006`).

- Service owns jobs in `report_jobs`; API `/api/v1/reports/jobs` creates a queued
  job, lists own jobs (admin sees all), returns status, downloads file, deletes.
- BullMQ queue `reports`; worker loads data from source services over internal
  HTTP with `x-internal-token` (auth orders/products/users, employee/task), never
  by touching another service DB.
- Generators: `pdfmake` for PDF (Cyrillic-capable font when present), `exceljs`
  for XLSX (frozen header, autofilter, styled header), CSV with formula-injection
  protection (prefix `'` for `= + - @`).
- Files stored in S3 when configured with presigned download URL; otherwise
  safely stored locally under a temp/report data directory for dev/tests.
  Ownership/RBAC checked on every job endpoint.
- Env: `REPORT_SERVICE_PORT`, `REPORT_DB_DATABASE`, `S3_*`, `REPORT_STORAGE_DIR`.
- Tests: generator outputs (`%PDF-`, XLSX parsed via exceljs), formula escaping,
  job ownership, download flow, cleanup on delete.
