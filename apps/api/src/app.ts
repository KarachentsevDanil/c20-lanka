import type { SearchParams, SearchRow } from "@lanka/search";
import Fastify from "fastify";

export interface AppDeps {
  search(params: SearchParams): Promise<SearchRow[]>;
}

const searchQuery = {
  type: "object",
  required: ["q", "city"],
  properties: {
    q: { type: "string", minLength: 1 },
    city: { type: "string", minLength: 1 },
    company: { type: "string" },
  },
};

export function buildApp(deps: AppDeps, opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  app.get("/health", async () => ({ status: "ok" }));
  app.get<{ Querystring: SearchParams }>(
    "/search",
    { schema: { querystring: searchQuery } },
    (req) => deps.search(req.query),
  );
  return app;
}
