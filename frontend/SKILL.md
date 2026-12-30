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
- Socket.IO client (`socket.io-client`) — real-time чат (`shared/api/chat-socket.ts`, namespace `/chat`)
- SSE через `fetch` + `ReadableStream` — real-time уведомления (`shared/api/notifications-stream.ts`, без EventSource/Socket.IO)
- Ant Design 6 + `@ant-design/icons` — единый UI
- dayjs — даты/фильтры диапазонов

## Команды

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173, прокси /api, /health и /socket.io (WS) → http://localhost:3010
npm run build    # tsc -b && vite build
npm run lint     # oxlint
npm test         # vitest run (jsdom + Testing Library)
npm run test:watch
npm run test:cov
```

Переменные окружения (`.env`): `VITE_API_URL=/api` (в dev проксируется Vite на backend).
Backend по умолчанию: `http://localhost:3010/api/docs` (API Gateway).

## Архитектура (Feature-Sliced Design, практичная версия)

```text
src/
  app/        # инициализация: providers (QueryClient, AntD theme/App), router, guards, глобальные стили
    providers/
    router/   # lazy routes + ProtectedRoute / PublicOnlyRoute / RoleRoute
    styles/
  pages/      # страницы-маршруты. Только композиция: фильтры + таблица + модалки/дроверы
              # логика страниц/табов — в use-*.ts(x), колонки — в columns.tsx
  widgets/    # крупные блоки. Сейчас: app-layout (Sider + Header + Content + NotificationBell)
  features/   # пользовательские сценарии: CRUD-модалки (product/order/user/employee/task/department-form),
              # notification-bell (SSE-подписка + badge непрочитанных)
  entities/   # доменные модели/состояние
    session/  # Zustand-стор сессии + helpers (getAccessToken, setSession, clearSession, usePermissions)
  shared/
    api/      # http.ts (axios + refresh), endpoints.ts (все вызовы API), session-bridge.ts,
              # query-cache.ts (регистрация QueryClient для очистки при смене/выходе сессии),
              # chat-socket.ts (Socket.IO namespace /chat, handshake auth, sendChatMessage),
              # notifications-stream.ts (SSE-парсер, fetch-поток, refresh при 401, backoff)
    config/   # env.ts
    lib/      # utils.ts (formatMoney, formatMinorMoney, createIdempotencyKey, formatDate,
              # getErrorMessage, toDateRangeParams), dictionaries.ts (опции, статусы, цвета, переходы,
              # REPORT_MANAGER_TYPES), oauth.ts (OAUTH_ERROR_MESSAGES, describeOAuthError),
              # list.ts (normalizeList + адаптеры v1/v2/raw для list-ответов)
    types/    # index.ts (доменные типы: User.phone/passwordSet), api.ts (DTO и response-типы)
    ui/       # UI-примитивы: PageHeader, DataTable, VersionedDataTable, FilterBar, FormModal,
              # SortControls, JsonPreview, JsonDrawer, StatusTag, BooleanTag, AccessDenied,
              # StatCard, AuthShell
    hooks/    # useTableState, useTableQuery, useCrudMutations, useEditorModal,
              # useDetailDrawer, useApiMutation, useDebouncedValue
  test/       # setup.ts для Vitest (jest-dom, matchMedia, ResizeObserver, cleanup)
```

Правила импортов: `pages → widgets → features → entities → shared`. Никогда не импортировать
слой выше из слоя ниже. Внутри `shared` допустимы импорты между модулями.

Правила по папкам:

- `app/providers/` — только провайдеры (QueryClient с retry/refetch настройками, AntD
  theme и `App`). Не добавлять сюда бизнес-состояние. Retry-политика запросов —
  `shouldRetryQuery` из `shared/lib/utils.ts`: повтор только для network/5xx (1 раз),
  4xx не ретраятся. `ReactQueryDevtools` рендерится только при `import.meta.env.DEV`.
