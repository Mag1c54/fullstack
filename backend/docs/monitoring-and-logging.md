# Мониторинг и логирование

## Архитектура

```text
                    ┌──────────────┐   ┌────────────────────┐
                    │ API Gateway  │──▶│ auth / employee /  │
                    │   :3010      │   │ task / notification│
                    └──────┬───────┘   └────────────────────┘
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

| Сервис               | Контейнер              | Порт на хосте                 | Назначение                                    |
| -------------------- | ---------------------- | ----------------------------- | --------------------------------------------- |
| API Gateway          | `api_gateway`          | `3010`                        | Публичный API, `/health` и `/metrics`         |
| Auth Service         | `auth_service`         | `3003` (внутр.)               | Auth, users, products, orders, chat, audit    |
| Employee Service     | `employee_service`     | `3002`, gRPC `50051` (внутр.) | Departments, employees, gRPC                  |
| Task Service         | `task_service`         | `3004` (внутр.)               | Tasks, gRPC-клиент, outbox                    |
| Notification Service | `notification_service` | `3005` (внутр.)               | Kafka consumer, BullMQ, retry/DLQ             |
| Kafka + Zookeeper    | `kafka`, `zookeeper`   | `9092`                        | События + `kafka-init`                        |
| Kafka UI             | `kafka_ui`             | `8080`                        | Просмотр топиков, сообщений и consumer groups |
| PostgreSQL           | `postgres_db`          | `5432`                        | БД `auth_db`, `employee_db`, `task_db`        |
| pgAdmin              | `pgadmin`              | `5050`                        | Веб-клиент БД                                 |
| Redis                | `redis_cache`          | `6379`                        | Кэш, очереди, refresh-токены, идемпотентность |
| Prometheus           | `prometheus`           | `9090`                        | Сбор метрик                                   |
| Grafana              | `grafana`              | `3001`                        | Дашборды                                      |
| Elasticsearch        | `elasticsearch`        | `9200`                        | Хранение логов                                |
| Kibana               | `kibana`               | `5601`                        | Поиск и анализ логов                          |

Сервисы читают общий `backend/.env` (`env_file: .env`), а в `docker-compose.yml`
переопределяют сетевые адреса: `ELASTICSEARCH_URL=http://elasticsearch:9200`,
`ELASTICSEARCH_INDEX=nestjs-logs`, `ELASTICSEARCH_ENABLED=true`,
`KAFKA_BROKERS=kafka:29092` и т.д. Внутри
Compose-сети обращение к Elasticsearch/сервисам идёт по имени сервиса, а не по
`localhost`. Prometheus обращается к `api-gateway:3010`.

## Kafka UI

- URL: `http://localhost:8080` — образ `kafbat/kafka-ui` (поддерживаемый форк
  Provectus Kafka UI), контейнер `kafka_ui`.
- Кластер `local` подключается к `kafka:29092` — внутреннему listener'у брокера.
  Для хостовых клиентов (`npm run start:*`, `KAFKA_BROKERS=localhost:9092`) используется
  отдельный advertised listener `localhost:9092`; Kafka UI работает внутри Compose-сети,
  поэтому `localhost:9092` там указывать нельзя.
- В UI доступны топики, сообщения (ключ/заголовки/JSON-value), consumer groups и отправка
  тестовых сообщений. Топики events: `employee.created|updated|deleted.v1`,
  `task.created|updated|deleted.v1`, а также `*.retry.1..3` и `*.dlq`.
- Автосоздание топиков в Kafka выключено (`KAFKA_AUTO_CREATE_TOPICS_ENABLE=false`);
  список создаёт one-shot `kafka-init` при старте Compose. Если топиков нет или сервисы
  падают с `UNKNOWN_TOPIC_OR_BROKER`, проверьте `docker compose logs kafka-init`.

Если события не появляются в Kafka UI или уведомления не доставляются:

1. Для сервисов, запущенных на хосте (`npm run start:employee|task|notification`),
   проверьте `KAFKA_ENABLED=true` в `backend/.env` и `KAFKA_BROKERS=localhost:9092`.
   В Compose эти переменные переопределены на `KAFKA_ENABLED=true` и `kafka:29092`.
   При `KAFKA_ENABLED=false` в логах будет `Kafka is disabled`, а строки outbox
   останутся неопубликованными.
