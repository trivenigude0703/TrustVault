import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
  webServer: process.env.PW_USE_EXTERNAL_SERVER
    ? undefined
    : {
        command: "node node_modules/next/dist/bin/next start -p 3100 -H 127.0.0.1",
        url: "http://127.0.0.1:3100/api/health",
        reuseExistingServer: false,
        timeout: 60000,
        env: {
          TRUSTVAULT_ALLOW_LOCAL_PG: "true",
          AUDIT_HMAC_SECRET: "trustvault-playwright-e2e-hmac-secret-32chars",
          TRUSTVAULT_LOCAL_DB_DIR: ".trustvault-local-data/e2e-pg",
          TRUSTVAULT_LOCAL_STORAGE_DIR: ".trustvault-local-storage/e2e",
          NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
          MAX_UPLOAD_SIZE_BYTES: "10485760",
        },
      },
});