- `app/error-boundary.tsx` — `AppErrorBoundary` (ловит ошибки рендера вне роутера,
  fallback с Reload/Go to dashboard) и `RouteErrorElement` (корневой `errorElement`
  роутера — ошибки страниц и упавшие lazy-chunk после деплоя).
- `app/router/guards.tsx` — `ProtectedRoute` (редирект на `/login` без токена),
  `PublicOnlyRoute` (редирект на `/dashboard` с токеном) и `RoleRoute` (проверка роли:
  при нехватке роли рендерит страницу с `PageHeader` + `Card.page-card` + `AccessDenied`
  (требуемые роли и роль пользователя) и кнопкой «Back to dashboard» вместо редиректа).
  `app/router/index.tsx` — lazy-страницы через `React.lazy` +
  `Suspense`, маршруты и редирект `*`; admin-only `/users`, `/webhooks`, `/audit`;
  admin/manager `/employees`, `/email-campaigns`, `/sms-campaigns`, `/reports`.
- `app/styles/index.css` — только общие классы/переменные (`page-header`, `page-card`,
  `toolbar`, `pre-json`, `stat-card`), без стилей конкретных страниц.
- `pages/<domain>/index.tsx` — один маршрут = один именованный экспорт `XxxPage`;
  только композиция UI. Вся логика (запросы, фильтры, мутации, состояние модалок/дроверов,
  построение колонок) выносится в хук рядом: `pages/<domain>/use-<domain>.ts(x)`
  (для табов — `use-<tab>-tab.tsx`), возвращающий модель для тонкого рендера.
  Колонки таблиц выносятся в `pages/<domain>/columns.tsx` и не содержат запросов.
  Не импортировать другие страницы.
- `widgets/` — крупные переиспользуемые блоки каркаса (`app-layout`: меню, шапка,
  refresh/logout, `NotificationBell`); не содержит логики конкретных доменов.
- `features/` — пользовательские сценарии: модальные формы CRUD (`<domain>-form`),
  принимают `open`, `editing`, `form`, `loading`, `onCancel`, `onSubmit`; запросы и
  мутации остаются в `pages`; `order-form` дополнительно получает опции товаров
  (`productOptions`, `productsLoading`, `productsError`, `onRetryProducts`) из
  `pages/orders` (Select с поиском, disabled для неактивных/без остатка, без дефолтного
  `productId`); `notification-bell` — badge непрочитанных + SSE-подписка
  (`useNotificationsStream`) с обновлением кэша `['notifications']` и unread-count.
- `entities/` — доменные модели/сторы: `entities/session/model.ts` — Zustand `persist`
  (user + токены), helpers `setSession/clearSession/getAccessToken/getRefreshToken` и
  `usePermissions()` → `{ role, isAdmin, canWrite }` (`admin`/`manager` — запись, `admin` —
  удаление). Токены хранятся только в persist-записи `session-storage`
  (`SESSION_STORAGE_KEY`), без дублирования в отдельные ключи localStorage. При загрузке
  модуль регистрирует сессию в `shared/api/session-bridge.ts`; `clear()` и смена
  пользователя очищают TanStack Query cache через `query-cache.ts`.
- `shared/api/http.ts` — единственный axios-клиент с интерсепторами (также экспортирует
  `refreshAccessToken` для восстановления сессии сокета); `shared/api/endpoints.ts` —
  все запросы, сгруппированные по доменам, и распаковка ответов backend. Компоненты
  и страницы не импортируют axios напрямую. `shared/api/session-bridge.ts` инвертирует
  зависимость `http` от сессии (shared не импортирует entities). `shared/api/chat-socket.ts` —
  Socket.IO-клиент чата: токен читается из session-bridge на каждую попытку подключения,
  при `io server disconnect`/ошибке истёкшего токена сессия обновляется один раз через
  `refreshAccessToken`, затем сокет переподключается (с guard от бесконечного цикла).
  `shared/api/notifications-stream.ts` — SSE-клиент уведомлений: URL `/api/v1/notifications/stream`,
  Bearer-заголовок, инкрементальный парсер чанков/CRLF, обработка событий `notification|read|heartbeat`,
  refresh токена при 401 и переподключение с backoff (cleanup через AbortController); повторный
  401 без нового токена очищает сессию и бросает `NotificationStreamError`, `onOpen` сбрасывает backoff.
  `shared/lib/oauth.ts` — человекочитаемые сообщения `OAUTH_ERROR_MESSAGES`/`describeOAuthError`.
