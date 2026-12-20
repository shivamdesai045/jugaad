import { expect, test } from "@playwright/test";

test.describe("Phase 0 smoke, offline, and throttling", () => {
  test("index page renders links and @jugaad/core info", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.getByRole("heading", { name: /Jugaad\.js/i })).toBeVisible();
    await expect(page.locator("#core-info")).toContainText("@jugaad/core v0.0.0");
    await expect(page.getByRole("link", { name: /Transformers\.js v4/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /WebLLM/i })).toBeVisible();
  });

  test("hello-transformers page detects backend and lazy-loads runtime", async ({ page }) => {
    await page.goto("/hello-transformers.html");
    const backend = page.locator("#backend");
    await expect(backend).toHaveAttribute("data-backend", /^(webgpu|wasm|unavailable)$/);
    const detected = await backend.getAttribute("data-backend");

    await page.getByRole("button", { name: /Load Transformers\.js runtime/i }).click();
    const output = page.locator("#output");
    await expect(output).toContainText('"packageLoaded": true', { timeout: 20_000 });
    await expect(output).toContainText(`"selectedBackend": "${detected}"`);
  });

  test("hello-webllm page detects backend and lazy-loads runtime", async ({ page }) => {
    await page.goto("/hello-webllm.html");
    const backend = page.locator("#backend");
    await expect(backend).toHaveAttribute("data-backend", /^(webgpu|wasm|unavailable)$/);
    const detected = await backend.getAttribute("data-backend");

    await page.getByRole("button", { name: /Load WebLLM runtime/i }).click();
    const output = page.locator("#output");
    await expect(output).toContainText('"packageLoaded": true', { timeout: 20_000 });
    await expect(output).toContainText(`"selectedBackend": "${detected}"`);
  });

  test("WebGPU adapter smoke check (skips honestly if unavailable)", async ({ page }) => {
    await page.goto("/hello-transformers.html");
    const gpuAvailable = await page.evaluate(async () => {
      const nav = navigator as Navigator & {
        gpu?: { requestAdapter: () => Promise<unknown | null> };
      };
      if (!nav.gpu) return false;
      try {
        return (await nav.gpu.requestAdapter()) !== null;
      } catch {
        return false;
      }
    });

    test.skip(
      !gpuAvailable,
      "Headless Chromium in this environment does not provide a WebGPU adapter; WASM fallback path is tested instead.",
    );
    await expect(page.locator("#backend")).toHaveAttribute("data-backend", "webgpu");
  });

  test("offline navigation fails cleanly before Phase 3 Service Worker", async ({ context, page }) => {
    await page.goto("/index.html");
    await expect(page.locator("#core-info")).toContainText("@jugaad/core");
    await context.setOffline(true);
    let navFailed = false;
    try {
      await page.goto("/hello-transformers.html", { timeout: 5_000 });
    } catch {
      navFailed = true;
    }
    expect(navFailed).toBe(true);
    await context.setOffline(false);
  });

  test("page renders and detects backend under slow 3G network throttling", async ({
    context,
    page,
  }) => {
    const client = await context.newCDPSession(page);
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (500 * 1024) / 8,
      uploadThroughput: (500 * 1024) / 8,
      latency: 400,
    });
    await page.goto("/hello-transformers.html", { timeout: 20_000 });
    await expect(page.locator("#backend")).toHaveAttribute("data-backend", /^(webgpu|wasm|unavailable)$/);
  });
});
