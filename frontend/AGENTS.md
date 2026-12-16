# AGENTS.md — frontend

Перед изменениями в `frontend/` прочитай `frontend/SKILL.md`: там стек, FSD-структура,
правила UI, работа с API и формат ответов backend.

Коротко:
- Серверное состояние — TanStack Query, клиентское/сессия — Zustand.
- Все запросы — через `shared/api/endpoints.ts` и `shared/api/http.ts`.
- UI — только Ant Design 6, единый стиль через `PageHeader` + `page-card`.
- Проверка после изменений: `npm run build` из `frontend/`.
