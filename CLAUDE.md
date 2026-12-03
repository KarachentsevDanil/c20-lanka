# lanka

«Ланка» — агрегатор вакансій. Монорепо на npm workspaces: TypeScript 5.6, Node 22, Fastify 5 (API), Postgres 16 і Drizzle ORM, Vitest 3.

- apps/api — API пошуку (Fastify), GET /search
- apps/ingest — імпорт фідів
- packages/db — схема, SQL-міграції, скрипти для lanka_test
- packages/search — вибірка для видачі, snapshot-тести видачі

## Перевірка змін
npm run lint && npm run typecheck
npx vitest run                     # усі пакети, потрібен Docker
npm run db:reset:test              # lanka_test зі схемою main, без даних
npm run db:seed:test -- <файл.sql> # тестові дані для lanka_test
npm run db:migrate -- --database-url postgres://localhost:5442/lanka_test
npm run dev:api                    # API на localhost:3100, база lanka_test

## Snapshot-тести
Оновлюй snapshot лише після перегляду диффу. У звіті назви рядки,
що змінились, і умову тікету чи рішення специфікації, що цього вимагає.

## Дані
Локально лише lanka_test. Міграції на копії staging проганяє CI-job
migration-dry-run на PR, запускає людина. Доступу до staging із сесії немає.