- `shared/lib/utils.ts` — чистые функции без React/состояния; `shared/lib/dictionaries.ts` —
  справочники опций/статусов/цветов и правила переходов статусов заказов; `shared/config/env.ts` —
  константы окружения, локаль/валюта форматирования (`APP_LOCALE`/`APP_CURRENCY`/
  `DEFAULT_PAYMENT_CURRENCY`) и ключ persist-хранилища сессии (`SESSION_STORAGE_KEY`);
  `shared/types/` — типы без логики.
- `shared/ui/` — презентационные компоненты без запросов (barrel-экспорт из `@/shared/ui`):
  `PageHeader`, `DataTable` (Card + Table + серверная пагинация; пропсы `error`/`onRetry`
  выводят Alert с `getErrorMessage` и кнопкой Retry над таблицей), `VersionedDataTable`
  (обёртка над `DataTable`: принимает `version: 'v1' | 'v2' | 'raw'` и query-состояние,
  нормализует ответ через `normalizeList` и сам считает `total`/loading/retry — страницам
  не нужно вручную распаковывать `{ data, meta }`, `{ items, pagination }` или `{ items, meta }`),
  `FilterBar`,
  `FormModal` (Modal + Form + destroyOnHidden; при `confirmLoading` блокирует закрытие по
  Cancel/крестику/маске/Esc и дизейблит Cancel), `SortControls`, `JsonPreview`,
  `JsonDrawer` (`loading`, `error`, `onRetry`), `StatusTag`, `BooleanTag`, `AccessDenied`,
  `StatCard`, `AuthShell`.
- `shared/hooks/` — общие хуки состояния/запросов (barrel из `@/shared/hooks`):
  `useTableState` (page/limit/sort/order + сброс страницы при смене сортировки и при
  изменении `limit` через `pagination.onChange`; при том же `limit` меняется только `page`),
  `useTableQuery` (строит `page/limit/filters/sortBy/order`, вызывает `useQuery` и
  нормализует ответ по версии `v1`/`v2`/`raw`; опция `includeSort: false` для эндпоинтов
  без сортировки), `useCrudMutations` (пара save/remove мутаций поверх `useApiMutation`:
  создание/редактирование с разными сообщениями, закрытие editor после сохранения и
  refresh/close открытого detail-drawer), `useEditorModal` (Form + open/editing/openCreate/
  openEdit/closeAfterSave), `useDetailDrawer` (загрузка детали по id или локальная запись
  через `show`; Drawer открывается сразу с `loading: true` и `detail: null`, race guard по
  request id, `error`, `refresh()` перезапрашивает текущий id, закрытие инвалидирует запрос),
  `useApiMutation` (success/error через `App.useApp().message` + инвалидация query-ключей),
  `useDebouncedValue` (поиск с задержкой 300 мс).
- Тесты лежат рядом с кодом: `*.spec.ts` / `*.spec.tsx` (см. раздел «Тесты»).

Когда проект растёт, новые сущности выносим в `entities/<name>` (типы, api-хуки, model),
действия — в `features/<name>`, а `pages/*` оставляем тонкими. Повторяющуюся логику
таблиц/форм/мутаций сначала ищем в `shared/hooks` и `shared/ui`.

## Дизайн и UI-правила

- Только Ant Design компоненты + токены темы из `app/providers/index.tsx`.
- Никаких «своих» цветов/шрифтов: используем `theme.useToken()`, классы из `app/styles/index.css`
  (`page-header`, `page-card`, `toolbar`, `kv`, `pre-json`, `stat-card`).
