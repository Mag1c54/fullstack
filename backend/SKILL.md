# Backend SKILL — контракт для frontend-консоли

Документ для агентов, меняющих backend API, которое потребляет `frontend/`
(React-консоль проверки эндпоинтов). Основные правила NestJS — в `backend/AGENTS.md`.

## Базовое

- Базовый URL: `http://localhost:3000`, префикс `/api`, версия в пути: `/api/v1/...`, `/api/v2/...`.
- Version-neutral: `GET /` (метаданные сервиса) и `GET /health` (БД/Redis/S3).
- Auth: `Authorization: Bearer <accessToken>`.
  `POST /api/v1/auth/login|register|refresh` → `{ accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user }`.
  `POST /api/v1/auth/logout` (JWT) отзывает refresh-токен.
- Ошибки единые: `{ statusCode, error, message: string | string[], path, method, timestamp, requestId }`.
- CORS: `CORS_ORIGIN` (в dev `*` или `http://localhost:5173`). Vite проксирует `/api` и `/health` на `:3000`.

## Обёртки ответов (важно для фронта!)

| Контроллер | List | Item / mutation |
|---|---|---|
| `users`, `products v1`, `orders`, `audit-logs` | `{ data, meta }` | `{ data }` |
| `products v2` | `{ items, pagination }` | `{ item }` |
| `auth/me` | — | `{ data }` |
| `departments`, `employees`, `tasks` | `{ items, meta }` | **сырой объект/массив без обёртки** |
| `employees/:id/image` POST/DELETE | — | `{ employee, image }` / `{ employee, image: null }` |
| `tasks` DELETE, `employees` DELETE | — | `{ deleted: true, id }` |
| `auth/forgot-password` | — | `{ message, code? }` (код в dev) |

Если меняешь форму ответа или путь — **обязательно обнови**:
- `frontend/src/shared/types/api.ts` (DTO/response-типы),
- `frontend/src/shared/api/endpoints.ts` (вызовы),
- соответствующую страницу `frontend/src/pages/<domain>/index.tsx`,
- `frontend/SKILL.md` (раздел «Форматы ответов backend»).

## Роли и ограничения

- `admin`: users CRUD, audit-logs, удаление departments/employees/tasks.
- `admin`, `manager`: products CRUD (v1/v2), orders status, departments/employees/tasks create/update,
  загрузка изображения сотрудника.
- `user`: свои заказы, профиль; products list/get — публично.
- Нельзя деактивировать себя и оставить систему без активного админа.
- Статусы заказов: `pending → paid → shipped → delivered`; `pending|paid → cancelled`.

## Особенности домена, которые уже учтены на фронте

- Категории продуктов: `electronics | books | home | sports | other`.
- `Product v2` добавляет `inStock`, `priceFormatted`, `categoryLabel`.
- Заказ (`Order`) содержит `items[]` с `productName`, `productSku`, `unitPrice`, `quantity`.
- Upload изображения сотрудника: multipart, поле **`image`** (jpeg/png/webp/gif ≤ 5MB).
- `departments`, `employees`, `tasks` кэшируются в Redis; мутации инвалидируют кэш.
- `GET /api/v1/health/redis` доступен только вне production.

## Проверка

- Swagger: `http://localhost:3000/api/docs`, OpenAPI JSON: `/api/docs-json`.
- При изменении API запускай `npm test` / `npm run test:e2e` в `backend/`.
