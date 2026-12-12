import { expect, type BrowserContext, type Page } from "@playwright/test";

// Share a valid session within the worker instead of consuming the household's
// login-rate budget for every isolated browser context.
let session:
  | { csrf: string; cookies: Awaited<ReturnType<BrowserContext["cookies"]>> }
  | undefined;

export async function authenticate(page: Page) {
  if (!session) {
    const login = await page.request.post("/api/login", {
      data: { password: "browser-test-password-123" },
    });
    expect(login.ok()).toBeTruthy();
    session = {
      csrf: (await login.json()).csrf,
      cookies: await page.context().cookies(),
    };
  } else {
    await page.context().addCookies(session.cookies);
  }
  return { csrf: session.csrf };
}
