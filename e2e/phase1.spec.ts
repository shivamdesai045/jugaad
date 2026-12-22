import { expect, test } from "@playwright/test";

interface JsonProfile {
  wasm: {
    supported: { value: boolean | null; confidence: string };
    simd: { value: boolean | null; confidence: string };
    threads: { value: boolean | null; confidence: string };
    crossOriginIsolated: { value: boolean | null; confidence: string };
  };
  webgpu: {
    available: { value: boolean | null; confidence: string };
  };
  benchmark: {
    completed: boolean;
    durationMs: { value: number | null; confidence: string };
    mflops: { value: number | null; confidence: string };
    memoryBandwidthGBps: { value: number | null; confidence: string };
  };
  meta: {
    schemaVersion: number;
    budgetMs: number;
    totalDurationMs: number;
    timedOut: boolean;
  };
}

test.describe("Phase 1 probe()", () => {
  test("probe page runs within 3 s budget, emits confidence badges, and has no console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(`${msg.text()} (${msg.location().url})`);
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/probe.html");
    await expect(page.locator("#summary")).toHaveAttribute("data-status", "done", {
      timeout: 5_000,
    });

    const rows = page.locator("#rows tr");
    expect(await rows.count()).toBeGreaterThanOrEqual(20);

    const confidences = await rows.evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-confidence")),
    );
    for (const c of confidences) {
      expect(["exact", "coarse", "unknown"]).toContain(c);
    }

    const raw = await page.locator("#json-output").textContent();
    const profile = JSON.parse(raw ?? "{}") as JsonProfile;

    expect(profile.meta.schemaVersion).toBe(1);
    expect(profile.meta.budgetMs).toBeLessThanOrEqual(3000);
    expect(profile.meta.totalDurationMs).toBeLessThan(3000);
    expect(profile.wasm.supported.value).toBe(true);
    expect(profile.wasm.crossOriginIsolated.value).toBe(true);
    expect(profile.wasm.threads.value).toBe(true);
    expect(profile.benchmark.completed).toBe(true);
    expect(profile.benchmark.durationMs.value).toBeGreaterThanOrEqual(180);
    expect(profile.benchmark.mflops.value).toBeGreaterThan(0);
    expect(profile.benchmark.memoryBandwidthGBps.value).toBeGreaterThan(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("WASM-only fallback path works when navigator.gpu is absent", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "gpu", {
        value: undefined,
        configurable: true,
      });
    });

    await page.goto("/probe.html");
    await expect(page.locator("#summary")).toHaveAttribute("data-status", "done", {
      timeout: 5_000,
    });
    const profile = JSON.parse((await page.locator("#json-output").textContent()) ?? "{}") as JsonProfile;
    expect(profile.webgpu.available.value).toBe(false);
    expect(profile.wasm.supported.value).toBe(true);

    await page.goto("/hello-transformers.html");
    await expect(page.locator("#backend")).toHaveAttribute("data-backend", "wasm");
  });

  test("probe page stays responsive under slow 3G throttling", async ({ context, page }) => {
    const client = await context.newCDPSession(page);
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (500 * 1024) / 8,
      uploadThroughput: (500 * 1024) / 8,
      latency: 400,
    });
    await page.goto("/probe.html", { timeout: 20_000 });
    await expect(page.locator("#summary")).toHaveAttribute("data-status", "done", {
      timeout: 8_000,
    });
  });
});