- Каждая страница начинается с `<PageHeader title subtitle extra />`.
- Контент — в `<Card className="page-card">`, отступы `mb-16` / `mb-24`; списки —
  через `<DataTable>` (уже внутри Card + Table).
- Таблицы: предпочтительно `useTableQuery` + `<VersionedDataTable version query={list.query}
table={table} columns={columns} scrollX />`; для нестандартных таблиц (вложенные/drawer)
  использовать `DataTable`/AntD `Table` напрямую. `rowKey="id"`, `loading={query.isLoading ||
query.isFetching}`, `error={query.error}`, `onRetry={() => void query.refetch()}`,
  серверная пагинация через `useTableState()`, кнопки действий `size="small"`.
  Версии форматов списков: `v1` — `{ data, meta }`, `v2` — `{ items, pagination }`,
  `raw` — `{ items, meta }` (departments/employees/tasks).
- Формы: `Form layout="vertical"`, модалки через `<FormModal>` (`destroyOnHidden` внутри;
  AntD 6! не `destroyOnClose`), ошибки — через `useApiMutation` (внутри
  `App.useApp().message.error(getErrorMessage(e))`). Любые ручные `<Modal>` при pending-мутации
  блокируют закрытие (`onCancel` с guard, `closable/mask={{ closable: !isPending }}/keyboard={!isPending}`,
  `cancelButtonProps={{ disabled: isPending }}`).
- Drawer деталей: для сырого JSON — `<JsonDrawer data loading error onRetry>` из
  `useDetailDrawer`; кастомные Drawer (orders, payments, deliveries) сами показывают
  Spin/Alert+Retry по `loading`/`error`/`isFetching`, таблицы внутри — со `scroll={{ x }}`;
  после мутаций, меняющих открытую запись, вызывать `detailDrawer.refresh()`, при удалении
  открытой записи — `detailDrawer.close()`.
- Фильтры — в `<FilterBar>` + `<SortControls>`; справочники и цвета тегов — из
  `shared/lib/dictionaries.ts`, роли — через `usePermissions()` и `AccessDenied`.
- Для отладки API на страницах есть Drawer с сырым JSON (`<JsonDrawer>` / `<JsonPreview>`).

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
  `queryClient.invalidateQueries({ queryKey: ['products'] })` — в `useApiMutation`
  это делается через `invalidateKeys: [['products']]`.

### Форматы ответов backend (важно!)

| Домен                                                                                                    | List                    | Item endpoints                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| auth/login/register/refresh, otp/verify (login), oauth/:provider/exchange, mfa/verify                    | —                       | `AuthResponse` (без обёртки) либо `{ mfaRequired: true, challengeToken }` (кроме register/refresh/mfa-verify); `otp/verify` других purpose — `{ verified: true, purpose }` |
| auth/me, users, products v1, orders, audit, chat, payments, notifications, email, sms, webhooks, reports | `{ data, meta }`        | `{ data }`                                                                                                                                                                 |
| products v2                                                                                              | `{ items, pagination }` | `{ item }`                                                                                                                                                                 |
| departments, employees, tasks                                                                            | `{ items, meta }`       | **сырой объект** (без `{ data }`)                                                                                                                                          |
| notifications/stream                                                                                     | SSE                     | `event: notification \| read \| heartbeat` (fetch + ReadableStream)                                                                                                        |
| reports/jobs/:id/download                                                                                | —                       | Blob + `Content-Disposition` (axios `responseType: 'blob'`)                                                                                                                |

- `departments/employees/tasks` отвечают сырыми сущностями — не оборачивать в `.data`.
- Новые домены (`notifications`, `email`, `sms`, `payments`, `webhooks`, `reports`) в
  `endpoints.ts` распаковывают `{ data, meta }` → `{ data, meta }`, а item/mutation —
  `r.data.data`; `authApi.login` возвращает `AuthResponse | MfaChallengeResponse`,
  `otpApi.verify` — `AuthResponse | MfaChallengeResponse | { verified: true; purpose }`;
  `oauthApi.exchange` — `AuthResponse | MfaChallengeResponse`; `mfaApi.verify` — `AuthResponse`.
  `authApi.forgotPassword` → `{ message, devCode? }` (devCode только в dev/test),
  `authApi.resetPassword` → `{ success: true }`; `oauthApi.link(provider)` делает
  `POST /:provider/link` и возвращает `url` из `{ data: { url } }`.
