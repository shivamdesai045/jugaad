import { expect, test } from "@playwright/test";

test.describe("Phase 2 runtime catalog & Prompt API feature-detect", () => {
  test("models page renders all 11 verified builds across 4 tiers with no console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`${msg.text()} (${msg.location().url})`);
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/models.html");
    const rows = page.locator("#model-rows tr");
    await expect(rows).toHaveCount(11);

    for (const tier of ["tiny", "small", "medium", "strong"]) {
      expect(await page.locator(`#model-rows tr[data-tier="${tier}"]`).count()).toBeGreaterThanOrEqual(1);
    }

    await expect(page.locator("#prompt-api-status")).toHaveAttribute(
      "data-available",
      /^(true|false)$/,
    );
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("models page renders cleanly under slow 3G throttling", async ({ context, page }) => {
    const client = await context.newCDPSession(page);
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (500 * 1024) / 8,
      uploadThroughput: (500 * 1024) / 8,
      latency: 400,
    });
    await page.goto("/models.html", { timeout: 20_000 });
    await expect(page.locator("#model-rows tr")).toHaveCount(11);
  });
});
