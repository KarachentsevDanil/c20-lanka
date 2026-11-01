import { applyMigrations } from "../src/migrate";
import { readArgs } from "./args";

const { databaseUrl } = readArgs();
await applyMigrations(databaseUrl, console.log);