2. `docker compose ps` — `kafka` должен быть `healthy`, `kafka-init` — `exited (0)`.
3. `docker compose logs -f kafka-init kafka` — ошибки создания топиков/брокера.
4. В логах `employee-service`/`task-service` ищите события `outbox.published` /
   `outbox.publish_failed`; в `notification-service` — `kafka.consumer.started`.
5. Для Kafka UI проверьте подключение: `docker compose logs kafka-ui`.

```bash
# список топиков и сообщений из консоли
docker compose exec kafka kafka-topics --bootstrap-server localhost:29092 --list
docker compose exec kafka kafka-console-consumer --bootstrap-server localhost:29092 \
  --topic employee.created.v1 --from-beginning --max-messages 5
```

## Prometheus и метрики NestJS

- `GET http://localhost:3010/metrics` — Prometheus text exposition format (каждый сервис
  также отдаёт `/metrics` на своём порту).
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
  - job_name: api-gateway
    metrics_path: /metrics
    static_configs:
      - targets:
          - api-gateway:3010
```

Важно: target — `api-gateway:3010`, а не `localhost:3010`, потому что Prometheus работает
внутри Docker-сети Compose.

Проверка:

1. `docker compose up -d`
2. `docker ps` — должны быть запущены `api_gateway`, `auth_service`, `employee_service`,
   `task_service`, `notification_service`, `postgres_db`, `redis_cache`, `kafka`,
   `zookeeper`, `kafka_ui`, `pgadmin`, `prometheus`, `grafana`, `elasticsearch`, `kibana`.
3. `http://localhost:9090` → **Status → Targets** → `api-gateway` в состоянии `UP`.
4. `curl http://localhost:3010/metrics` — должны быть строки `process_cpu_user_seconds_total`,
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

- `StructuredLogger` подменяет стандартный Nest-логгер в `main.ts` каждого сервиса;
  JSON-сообщения существующих вызовов `new Logger(...).log(JSON.stringify(...))`
  распаковываются, поэтому `event`, `requestId`, `traceId`, `userId`, `orderId` и другие
  поля оказываются на верхнем уровне.
- Обычные строковые сообщения попадают в поле `message`; ошибки получают `stack` и
  объект `error` (`name`, `message`, `stack`).
- Записи буферизуются и отправляются батчами (по умолчанию раз в секунду или по 100
  записей). Если Elasticsearch недоступен, приложение продолжает работать, а в stderr
  один раз пишется предупреждение `elasticsearch.log_sink.unavailable`. Размер очереди
  ограничен (1000 записей).

Переменные окружения:

| Переменная                        | По умолчанию                                                                             | Назначение                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `ELASTICSEARCH_URL`               | `http://localhost:9200` в `.env.example`                                                 | Базовый URL Elasticsearch; пустое значение отключает отправку |
| `ELASTICSEARCH_INDEX`             | `nestjs-logs`                                                                            | Индекс для логов                                              |
| `ELASTICSEARCH_ENABLED`           | `true` в `.env.example` и Compose; по умолчанию `true`, если `ELASTICSEARCH_URL` не пуст | Явное включение/выключение отправки логов                     |
| `ELASTICSEARCH_FLUSH_INTERVAL_MS` | `1000`                                                                                   | Интервал сброса очереди логов                                 |
| `ELASTICSEARCH_BATCH_SIZE`        | `100`                                                                                    | Максимум записей в одном bulk-запросе                         |

В Docker Compose для всех сервисов `ELASTICSEARCH_URL` принудительно равен
`http://elasticsearch:9200`, а `ELASTICSEARCH_ENABLED=true`; при запуске `npm run start:auth`
(и других сервисов) на хосте можно использовать `http://localhost:9200`.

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
# логи сервисов в консоли Docker (JSON-строки)
docker compose logs -f api-gateway auth-service employee-service task-service notification-service

# проверить, что индекс создан и в нём есть документы
curl "http://localhost:9200/_cat/indices/nestjs-logs?v"
curl "http://localhost:9200/nestjs-logs/_search?size=1&pretty"
```
