import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      // Allow server-only BFF modules to run inside Node Vitest tests while
      // Next.js continues enforcing the real `server-only` boundary on builds.
      "server-only": path.resolve(__dirname, "test/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: [
      "lib/**/__tests__/**/*.test.ts",
      "app/**/__tests__/**/*.test.ts",
      "components/**/__tests__/**/*.test.ts",
    ],
    clearMocks: true,
    restoreMocks: true,
  },
});
