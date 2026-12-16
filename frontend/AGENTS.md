# AGENTS.md — frontend

Перед изменениями в `frontend/` прочитай `frontend/SKILL.md`: там стек, FSD-структура,
правила UI, работа с API и формат ответов backend.

Коротко:

- Серверное состояние — TanStack Query, клиентское/сессия — Zustand.
- Все запросы — через `shared/api/endpoints.ts` и `shared/api/http.ts`.
- UI — только Ant Design 6, единый стиль через `PageHeader` + `page-card`.
- Тесты — Vitest + Testing Library рядом с кодом (`*.spec.ts(x)`), setup в `src/test/setup.ts`.
- Проверка после изменений: `npm run lint`, `npm test`, `npm run build` из `frontend/`
  (или корневые `npm run lint`, `npm test`, `npm run build`).
- В корне работают husky-хуки: `pre-commit` → lint-staged (Prettier + oxlint), `commit-msg` → commitlint, `pre-push` → `npm test`.
- Коммиты — Conventional Commits: `<type>(<scope>): <summary>`; scope обязателен, заголовок ≤ 100 символов.
