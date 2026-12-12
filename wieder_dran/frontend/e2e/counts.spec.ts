import { expect, test } from "@playwright/test";
import { authenticate } from "./auth";

test.use({ serviceWorkers: "block" });

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Übersicht zählt hoch und runter (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await authenticate(page);
    const snapshot = await (await page.request.get("/api/snapshot")).json();
    let count = 1;
    await page.route("**/api/snapshot", (route) =>
      route.fulfill({
        json: {
          ...snapshot,
          tasks: ["overdue", "today", "upcoming"].flatMap((status, group) =>
            Array.from({ length: count }, (_, index) => ({
              id: group * 100 + index,
              title: `Zähler ${group} ${index}`,
              notes: "",
              status,
              days_until: [-1, 0, 2][group],
              due_date: snapshot.today,
              rule: {
                kind: "completion",
                interval: 1,
                unit: "week",
                anchor: snapshot.today,
              },
              priority: "normal",
              paused: false,
              archived: false,
              completed_today: false,
            })),
          ),
        },
      }),
    );
    await page.goto("/");
    const counters = page.locator(".summary-card .animated-count > span");
    await expect(counters).toHaveText(["1", "1", "1"]);
    for (const target of [6, 2]) {
      const samples = await page.evaluate(() => {
        const counter = document.querySelector(
          ".summary-card.today .animated-count",
        )!;
        const values: string[] = [];
        const observer = new MutationObserver(() =>
          values.push(counter.textContent || ""),
        );
        observer.observe(counter, {
          childList: true,
          subtree: true,
          characterData: true,
        });
        const result = { values, observer };
        (window as unknown as { countProbe: typeof result }).countProbe =
          result;
        return counter.textContent;
      });
      count = target;
      await page
        .getByRole("button", { name: "Aufgaben aktualisieren", exact: true })
        .click();
      await expect(counters).toHaveText(Array(3).fill(String(target)));
      const changes = await page.evaluate(() => {
        const probe = (
          window as unknown as {
            countProbe: { values: string[]; observer: MutationObserver };
          }
        ).countProbe;
        probe.observer.disconnect();
        return probe.values.map(Number);
      });
      if (reducedMotion === "reduce") {
        expect(changes.every((value) => value === target)).toBeTruthy();
      } else {
        expect(
          changes.some(
            (value) =>
              value > Math.min(Number(samples), target) &&
              value < Math.max(Number(samples), target),
          ),
        ).toBeTruthy();
      }
    }
  });
}