- `paymentsApi.create/refund` принимают `Idempotency-Key` (генерация —
  `createIdempotencyKey()`), суммы в minor units (`formatMinorMoney`).
- `reportsApi.downloadJob` возвращает `{ blob, fileName }` и парсит `content-disposition`
  (`filename*` RFC 5987 + quoted/bare fallback); `webhooksApi.retryDelivery` возвращает
  `WebhookDelivery` с `generation?`.
- `User` содержит `phone: string | null` и `passwordSet: boolean`; при `passwordSet=false`
  отключение MFA не требует пароль (только код), форма смены пароля учитывает OAuth-профиль.
- `pages/login` поддерживает пароль, MFA challenge (`challengeToken` → `mfaApi.verify`),
  OTP-вход (`otpApi.request/verify`, только email — SMS идёт на телефон из профиля; при
  включённой MFA `otp/verify` тоже возвращает challenge), OAuth-кнопки
  (`oauthApi.providers/startUrl`), показ `devCode`/`message` для forgot-password и
  `?oauthError=` через `describeOAuthError`; `pages/oauth-callback` обменивает one-time code
  и обрабатывает MFA challenge/ошибки.
- `pages/orders` показывает платежи заказа в Drawer (`paymentsApi.list({ orderId })`,
  создание/подтверждение mock); `pages/profile` — MFA setup/enable/disable (без пароля при
  `passwordSet=false`) и OAuth linking (`oauthApi.link` → `window.location.assign`), алерты
  `?oauthLinked=`/`?oauthError=`.
- `pages/notifications` — список/фильтры/прочитать/удалить/preferences + SSE badge в шапке;
  `pages/email-campaigns`, `pages/sms-campaigns`, `pages/reports`, `pages/webhooks` —
  табы (шаблоны/кампании/журналы/suppressions/opt-outs; jobs/schedules; endpoints/deliveries/events,
  webhooks только admin); `pages/reports` для manager показывает только типы
  `REPORT_MANAGER_TYPE_OPTIONS` (`orders|products|tasks`) и скрывает admin-only; `pages/payments` —
  список/создание/refund/mock-confirm; `pages/users`, `pages/audit`, `pages/employees` — AccessDenied
  для недоступных ролей, навигация в `app-layout` фильтруется по роли.
- Upload картинки сотрудника: `POST /v1/employees/:id/image`, multipart, **поле `image`**,
  ответ `{ employee, image }`; удаление — `DELETE /v1/employees/:id/image` → `{ employee, image: null }`.
- Продукты v2 добавляют `inStock`, `priceFormatted`, `categoryLabel`.
- Категории продуктов: `electronics | books | home | sports | other`.
- Эндпоинты `departments/employees/tasks` кэшируются в Redis — после мутаций backend сам
  инвалидирует кэш; на фронте достаточно инвалидировать query-ключи.
