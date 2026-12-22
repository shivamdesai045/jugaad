import { expect, test } from "@playwright/test";

test.describe("Phase 0 smoke, offline, and throttling", () => {
  test("index page renders links and @jugaad/core info", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.getByRole("heading", { name: /Jugaad\.js/i })).toBeVisible();
    await expect(page.locator("#core-info")).toContainText("@jugaad/core v0.2.0");
    await expect(page.getByRole("link", { name: /Transformers\.js v4/i })).toBeVisible();
    await expect(page.locator('a[href="./hello-webllm.html"]')).toBeVisible();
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

  test("CDN ORT wasm and mjs load cleanly under COOP/COEP with no console errors", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(`${msg.text()} (${msg.location().url})`);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("/hello-transformers.html");
    await page.getByRole("button", { name: /Load Transformers\.js runtime/i }).click();
    const output = page.locator("#output");
    await expect(output).toContainText('"packageLoaded": true', { timeout: 20_000 });

    const payload = JSON.parse((await output.textContent()) ?? "{}") as {
      ortWasmVersion?: string;
      crossOriginIsolated?: boolean;
      wasmPaths?: { mjs?: string; wasm?: string };
    };

    expect(payload.crossOriginIsolated).toBe(true);
    expect(payload.ortWasmVersion).toBeTruthy();
    expect(payload.ortWasmVersion).not.toBe("latest");
    expect(payload.wasmPaths?.wasm).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@[^/]+\/dist\/ort-wasm-simd-threaded\.asyncify\.wasm$/,
    );
    expect(payload.wasmPaths?.mjs).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@[^/]+\/dist\/ort-wasm-simd-threaded\.asyncify\.mjs$/,
    );

    // Confirm both the .wasm binary and .mjs loader actually load under COEP: require-corp
    const wasmUrl = payload.wasmPaths?.wasm ?? "";
    const mjsUrl = payload.wasmPaths?.mjs ?? "";
    const result = await page.evaluate(
      async ({ wasm, mjs }) => {
        const [wasmRes, mjsRes] = await Promise.all([fetch(wasm), fetch(mjs)]);
        const wasmCorp = wasmRes.headers.get("cross-origin-resource-policy");
        const mjsCorp = mjsRes.headers.get("cross-origin-resource-policy");
        const buf = wasmRes.ok ? await wasmRes.arrayBuffer() : new ArrayBuffer(0);
        const header = Array.from(new Uint8Array(buf.slice(0, 4)));
        const mjsLen = mjsRes.ok ? (await mjsRes.text()).length : 0;
        return {
          wasmStatus: wasmRes.status,
          wasmContentType: wasmRes.headers.get("content-type"),
          wasmCorp,
          wasmBytes: buf.byteLength,
          wasmHeader: header,
          mjsStatus: mjsRes.status,
          mjsCorp,
          mjsLen,
        };
      },
      { wasm: wasmUrl, mjs: mjsUrl },
    );

    expect(result.wasmStatus).toBe(200);
    expect(result.wasmContentType).toContain("application/wasm");
    expect(result.wasmCorp).toBe("cross-origin");
    expect(result.wasmBytes).toBeGreaterThan(20 * 1024 * 1024);
    expect(result.wasmHeader).toEqual([0x00, 0x61, 0x73, 0x6d]);
    expect(result.mjsStatus).toBe(200);
    expect(result.mjsCorp).toBe("cross-origin");
    expect(result.mjsLen).toBeGreaterThan(1000);

    expect(failedResponses).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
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
