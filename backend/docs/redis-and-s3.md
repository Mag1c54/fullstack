# Redis + S3 в CRM

## Идея

- **PostgreSQL** — основной источник данных (пользователи, сотрудники, отделы, задачи, заказы).
- **Redis** — кэш, TTL-данные, счётчики, refresh-токены, очереди и Pub/Sub.
- **S3-compatible Object Storage** — только файлы. В БД хранится не сам файл, а ключ:

```text
Employee.imageKey = "employees/123/avatar.jpg"

S3 bucket
└── employees/
    └── 123/
        └── avatar.jpg
```

`bytea` в PostgreSQL для изображений не используется.

---

## S3

### env

```env
S3_ENDPOINT=https://s3.example.com
S3_REGION=us-east-1
S3_BUCKET=my-crm-files
S3_ACCESS_KEY=...
S3_SECRET_KEY=...
S3_PUBLIC_BASE_URL=https://cdn.example.com/my-crm-files
S3_FORCE_PATH_STYLE=true
```

`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY` и `S3_SECRET_KEY` обязательны для загрузки/удаления.
`S3_PUBLIC_BASE_URL` необязателен. Если он не задан, `getUrl(key)` строит URL из `S3_ENDPOINT`,
`S3_BUCKET` и ключа в path-style формате.

### Что нужно создать у провайдера хранилища

1. Бакет.
2. Access key / secret key с правами `PutObject`, `DeleteObject`, `GetObject` на этот бакет.
3. При публичном доступе — bucket policy или CDN. По умолчанию объекты загружаются без публичного ACL.
4. При загрузке из браузера напрямую — CORS на бакет. Сейчас файл идёт через backend, поэтому CORS не нужен.

### Модули

- `StorageModule` / `StorageService`:
  - `upload(file, folder)` — кладёт объект в бакет и возвращает `key`/`url`;
  - `delete(key)` — удаляет объект;
  - `getUrl(key)` — публичный URL;
  - `isConfigured()` — проверка, что env заполнены.

### Endpoints

```text
POST   /api/v1/employees/:id/image   (multipart/form-data, поле image)
DELETE /api/v1/employees/:id/image
```

Flow загрузки:

```text
request + image
    -> EmployeesController
    -> StorageService.upload()
    -> S3 bucket
    -> imageKey -> Employee (PostgreSQL)
```

Flow удаления:

```text
DELETE /employees/:id/image
    -> получить imageKey
    -> StorageService.delete()
    -> imageKey = null
```

---

## Redis

### env

```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
JWT_REFRESH_EXPIRES_IN_SECONDS=604800
```

`docker-compose.yml` поднимает сервис `redis` с volume `redis_data`.

### Кэш

| Данные | Ключ | TTL |
| --- | --- | --- |
| Сотрудник | `employee:{id}` | 60s |
| Список сотрудников | `employees:{query}` | 60s |
| Отдел | `department:{id}` | 60s |
| Список отделов | `departments:{query}` | 60s |

Ключ списка строится из всех query-параметров, которые влияют на результат:
`page`, `limit`, `sortBy`, `order`, `search`, `department`, `departmentId`, `status`, `isActive`.

Инвалидация:
- `POST/PATCH/DELETE /employees` -> `DEL employee:{id}` + очистка всех `employees:*`;
- `POST/PATCH/DELETE /departments` -> `DEL department:{id}` + очистка всех `departments:*`.

Очистка по префиксу делается через `SCAN`, а не `KEYS`, чтобы не блокировать Redis.

### Rate limit логина

```text
rate-limit:login:{ip} -> INCR + EXPIRE 60
```

5 попыток в минуту. При превышении — `429 Too Many Requests`.

### Refresh token

```text
refresh-token:user:{userId} -> { tokenHash, issuedAt }, TTL = JWT_REFRESH_EXPIRES_IN_SECONDS
```

- `POST /auth/login` создаёт access + refresh token;
- `POST /auth/refresh` проверяет JWT и хэш в Redis, выпускает новую пару;
- `POST /auth/logout` удаляет ключ из Redis.

В логи не попадают пароли, JWT, refresh-токены и коды восстановления.

### Восстановление пароля

```text
password-reset:{userId} -> { code }, TTL = 600s
```

- `POST /auth/forgot-password` генерирует код (в dev-режиме возвращается в ответе как `devCode`);
- `POST /auth/reset-password` проверяет код, меняет пароль и удаляет ключ.

### Очереди и события

`BullMQ` использует тот же Redis. Очередь `notifications` обрабатывает задачи:

- `employee.created`
- `employee.updated`
- `task.created`

Worker пока пишет в лог (`Notification: ...`), но легко заменить на реальную отправку email/push.

Дополнительно `TasksService` публикует событие `task.created` в канал Redis Pub/Sub
`tasks.events`. `NotificationsService` получает его и пишет в лог:

```text
New task created for employee #15
```

### Проверка Redis

```text
GET /api/v1/health/redis
```

Ответ:

```json
{ "redis": "ok" }
```

Endpoint доступен только вне `production`.
