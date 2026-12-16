# Frontend SKILL — Fullstack Admin API Test Console

Практическое руководство для агентов и разработчиков, которые меняют `frontend/`.
Цель проекта — **шаблонная админка/консоль для проверки всех эндпоинтов backend**.
Держим её простой, единообразной и расширяемой.

## Стек

- React 19 + TypeScript 7 (strict, `verbatimModuleSyntax`, `erasableSyntaxOnly`)
- Vite 8, alias `@/` → `src/`
- React Router 7 (`createBrowserRouter`, lazy pages)
- TanStack Query 5 — **всё серверное состояние**
- Zustand 5 (`persist`) — **только сессия/UI-состояние** (сейчас: токены + user)
- Axios — HTTP-клиент + интерсепторы (`shared/api/http.ts`)
- Ant Design 6 + `@ant-design/icons` — единый UI
- dayjs — даты/фильтры диапазонов

## Команды

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173, прокси /api и /health → http://localhost:3000
npm run build    # tsc -b && vite build
npm run lint
```

Переменные окружения (`.env`): `VITE_API_URL=/api` (в dev проксируется Vite на backend).
Backend по умолчанию: `http://localhost:3000/api/docs`.

## Архитектура (Feature-Sliced Design, практичная версия)

```text
src/
  app/        # инициализация: providers (QueryClient, AntD theme/App), router, guards, глобальные стили
    providers/
    router/   # lazy routes + ProtectedRoute / PublicOnlyRoute
    styles/
  pages/      # страницы-маршруты. Только композиция: фильтры + таблица + модалки/дроверы
  widgets/    # крупные блоки. Сейчас: app-layout (Sider + Header + Content)
  features/   # (создавать по мере роста) действия пользователя: формы логина, CRUD-модалки и т.п.
  entities/   # (создавать по мере роста) доменные модели/API-хуки: session уже здесь
    session/  # Zustand-стор сессии + helpers (getAccessToken, setSession, clearSession)
  shared/
    api/      # http.ts (axios + refresh), endpoints.ts (все вызовы API по доменам)
    config/   # env.ts
    lib/      # utils.ts (formatMoney, formatDate, getErrorMessage)
    types/    # index.ts (доменные типы/enums), api.ts (DTO и response-типы)
    ui/       # переиспользуемые UI-примитивы (PageHeader)
```

Правила импортов: `pages → widgets → features → entities → shared`. Никогда не импортировать
слой выше из слоя ниже. Внутри `shared` допустимы импорты между модулями.

Когда проект растёт, новые сущности выносим в `entities/<name>` (типы, api-хуки, model),
действия — в `features/<name>`, а `pages/*` оставляем тонкими.

## Дизайн и UI-правила

- Только Ant Design компоненты + токены темы из `app/providers/index.tsx`.
- Никаких «своих» цветов/шрифтов: используем `theme.useToken()`, классы из `app/styles/index.css`
  (`page-header`, `page-card`, `toolbar`, `kv`, `pre-json`, `stat-card`).
- Каждая страница начинается с `<PageHeader title subtitle extra />`.
- Контент — в `<Card className="page-card">`, отступы `mb-16` / `mb-24`.
- Таблицы: `rowKey="id"`, `loading`, `scroll={{ x }}`, серверная пагинация
  (`pagination.current/pageSize/total/onChange`), кнопки действий `size="small"`.
- Формы: `Form layout="vertical"`, модалки `destroyOnHidden` (AntD 6! не `destroyOnClose`),
  ошибки — `App.useApp().message.error(getErrorMessage(e))`.
- Роли: `useSessionStore(s => s.user?.role)`. `admin`/`manager` — запись, `admin` — удаление
  (сверяться с backend-контроллерами).
- Для отладки API на страницах есть Drawer с `<pre className="pre-json">` сырого JSON-ответа.

## Работа с API

- Все вызовы — в `shared/api/endpoints.ts`, сгруппированы по доменам (`authApi`, `usersApi`, ...).
- `http` (baseURL `/api`) — авторизованные запросы, автоматически ставит `Bearer`.
  На 401 один раз пробует `/v1/auth/refresh`, обновляет сессию и повторяет запрос.
