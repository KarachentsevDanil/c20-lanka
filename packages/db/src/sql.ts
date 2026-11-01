import type { EventEmitter } from "node:events";
import pg from "pg";

// pg лишає в result.command лише перше слово («ALTER» замість «ALTER TABLE»),
// тому повний тег команди беремо з повідомлення протоколу.
export async function runSql(client: pg.Client, sql: string): Promise<string[]> {
  const { connection } = client as unknown as { connection: EventEmitter };
  const tags: string[] = [];
  const onComplete = (message: { text: string }) => tags.push(message.text);
  connection.on("commandComplete", onComplete);
  try {
    await client.query(sql);
    return tags;
  } finally {
    connection.off("commandComplete", onComplete);
  }
}
