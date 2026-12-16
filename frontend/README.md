# Fullstack Admin — API Test Console

Шаблонный frontend для проверки всех эндпоинтов backend (NestJS API).
React 19 + TypeScript + Vite + FSD + TanStack Query + Zustand + Ant Design 6.

## Запуск

```bash
npm install
npm run dev
```

Dev-сервер: http://localhost:5173. Запросы `/api/*` и `/health` проксируются на
`http://localhost:3000` (backend должен быть запущен).

Для другого адреса API создай `.env`:

```bash
VITE_API_URL=http://localhost:3000/api
```

> Если задаёшь абсолютный `VITE_API_URL`, убедись, что backend разрешает CORS
> (`CORS_ORIGIN=http://localhost:5173` или `*`). По умолчанию используется `/api` через прокси.

## Демо-аккаунты (из seed)

| Роль | Email | Пароль |
|---|---|---|
| Admin | `admin@example.com` | `Admin123!` |
| Manager | `manager@example.com` | `Manager123!` |
| User | `user@example.com` | `User123!` |

## Что покрыто

- Auth: register, login, logout, refresh (авто в интерсепторе), forgot/reset password.
- Products v1 и v2: список, фильтры/поиск/сортировка, CRUD, получение по id.
- Orders: список/фильтры, создание, смена статуса, отмена, детали.
- Users (admin), Departments, Employees (+ загрузка/удаление изображения), Tasks, Audit Logs.
- Profile (`users/me`, `auth/me`, обновление), System/Health (`/`, `/health`, `/health/redis`).

На каждой странице доступен просмотр сырого JSON-ответа (Drawer «View»).

## Структура и правила

Архитектура и договорённости описаны в [`SKILL.md`](./SKILL.md) и [`AGENTS.md`](./AGENTS.md).

```text
src/
  app/      # providers, router, styles
  pages/    # страницы-маршруты (lazy)
  widgets/  # app-layout
  entities/ # session (Zustand)
  shared/   # api, config, lib, types, ui
```

## Скрипты

```bash
npm run dev      # dev-сервер
npm run build    # tsc -b && vite build
npm run preview  # превью production-сборки
npm run lint     # oxlint
```
