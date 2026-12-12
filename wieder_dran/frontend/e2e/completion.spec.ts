import { expect, test } from "@playwright/test";
import { authenticate } from "./auth";

test.use({ serviceWorkers: "block" });

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Erledigung bestätigt und rückgängig gemacht (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const { csrf } = await authenticate(page);
    const snapshot = await (await page.request.get("/api/snapshot")).json();
    const task = await (
      await page.request.post("/api/tasks", {
        headers: { "X-CSRF-Token": csrf },
        data: {
          title: `Animation ${reducedMotion}`,
          rule: {
            kind: "once",
            interval: 1,
            unit: "day",
            anchor: snapshot.today,
          },
        },
      })
    ).json();
    // Isolate today's final task from other tests' household data.
    await page.route("**/api/snapshot", async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        response,
        json: {
          ...data,
          tasks: data.tasks.filter(
            (item: { id: number }) => item.id === task.id,
          ),
        },
      });
    });
    let release!: () => void;
    const confirmed = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/tasks/${task.id}/actions`, async (route) => {
      await confirmed;
      await route.continue();
    });
    await page.goto("/");
    const button = page.getByRole("button", {
      name: `${task.title} erledigen`,
      exact: true,
    });
    await button.click();
    await expect(button).toBeDisabled();
    await expect(page.locator(".is-completing")).toHaveCount(0);
    release();
    if (reducedMotion === "no-preference") {
      await expect(page.locator(".completion-success")).toBeVisible();
      await expect(page.locator(".completion-celebration")).toHaveCount(1);
    }
    await expect(page.getByRole("status")).toContainText("Erledigt!");
    await expect(page.locator("article")).toHaveCount(0);
    if (reducedMotion === "reduce") {
      await expect(page.locator(".completion-celebration")).toHaveCount(0);
      await expect(page.locator(".is-completing")).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
    await expect(button).toBeEnabled();
    // A failed save must leave the card available and never celebrate.
    await page.unroute(`**/api/tasks/${task.id}/actions`);
    await page.route(`**/api/tasks/${task.id}/actions`, (route) =>
      route.fulfill({
        status: 500,
        json: { detail: "Speichern fehlgeschlagen" },
      }),
    );
    await expect(page.locator(".completion-celebration")).toHaveCount(0);
    await button.click();
    await expect(page.getByRole("status")).toContainText(
      "Speichern fehlgeschlagen",
    );
    await expect(button).toBeEnabled();
    await expect(
      page.locator(".is-completing, .completion-celebration"),
    ).toHaveCount(0);
  });
}
