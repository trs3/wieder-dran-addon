import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: { baseURL: "http://127.0.0.1:8127", trace: "retain-on-failure" },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "iphone-webkit", use: { ...devices["iPhone 13"] } },
  ],
  webServer: {
    command:
      "../../.venv/bin/uvicorn backend.app.main:app --app-dir .. --host 127.0.0.1 --port 8127 --no-proxy-headers",
    url: "http://127.0.0.1:8127/api/health",
    reuseExistingServer: false,
    timeout: 15000,
    env: {
      DATABASE_PATH: `/private/tmp/wieder-dran-e2e-${Date.now()}.sqlite3`,
      APP_PASSWORD: "browser-test-password-123",
      APP_ORIGIN: "http://127.0.0.1:8127",
      COOKIE_SECURE: "false",
    },
  },
});
