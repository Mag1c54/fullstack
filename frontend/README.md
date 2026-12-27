# Fullstack Admin — API Test Console

Шаблонный frontend для проверки всех эндпоинтов backend (NestJS API).
React 19 + TypeScript + Vite + FSD + TanStack Query + Zustand + Ant Design 6.
Real-time: Socket.IO для чата и SSE (`fetch` + `ReadableStream`) для уведомлений.

## Запуск

```bash
npm install
npm run dev
```

Dev-сервер: http://localhost:5173. Запросы `/api/*`, `/health` и WebSocket `/socket.io`
проксируются на `http://localhost:3010` (API Gateway должен быть запущен).

Для другого адреса API создай `.env`:

```bash
VITE_API_URL=http://localhost:3010/api
```

> Если задаёшь абсолютный `VITE_API_URL`, убедись, что backend разрешает CORS
> (`CORS_ORIGIN=http://localhost:5173` или `*`). По умолчанию используется `/api` через прокси.

## Демо-аккаунты (из seed)

| Роль    | Email                 | Пароль        |
| ------- | --------------------- | ------------- |
| Admin   | `admin@example.com`   | `Admin123!`   |
| Manager | `manager@example.com` | `Manager123!` |
| User    | `user@example.com`    | `User123!`    |

## Что покрыто

- Auth: register, login, logout, refresh (авто в интерсепторе, single-flight),
  forgot/reset password, OTP-вход, MFA challenge/verify (в т.ч. после OTP/OAuth),
  OAuth 2.0 (Google/Yandex) вход, callback и привязка провайдера из профиля.
- Products v1 и v2: список, фильтры/поиск/сортировка, CRUD, получение по id.
- Orders: список/фильтры, создание, смена статуса, отмена, детали, Drawer платежей заказа.
- Payments: список/фильтры, создание, mock-confirm, возвраты (admin/manager).
- Users (admin), Departments, Employees (+ загрузка/удаление изображения), Tasks, Audit Logs.
- Notifications: список/фильтры/непрочитанные, preferences, SSE badge в шапке.
- Email-рассылки: шаблоны, кампании, доставки, suppression-лист (admin/manager).
- SMS-рассылки: шаблоны, кампании, сообщения, opt-outs (admin/manager).
- Reports: задания PDF/XLSX/CSV, статус/скачивание/удаление и cron-расписания
  (admin — все типы, manager — только orders/products/tasks, user — без доступа).
- Webhooks: endpoints, секреты/ротация, тест, журнал доставок/retry, каталог событий (admin).
- Доступ к маршрутам и меню ограничен ролью (`RoleRoute`): users/webhooks/audit — admin,
  employees/email-campaigns/sms-campaigns/reports — admin/manager.
- Chat: история сообщений через REST, live-отправка/доставка через Socket.IO, online-presence и typing-индикатор.
- Profile (`users/me`, `auth/me`, обновление, MFA, OAuth-привязки), System/Health (`/`, `/health`, `/health/redis`).

На каждой странице доступен просмотр сырого JSON-ответа (Drawer «View»).

## Структура и правила

Архитектура, правила по папкам, тесты и husky описаны в [`SKILL.md`](./SKILL.md) и [`AGENTS.md`](./AGENTS.md);
обзор всего репозитория — в [`../README.md`](../README.md) и [`../AGENTS.md`](../AGENTS.md).

```text
src/
  app/      # providers, router (+ guards), styles
  pages/    # страницы-маршруты (lazy), тонкая композиция UI + columns.tsx
  widgets/  # app-layout (+ NotificationBell)
  features/ # CRUD-модалки форм по доменам, notification-bell
  entities/ # session (Zustand + persist, usePermissions)
  shared/   # api (http, endpoints, chat-socket, notifications-stream, session-bridge, query-cache),
            # config, lib (utils, dictionaries, oauth), types, ui (DataTable, FilterBar, FormModal, ...),
            # hooks (useTableState, useDetailDrawer, ...)
  test/     # setup для Vitest + Testing Library
```

Правила импортов: `app → pages → widgets → features → entities → shared`. Все запросы —
через `shared/api/endpoints.ts` и `shared/api/http.ts`; серверное состояние — TanStack Query,
сессия — Zustand; UI — Ant Design 6, общие примитивы из `shared/ui` и хуки из
`shared/hooks`. Тесты — `*.spec.ts(x)` рядом с кодом.

## Скрипты

```bash
npm run dev        # dev-сервер
npm run build      # tsc -b && vite build
npm run preview    # превью production-сборки
npm run lint       # oxlint
npm test           # vitest run
npm run test:watch # vitest в watch-режиме
npm run test:cov   # покрытие
```

В корне репозитория установлены git-хуки (husky + lint-staged): `pre-commit` форматирует и
линтует затронутые файлы, `pre-push` запускает unit-тесты backend и frontend.