- Chat:
  - `GET /v1/chat/messages?page&limit` → `{ data, meta }` (от новых к старым),
    `POST /v1/chat/messages` `{ content }` → `{ data }` (стримится в сокет как `message:new`).
  - Socket.IO namespace `/chat`, path `/socket.io`, handshake `auth: { token }`.
    События сервер → клиент: `message:new` `{ data: ChatMessage }`, `presence:online`
    `{ data: ChatUser[] }`, `typing:update` `{ data: { user: ChatUser, isTyping: boolean } }`.
    Клиент → сервер: `message:send` `{ content }` с ack `{ ok: true, data } | { ok: false, error }`,
    `typing` `{ isTyping: boolean }`.
  - `pages/chat` разбит на файлы: `index.tsx` — только композиция; `use-chat.ts` —
    история TanStack Query (`['chat', 'messages']`) + merge с live-сообщениями;
    `use-chat-socket.ts` — жизненный цикл сокета, presence/typing, дедупликация live-сообщений
    по `id`, инвалидация истории после реконнекта; `use-chat-composer.ts` — черновик,
    throttle typing и отправка с ack; `chat-message-list.tsx`/`chat-message-item.tsx` —
    memoized список и элементы; `chat-composer.tsx`, `chat-presence.tsx`, `chat-alerts.tsx` —
    UI-блоки; `utils.ts`/`constants.ts` — чистые хелперы и константы.
  - Черновик живёт внутри `ChatComposer`, поэтому ввод текста не перерисовывает список
    сообщений; `ChatMessageList`, `ChatMessageItem` и `ChatComposer` обёрнуты в `memo`.
  - При отключении сокета инпут и кнопка отправки блокируются; ошибки ack показываются
    через `App.useApp().message.error`.

### Покрытие эндпоинтов

- `pages/login`, `pages/register` — login/register/logout (logout в `widgets/app-layout`),
  forgot/reset password (модалки на логине, показ `devCode`/`message`), refresh (интерсептор,
  single-flight), OTP-вход (email), MFA challenge (пароль/OTP/OAuth), OAuth-кнопки
  (`providers` → `startUrl`) и обработка `oauthError`.
- `pages/oauth-callback` — обмен `?code=&provider=` (`oauthApi.exchange`), MFA challenge при
  необходимости, сохранение сессии, редирект на `/dashboard`/`/login` с ошибкой.
- `pages/dashboard` — `GET /`, `GET /health`, сводка счётчиков.
- `pages/products` — v1 и v2 (переключатель `Segmented`), фильтры/сортировка/поиск, CRUD, GET по id.
- `pages/orders` — список/фильтры, create (товары выбираются из `productsApi.listV1`
  с поиском, недоступные/без остатка опции disabled), смена статуса, отмена, GET по id,
  Drawer с позициями и платежами заказа (обновляется после мутаций платежей/статуса).
- `pages/payments` — список/фильтры, создание платежа, mock-confirm, возврат (admin/manager).
- `pages/users` — admin CRUD (для не-админа показывается Alert).
- `pages/departments`, `pages/employees`, `pages/tasks` — CRUD + изображение сотрудника.
- `pages/notifications` — список/непрочитанные/тип, read/read-all/delete, preferences
  (типы: `order.paid`, `payment.succeeded|refunded`, `task.created|updated|deleted`,
  `employee.created|updated|deleted`, `notification.created`; ошибка загрузки — Alert+Retry,
  переключатели недоступны до загрузки); SSE badge.
- `pages/email-campaigns` — табы шаблоны/кампании/доставки/suppressions (admin/manager).
- `pages/sms-campaigns` — табы шаблоны/кампании/сообщения/opt-outs (admin/manager).
- `pages/reports` — табы jobs (создание PDF/XLSX/CSV, статус, скачивание, удаление) и schedules.
- `pages/webhooks` — endpoints CRUD/test/rotate, deliveries+retry, events (только admin).
- `pages/chat` — real-time чат: история `GET /v1/chat/messages`, отправка через
  Socket.IO `message:send`, presence/typing, статус подключения и авто-переподключение.
- `pages/audit` — список с фильтрами (admin).
- `pages/profile` — `users/me`, `auth/me`, обновление профиля (backend `UpdateProfileDto`
  принимает только `name`; email/role/password меняются админом через `users/:id`),
  MFA setup/enable/disable (пароль для disable требуется только при `passwordSet !== false`),
  привязка/отвязка OAuth-аккаунтов (Unlink через Popconfirm; `oauthLinked`/`oauthError`
  показываются как Alert и очищаются из URL через `replace`).
- `pages/health` — `GET /`, `GET /health`, `GET /api/v1/health/redis` с сырым JSON.

