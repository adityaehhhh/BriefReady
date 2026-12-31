import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch:
    process.env.TEST_SUPABASE === "1" ? "**/*.spec.ts" : "**/ui.spec.ts",
  workers: 1,
  webServer: {
    command:
      (process.env.TEST_SUPABASE === "1"
        ? "node -r ./tests/gateway.cjs"
        : "node") +
      " node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3421",
    url: "http://127.0.0.1:3421",
    reuseExistingServer: false,
  },
});
