import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    env: { API_KEY: "test-key-0123456789abcdef", DATABASE_URL: "postgres://unused@localhost/unused" },
  },
});
