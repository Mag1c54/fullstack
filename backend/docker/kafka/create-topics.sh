#!/usr/bin/env bash
set -euo pipefail

BROKER="${KAFKA_BOOTSTRAP_SERVER:-kafka:29092}"
PARTITIONS="${KAFKA_TOPIC_PARTITIONS:-3}"
REPLICATION="${KAFKA_TOPIC_REPLICATION_FACTOR:-1}"

BASE_TOPICS=(
  employee.created.v1
  employee.updated.v1
  employee.deleted.v1
  task.created.v1
  task.updated.v1
  task.deleted.v1
)

create_topic() {
  local topic="$1"
  kafka-topics.sh \
    --bootstrap-server "$BROKER" \
    --create \
    --if-not-exists \
    --topic "$topic" \
    --partitions "$PARTITIONS" \
    --replication-factor "$REPLICATION" >/dev/null
  echo "Topic ready: $topic"
}

for base in "${BASE_TOPICS[@]}"; do
  create_topic "$base"
  for attempt in 1 2 3; do
    create_topic "${base}.retry.${attempt}"
  done
  create_topic "${base}.dlq"
done

echo "Created Kafka topics:"
kafka-topics.sh --bootstrap-server "$BROKER" --list
