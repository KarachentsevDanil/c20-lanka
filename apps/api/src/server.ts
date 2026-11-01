import { createDb, LOCAL_TEST_URL } from "@lanka/db";
import { searchVacancies } from "@lanka/search";
import { buildApp } from "./app";

const env = process.env;

// Кожен SQL-запит іде в той самий лог, що й запити до API.
const { db } = createDb(env.DATABASE_URL ?? LOCAL_TEST_URL, {
  logQuery: (query, params) => app.log.info({ sql: query, params }, "sql"),
});

const app = buildApp({ search: (params) => searchVacancies(db, params) }, { logger: true });

await app.listen({ port: Number(env.PORT ?? 3000), host: "0.0.0.0" });