## Чек-лист при добавлении нового эндпоинта/домена

1. Добавить типы DTO и response в `shared/types/api.ts` (или доменный тип в `shared/types/index.ts`).
2. Добавить функцию в `shared/api/endpoints.ts` (правильная обёртка ответа!).
3. Добавить/расширить страницу в `pages/<domain>/index.tsx` (PageHeader, FilterBar,
   DataTable + колонки в `columns.tsx`, форма в `features/<domain>-form`, JsonDrawer);
   переиспользовать `shared/hooks` и `shared/ui`.
4. Пункт меню и маршрут — `widgets/app-layout/index.tsx` и `app/router/index.tsx` (lazy + Suspense).
5. Проверить `npm run lint`, `npm test`, `npm run build` (или корневые `npm run lint`,
   `npm test`, `npm run build`); при необходимости — `npm run test:cov`.
6. Обновить этот SKILL.md, если появились новые архитектурные договорённости.

## Тесты

- Стек: Vitest 5 + jsdom + `@testing-library/react` + `@testing-library/jest-dom` +
  `@testing-library/user-event`. Конфиг — `frontend/vitest.config.ts` (alias `@` → `src`,
  setup — `src/test/setup.ts`).
- `src/test/setup.ts` подключает jest-dom, чистит DOM и `localStorage` после каждого теста,
  добавляет полифилы `matchMedia` и `ResizeObserver` для Ant Design в jsdom.
- Правила: тесты рядом с кодом (`*.spec.ts` / `*.spec.tsx`), проверять поведение и контракт,
  а не детали реализации/снапшоты; сеть мокать через кастомный `axios` adapter
  (`http.defaults.adapter`/`rawHttp.defaults.adapter`), а не реальные запросы; после
  тестов очищать сессию (`clearSession()`).
