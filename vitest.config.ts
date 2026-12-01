import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {"server-only": new URL("./lib/testing/server-only.ts",import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/,"$1")},
  },
  test: {
    include: ["**/*.test.{ts,tsx}"],
    environment: "node",
    // Bound simultaneous PDF/PGlite imports so the existing five-second tests remain reliable.
    maxWorkers: process.env.CI ? 2 : 4,
    env: {VERCEL_ENV:"production"},
  },
});
