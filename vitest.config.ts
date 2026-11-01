import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/**/*.test.ts", "packages/**/*.test.ts"],
    // Testcontainers: перший запуск тягне образ postgres:16
    hookTimeout: 120_000,
    coverage: {
      provider: "v8",
      include: ["apps/**/src/**", "packages/**/src/**"],
      reporter: ["text-summary", "lcov"],
    },
  },
});
