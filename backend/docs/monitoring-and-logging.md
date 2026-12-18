# Мониторинг и логирование

## Архитектура

```text
                    ┌──────────────┐
                    │   NestJS     │
                    │   :3000      │
                    └──────┬───────┘
                           │
             ┌─────────────┴─────────────┐
             ↓                           ↓
      /metrics                      application logs
             ↓                           ↓
      ┌─────────────┐            ┌───────────────┐
      │ Prometheus  │            │ Elasticsearch │
      │    :9090    │            │     :9200     │
      └──────┬──────┘            └───────┬───────┘
             ↓                           ↓
      ┌─────────────┐            ┌───────────────┐
      │   Grafana   │            │    Kibana     │
      │    :3001    │            │     :5601     │
      └─────────────┘            └───────────────┘
```

Все сервисы поднимаются одним `docker compose up -d` из `backend/`:

| Сервис        | Контейнер       | Порт на хосте | Назначение                   |
| ------------- | --------------- | ------------- | ---------------------------- |
| NestJS        | `nest_app`      | `3000`        | API и `/metrics`             |
| PostgreSQL    | `postgres_db`   | `5432`        | Основная БД                  |
| pgAdmin       | `pgadmin`       | `5050`        | Веб-клиент БД                |
| Redis         | `redis_cache`   | `6379`        | Кэш, очереди, refresh-токены |
| Prometheus    | `prometheus`    | `9090`        | Сбор метрик                  |
| Grafana       | `grafana`       | `3001`        | Дашборды                     |
| Elasticsearch | `elasticsearch` | `9200`        | Хранение логов               |
| Kibana        | `kibana`        | `5601`        | Поиск и анализ логов         |

В `docker-compose.yml` для сервиса `nestjs` заданы `ELASTICSEARCH_URL=http://elasticsearch:9200`
и `ELASTICSEARCH_INDEX=nestjs-logs`: внутри Compose-сети обращение к Elasticsearch идёт по
имени сервиса, а не по `localhost`. Prometheus аналогично обращается к `nestjs:3000`.

## Prometheus и метрики NestJS

- `GET http://localhost:3000/metrics` — Prometheus text exposition format.
- Эндпоинт version-neutral: исключён из global prefix `/api` и из версионирования,
  помечен `@Public()` и `@SkipThrottle()`, сам скрейп не попадает в HTTP-метрики.
- `prom-client` собирает стандартные метрики Node.js: CPU, RSS/heap, event loop lag,
  garbage collection, открытые handles/requests, версия Node.js.
- Дополнительные метрики HTTP:

| Метрика                         | Тип       | Labels                                                       |
| ------------------------------- | --------- | ------------------------------------------------------------ |
| `http_requests_total`           | counter   | `method`, `route`, `status_code`                             |
| `http_request_duration_seconds` | histogram | `method`, `route`, `status_code`                             |
| `http_request_errors_total`     | counter   | `method`, `route`, `status_code`, `error_type` (`4xx`/`5xx`) |
| `http_requests_in_flight`       | gauge     | —                                                            |
| `app_uptime_seconds`            | gauge     | —                                                            |

В `method`/`route` используется шаблон маршрута Express (например,
`/api/v1/employees/:id`), а не конкретный URL, чтобы не раздувать кардинальность.
Для несовпавших маршрутов ставится ограниченный label (`unmatched`/catch-all).

Конфигурация Prometheus лежит в `monitoring/prometheus/prometheus.yml`:

```yaml
global:
  scrape_interval: 5s

scrape_configs:
  - job_name: nestjs
    metrics_path: /metrics
    static_configs:
      - targets:
          - nestjs:3000
```

Важно: target — `nestjs:3000`, а не `localhost:3000`, потому что Prometheus работает
внутри Docker-сети Compose.

Проверка:

1. `docker compose up -d`
2. `docker ps` — должны быть запущены `nest_app`, `postgres_db`, `pgadmin`, `redis_cache`,
   `prometheus`, `grafana`, `elasticsearch`, `kibana`.
3. `http://localhost:9090` → **Status → Targets** → `nestjs` в состоянии `UP`.
4. `curl http://localhost:3000/metrics` — должны быть строки `process_cpu_user_seconds_total`,
   `process_resident_memory_bytes`, `http_requests_total` и др.

## Grafana

