# Безопасность и сканирование кода

Документ описывает встроенные меры защиты, исправленные находки и инструменты
статического анализа/сканирования (Semgrep, CodeQL, Gitleaks, SonarQube, AppScreener).

## Встроенные меры защиты

- JWT access/refresh: refresh-токен хранится в Redis только в виде SHA-256 хеша и
  отзывается при logout, смене пароля, деактивации и сбросе пароля.
- Пароли хешируются `bcryptjs`; DTO валидируются глобальным `ValidationPipe`
  (`whitelist`, `forbidNonWhitelisted`).
- RBAC (`admin` / `manager` / `user`), gateway вырезает клиентские `x-user-*` и
  `x-internal-token` и сам передаёт доверенные заголовки.
- Внутренний токен сервисов сравнивается timing-safe (`timingSafeStringEqual`).
- Rate limiting: глобальный `ThrottlerGuard`, отдельные Redis-лимиты на login
  (5/мин на IP) и forgot/reset-password (10/15 мин на IP).
- Код сброса пароля живёт 10 минут, сбрасывается после 5 неудачных попыток;
  `devCode` возвращается только при `NODE_ENV=development|test`.
- CORS: при `CORS_ORIGIN=*` credentials отключены; для явного allow-list — включены.
- Загрузка изображений сотрудников: проверка MIME, лимит 5 MB, проверка magic bytes
  (JPEG/PNG/GIF/WebP), расширение и Content-Type объекта S3 определяются по
  фактическому содержимому, а не по имени/заголовку клиента.
- Production-валидация env: `JWT_SECRET` ≥ 32 символов и не `change-me*`,
  `INTERNAL_API_KEY` обязателен, ≥ 16 символов и не `change-me*`.

## Остаточные риски и рекомендации

- Токены фронтенда хранятся в `localStorage` (Zustand `persist`). При XSS они
  доступны; для продакшена предпочтительнее httpOnly/SameSite cookies + CSRF или
  BFF-прокси. В коде нет `dangerouslySetInnerHTML`/`eval`.
- Access-токен stateless: после деактивации/смены роли он действует до истечения
  `JWT_EXPIRES_IN_SECONDS` (по умолчанию 1 час). Уменьшайте TTL или добавьте
  проверку версии сессии/пользователя в Redis на gateway.
- `backend/docker-compose.yml` — dev-инфраструктура с паролями по умолчанию и
  отключённой security у Elasticsearch/Kibana (pgAdmin, Grafana, Kafka UI).
  Не используйте её как production-конфигурацию; ограничивайте порты и меняйте
  пароли.
- Демо-аккаунты (`admin@example.com` и др.) и Swagger с их описанием — только для
  локальной разработки; в production отключите seed/Swagger и смените пароли.
- Transitive-уязвимости dev-зависимостей backend (`@nestjs/cli`, `@nestjs/mau`)
  не попадают в runtime-образ (`npm ci --omit=dev`); отслеживайте обновления.

## Локальные проверки

```bash
# Root: аудит production-зависимостей backend + frontend
npm run security:audit

# Секреты (Docker)
docker run --rm -v "${PWD}:/repo" zricethezav/gitleaks:latest \
  detect --source=/repo --config=/repo/.gitleaks.toml --no-git --redact

# Semgrep (нужен pip install semgrep)
semgrep scan --config .semgrep.yml --config p/typescript --config p/nodejs --metrics=off backend frontend
```

## SonarQube

```bash
# 1. Поднять локальный SonarQube (http://localhost:9000, admin/admin)
docker compose -f docker-compose.sonarqube.yml up -d sonarqube

# 2. Сгенерировать lcov для покрытия
npm --prefix backend run test:cov -- --coverage.reporter=lcov
npm --prefix frontend run test:cov -- --coverage.reporter=lcov

# 3. Создать токен в SonarQube (My Account -> Security) и запустить скан
export SONAR_TOKEN=<ваш-токен>          # PowerShell: $env:SONAR_TOKEN = "<ваш-токен>"
docker compose -f docker-compose.sonarqube.yml --profile scan run --rm sonar-scanner
```

Настройки проекта — в `sonar-project.properties` (ключ `fullstack`, исходники
`backend/apps`, `backend/libs`, `frontend/src`, тесты и lcov-отчёты).
В CI Sonar можно запустить после шагов сборки/тестов командами выше либо через
`sonarsource/sonar-scanner-cli` с секретами `SONAR_HOST_URL` и `SONAR_TOKEN`.

## AppScreener

AppScreener (Solar) — внешний коммерческий сканер, поэтому в репозитории нет его
локального конфига. Варианты использования:

1. Загрузить архив репозитория (без `node_modules/`, `dist/`, `.env`) или подключить
   Git-репозиторий в AppScreener и запускать штатное сканирование исходников.
2. Приложить/импортировать SARIF-отчёты Semgrep и CodeQL (`semgrep.sarif` из CI) для
   единой отчётности.
3. В CI использовать API AppScreener, если он предоставлен вашей лицензией; секреты
   хранить в GitHub Secrets и не коммитить токены.

## CI

`.github/workflows/security.yml` запускает на push/PR/расписании:

- `npm audit --omit=dev --audit-level=high` для backend и frontend;
- Gitleaks (`.gitleaks.toml` с allowlist для dev/test фикстур);
- Semgrep (`.semgrep.yml` + правила `p/typescript`, `p/nodejs`, `p/react`) с
  загрузкой SARIF в GitHub Security;
- CodeQL (`javascript-typescript`, `security-extended`).

`.github/dependabot.yml` еженедельно обновляет npm-зависимости (root/backend/frontend)
и GitHub Actions.