- `rawHttp` — без интерсепторов (нужен для refresh).
- `systemApi` использует `baseURL: ''` для version-neutral путей `GET /` и `GET /health`.
- Ошибки backend единого формата: `{ statusCode, error, message: string | string[], requestId, ... }`.
  Для показа использовать `getErrorMessage(error)` из `shared/lib/utils.ts`.
- Ключи TanStack Query: `['<resource>', params]` (например `['products', version, params]`),
  для дашборда — `['products', 'dashboard']`. После мутаций инвалидировать префиксом:
  `queryClient.invalidateQueries({ queryKey: ['products'] })`.

### Форматы ответов backend (важно!)

| Домен | List | Item endpoints |
|---|---|---|
| auth/login/register/refresh | — | объект `AuthResponse` (без обёртки) |
| auth/me, users, products, orders, audit | `{ data, meta }` | `{ data }` |
| products v2 | `{ items, pagination }` | `{ item }` |
| departments, employees, tasks | `{ items, meta }` | **сырой объект** (без `{ data }`) |

- `departments/employees/tasks` отвечают сырыми сущностями — не оборачивать в `.data`.
- Upload картинки сотрудника: `POST /v1/employees/:id/image`, multipart, **поле `image`**,
  ответ `{ employee, image }`; удаление — `DELETE /v1/employees/:id/image` → `{ employee, image: null }`.
- Продукты v2 добавляют `inStock`, `priceFormatted`, `categoryLabel`.
- Категории продуктов: `electronics | books | home | sports | other`.
- Эндпоинты `departments/employees/tasks` кэшируются в Redis — после мутаций backend сам
  инвалидирует кэш; на фронте достаточно инвалидировать query-ключи.

### Покрытие эндпоинтов

- `pages/login`, `pages/register` — login/register/logout (logout в `widgets/app-layout`),
  forgot/reset password (модалки на логине), refresh (интерсептор).
- `pages/dashboard` — `GET /`, `GET /health`, сводка счётчиков.
- `pages/products` — v1 и v2 (переключатель `Segmented`), фильтры/сортировка/поиск, CRUD, GET по id.
- `pages/orders` — список/фильтры, create, смена статуса, отмена, GET по id.
- `pages/users` — admin CRUD (для не-админа показывается Alert).
- `pages/departments`, `pages/employees`, `pages/tasks` — CRUD + изображение сотрудника.
- `pages/audit` — список с фильтрами (admin).
- `pages/profile` — `users/me`, `auth/me`, обновление профиля (backend `UpdateProfileDto`
  принимает только `name`; email/role/password меняются админом через `users/:id`).
- `pages/health` — `GET /`, `GET /health`, `GET /api/v1/health/redis` с сырым JSON.

## Чек-лист при добавлении нового эндпоинта/домена

1. Добавить типы DTO и response в `shared/types/api.ts` (или доменный тип в `shared/types/index.ts`).
2. Добавить функцию в `shared/api/endpoints.ts` (правильная обёртка ответа!).
3. Добавить/расширить страницу в `pages/<domain>/index.tsx` (PageHeader, фильтры, таблица,
   модалка, Drawer с JSON).
4. Пункт меню и маршрут — `widgets/app-layout/index.tsx` и `app/router/index.tsx` (lazy + Suspense).
5. Проверить `npm run build` и, при необходимости, `npm run lint`.
6. Обновить этот SKILL.md, если появились новые архитектурные договорённости.

## Известные особенности

- TypeScript 7: `baseUrl` удалён — используем только `paths` с `./src/*`.
- AntD 6: `destroyOnClose` переименован в `destroyOnHidden`.
- `erasableSyntaxOnly` включён — **нельзя использовать TS `enum`**; используем union types.
- `verbatimModuleSyntax` — типы импортируем только через `import type`.
- `noUnusedLocals`/`noUnusedParameters` — не оставлять неиспользуемые импорты/переменные.