- URL: `http://localhost:3001`
- Первый вход: `admin` / `admin` (Grafana попросит сменить пароль).
- Provisioning уже лежит в `monitoring/grafana/provisioning/`:
  - data source `Prometheus` с URL `http://prometheus:9090` (именно имя сервиса, не
    `localhost`);
  - dashboard provider, который загружает `monitoring/grafana/dashboards/nestjs-overview.json`.
- Если добавлять data source вручную: **Connections → Data sources → Add data source →
  Prometheus → URL `http://prometheus:9090` → Save & Test**.

Дашборд **NestJS Overview** содержит панели:

- HTTP requests (requests/sec) по method/route;
- Request duration (p50/p95);
- 4xx errors и 5xx errors;
- CPU usage (total/user/system);
- Memory usage (RSS, heap used/total);
- Event loop lag;
- GC pause duration (p95 by kind);
- Active handles & requests;
- Requests in flight;
- Uptime.

## Elasticsearch, Kibana и структурированные логи

NestJS пишет структурированные JSON-логи в stdout/stderr и best-effort отправляет их
напрямую в Elasticsearch через Bulk API (`POST /_bulk`) в индекс `nestjs-logs`.
Filebeat/Logstash на этом этапе не используются; при необходимости их можно добавить
позже, не меняя формат логов.

Формат записи:

```json
{
  "@timestamp": "2026-01-01T10:00:00.000Z",
  "timestamp": "2026-01-01T10:00:00.000Z",
  "level": "info",
  "service": "Fullstack API",
  "context": "Employees",
  "event": "employee.created",
  "employeeId": 123
}
```

- `StructuredLogger` подменяет стандартный Nest-логгер в `main.ts`; JSON-сообщения
  существующих вызовов `new Logger(...).log(JSON.stringify(...))` распаковываются,
  поэтому `event`, `requestId`, `userId`, `orderId` и другие поля оказываются на верхнем
  уровне.
- Обычные строковые сообщения попадают в поле `message`; ошибки получают `stack` и
  объект `error` (`name`, `message`, `stack`).
- Записи буферизуются и отправляются батчами (по умолчанию раз в секунду или по 100
  записей). Если Elasticsearch недоступен, приложение продолжает работать, а в stderr
  один раз пишется предупреждение `elasticsearch.log_sink.unavailable`. Размер очереди
  ограничен (1000 записей).

Переменные окружения:

| Переменная                        | По умолчанию                             | Назначение                                                    |
| --------------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| `ELASTICSEARCH_URL`               | `http://localhost:9200` в `.env.example` | Базовый URL Elasticsearch; пустое значение отключает отправку |
| `ELASTICSEARCH_INDEX`             | `nestjs-logs`                            | Индекс для логов                                              |
| `ELASTICSEARCH_ENABLED`           | `true`, если `ELASTICSEARCH_URL` не пуст | Явное включение/выключение отправки логов                     |
| `ELASTICSEARCH_FLUSH_INTERVAL_MS` | `1000`                                   | Интервал сброса очереди логов                                 |
| `ELASTICSEARCH_BATCH_SIZE`        | `100`                                    | Максимум записей в одном bulk-запросе                         |

В Docker Compose для `nestjs` `ELASTICSEARCH_URL` принудительно равен
`http://elasticsearch:9200`; при запуске `npm run start:dev` на хосте можно использовать
`http://localhost:9200`.

Проверка:

- `http://localhost:9200` должен вернуть JSON с `"cluster_name": "docker-cluster"`;
- `http://localhost:5601` — Kibana. Создайте Data View (index pattern) `nestjs-logs` с
  временным полем `timestamp` или `@timestamp` (Kibana → Stack Management → Data Views).
  В Compose безопасность Kibana отключена вместе с Elasticsearch
  (`XPACK_SECURITY_ENABLED=false`), поэтому вход не требуется.

Если Elasticsearch в Linux-контейнере не стартует с ошибкой `max virtual memory areas
vm.max_map_count [...] is too low`, выполните на хосте:

```bash
sudo sysctl -w vm.max_map_count=262144
```

- В **Discover** доступны запросы:
  - `event: employee.created`
  - `level: error`
  - `event: http.request and statusCode >= 500`
  - `event: http.error` (ошибки с `requestId`, `method`, `path`, `statusCode`);
  - поиск по `requestId` для корреляции запроса и ошибок.

Полезные команды:

```bash
# логи приложения в консоли Docker (JSON-строки)
docker compose logs -f nestjs

# проверить, что индекс создан и в нём есть документы
curl "http://localhost:9200/_cat/indices/nestjs-logs?v"
curl "http://localhost:9200/nestjs-logs/_search?size=1&pretty"
```
