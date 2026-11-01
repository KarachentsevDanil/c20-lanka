# lanka — навчальний репозиторій кейса C20

«Ланка» — вигаданий агрегатор вакансій. Оголошення надходять із кількох джерел, тож одна вакансія може з'являтися в пошуковій видачі двічі чи тричі. Репозиторій відтворює кейс C20 (M2T5, теорії 1 і 2, відео) за змістом: код, перевірки й конфігурацію, з якими команда береться за тікет LN-207. Числа можуть відрізнятися від кейса, поведінка збігається.

## Гілки

| Гілка | Що в ній |
| --- | --- |
| `main` | Стан до LN-207: пошук без злиття дублікатів, фікстура й дані для локального запуску вже містять вакансії 5310, 5402, 5521 і 5604 |
| `final` | LN-207 так, як описує кейс: специфікація, кейси, цикл TDD по одному коміту на кейс, міграція 0042 і звірка з кодом |

## Тікет

```
LN-207. Злиття дублікатів вакансій

1. Дві вакансії — дублікати, якщо збігаються компанія, нормалізована назва посади
   й місто, а між датами публікації не більше 14 днів
2. Нормалізація назви: регістр не враховується, пробіли на початку й у кінці
   відкидаються, кілька пробілів поспіль рахуються як один
3. У групі дублікатів канонічна — найраніше опублікована вакансія; решта
   отримують canonical_id = її id
4. Пошукова видача показує лише канонічні вакансії. Для вакансій без дублікатів
   склад і порядок видачі не змінюються
5. Міграція додає колонку canonical_id і заповнює її для наявних вакансій
```

## Структура

```
apps/api            API пошуку: GET /search?q=&city=, GET /health
apps/ingest         імпорт фідів
packages/db         схема Drizzle, SQL-міграції, скрипти для lanka_test
packages/search     вибірка для видачі, snapshot-тести
```

## Запуск

Потрібні Node 22 і Docker.

```bash
npm install
npm run lint && npm run typecheck
npx vitest run                     # Postgres 16 у Testcontainers
```

Локальна база `lanka_test` і API:

```bash
docker compose up -d --wait
npm run db:reset:test
npm run db:seed:test -- packages/db/test/seed/search-demo.sql
npm run db:migrate -- --database-url postgres://localhost:5432/lanka_test
npm run dev:api
```

```bash
curl --get localhost:3000/search --data-urlencode "q=frontend developer" --data-urlencode "city=Київ"
```

Лог API йде у stdout одним потоком: запити, відповіді зі статусом і часом, SQL кожного запиту до бази.

Якщо порт 5432 зайнятий, підніми Postgres на іншому й передай адресу скриптам:

```bash
POSTGRES_PORT=5433 docker compose up -d --wait
export DATABASE_URL=postgres://localhost:5433/lanka_test
```

`npm run db:migrate` читає адресу з `--database-url`, а за його відсутності з `DATABASE_URL`.

## LN-207 на цій гілці

Рішення й кейси лежать у `docs/ln-207/`. Історія комітів іде кроками процесу: специфікація, по одному коміту на кейс із червоним прогоном у тілі, міграція 0042 і звірка з кодом, виправлення за рев'ю.

Прогін міграції, як у сесії кейса:

```bash
npm run db:reset:test
npm run db:seed:test -- packages/db/test/seed/dedup-cases.sql
npm run db:migrate -- --database-url postgres://localhost:5432/lanka_test
npx tsx packages/db/scripts/compare-canonical.ts --database-url postgres://localhost:5432/lanka_test
```

Гілка відтворює кейс разом із його прогалинами. Це не еталонне рішення.

## Що лише описано

Копії staging у репозиторії немає: `migration-dry-run` запускає людина в CI, і для нього потрібен секрет `STAGING_COPY_URL`. Для Sonar є лише конфігурація й крок у CI, сервера немає.