- Что уже покрыто:
  - `shared/lib/utils.spec.ts` — `getErrorMessage`, `getHttpStatus`/`shouldRetryQuery`,
    `formatDate`, `formatMoney`, `formatMinorMoney` (фиксированная локаль/валюта),
    `createIdempotencyKey`, `toDateRangeParams`;
  - `entities/session/model.spec.ts` — Zustand-сессия, persist в единой записи
    `session-storage` без дублирующих ключей токенов, helpers, очистка токенов
    и query cache при `clear()`/смене пользователя;
  - `app/error-boundary.spec.tsx` — `AppErrorBoundary` (fallback при ошибке рендера)
    и `RouteErrorElement` (ошибка маршрута через роутер);
  - `shared/api/http.spec.ts` — Bearer-заголовок, 401 → refresh → retry, single-flight
    refresh для параллельных запросов (включая сброс promise после ошибки/без токена),
    очистка только своей сессии при ошибке refresh, запрет повторного retry, пропуск
    refresh для auth-эндпоинтов и без refresh-токена;
  - `shared/api/endpoints.spec.ts` — контракт распаковки ответов всех доменов
    (v1/v2 products, `{ data }`, `{ items, meta }`, сырые сущности CRM, multipart image,
    chat history/send, version-neutral system endpoints, OTP/OAuth MFA challenge,
    `oauthApi.link`, forgot/reset, `filename*` парсинг `Content-Disposition`, retryDelivery);
  - `shared/api/chat-socket.spec.ts` — handshake auth с актуальным токеном, refresh +
    reconnect при `io server disconnect`/истёкшем токене, guard от повторного refresh,
    ack и таймаут `sendChatMessage`;
  - `shared/api/notifications-stream.spec.ts` — парсинг SSE-чанков/CRLF и multi-line data,
    URL потока, reconnect/refresh при 401, повторный 401 очищает сессию, `onOpen`,
    stop через AbortController;
  - `shared/lib/list.spec.ts` — нормализация list-ответов `v1`/`v2`/`raw` и пустых данных;
  - `shared/hooks/useTableState.spec.ts` — пагинация (смена страницы при том же `limit`),
    сброс страницы на 1 при смене `limit` и сортировки;
  - `shared/hooks/useTableQuery.spec.tsx` — параметры фильтров/сортировки, `includeSort: false`,
    нормализация ответа и `total`;
  - `shared/ui/VersionedDataTable.spec.tsx` — рендер `v2`-строк, пагинация и retry из error Alert;
  - `shared/hooks/useDebouncedValue.spec.ts` — задержка и отбрасывание устаревших значений;
  - `shared/hooks/useApiMutation.spec.tsx` — success/error сообщения, onSuccess, инвалидация;
  - `shared/hooks/useDetailDrawer.spec.tsx` — немедленное открытие с `loading`, race guard
    при быстром переключении id, ошибка + `refresh()`, закрытие во время загрузки, `show`;
  - `app/router/guards.spec.tsx` — `ProtectedRoute`, `PublicOnlyRoute` и `RoleRoute`
    (страница Access denied вместо редиректа);
  - `shared/ui/PageHeader.spec.tsx` — заголовок/подзаголовок/extra;
  - `shared/ui/JsonPreview.spec.tsx` — форматированный JSON и ошибка backend;
  - `shared/ui/DataTable.spec.tsx` — Alert с ошибкой и Retry над таблицей;
  - `shared/ui/FormModal.spec.tsx` — Cancel и блокировка закрытия при `confirmLoading`;
  - `features/order-form/index.spec.tsx` — добавление/удаление позиций с доступными
    кнопками, пустой каталог, ошибка загрузки товаров с Retry;
  - `pages/login/index.spec.tsx` — успешный вход (сессия + редирект), ошибка входа,
    OTP-вход c MFA challenge, forgot-password c `devCode`, отсутствие seed-подсказок,
    resend OTP без кода, сброс состояния forgot/reset-модалок и предзаполнение email;
  - `pages/register/index.spec.tsx` — валидация пароля (8..72, upper/lower/digit) и регистрация;
  - `pages/notifications/index.spec.tsx` — типы уведомлений из backend и ошибка preferences;
  - `pages/tasks/index.spec.tsx` — для роли без прав не запрашиваются employees и нет фильтра;
  - `pages/chat/utils.spec.ts` — merge/дедупликация сообщений по `id`, сортировка,
    инициалы, определение своих сообщений, формат typing-текста;
  - `pages/chat/index.spec.tsx` — история + live-сообщения/presence/typing, отправка через
    сокет с ack, ошибка отправки, offline-состояние и блокировка композера.
- При добавлении новой логики (utils, guard, interceptor, endpoint, сложная форма/страница)
  добавлять сфокусированный тест в том же слое.

## Husky и проверки в корне

В корне репозитория настроены git-хуки (`npm install` в корне ставит их через `prepare`):

- `pre-commit` → `npx lint-staged`: staged `frontend/**/*.{ts,tsx}` форматируются
  Prettier (`frontend/.prettierrc`) и проверяются `oxlint`; `css/json/md` — Prettier.
- `commit-msg` → `npx commitlint`: сообщение должно соответствовать Conventional
  Commits (`<type>(<scope>): <summary>`), правила в корневом `commitlint.config.mjs`.
- `pre-push` → `npm test` (unit backend + Vitest frontend).
- Общие команды из корня: `npm run lint`, `npm test`, `npm run build`, `npm run format`.

## Известные особенности

- TypeScript 7: `baseUrl` удалён — используем только `paths` с `./src/*`.
- AntD 6: `destroyOnClose` переименован в `destroyOnHidden`; у Modal `maskClosable`
  заменён на `mask={{ closable }}`, у Drawer `width` — на `size` (число или
  `default`/`large`).
- `erasableSyntaxOnly` включён — **нельзя использовать TS `enum`**; используем union types.
- `verbatimModuleSyntax` — типы импортируем только через `import type`.
- `noUnusedLocals`/`noUnusedParameters` — не оставлять неиспользуемые импорты/переменные.
