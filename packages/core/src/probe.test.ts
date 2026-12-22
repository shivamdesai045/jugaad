import { describe, expect, it, vi } from "vitest";
import { DEVICE_FIXTURES } from "./probe/fixtures.js";
import { probe } from "./probe/probe.js";
import type { ProbeNavigatorLike } from "./probe/types.js";

function assertValidConfidence(value: string): void {
  expect(["exact", "coarse", "unknown"]).toContain(value);
}

describe("probe() with realistic device fixtures", () => {
  it("probes budgetAndroid fixture with coarse/exact/unknown confidence labels", async () => {
    const fx = DEVICE_FIXTURES.budgetAndroid;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.cpu.logicalCores).toMatchObject({ value: 4, confidence: "coarse" });
    expect(profile.memory.deviceMemoryGiB).toMatchObject({ value: 2, confidence: "coarse" });
    expect(profile.webgpu.apiPresent).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.webgpu.available).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.webgpu.limits.maxBufferSize.confidence).toBe("unknown");
    expect(profile.wasm.supported).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.wasm.simd.confidence).toBe("exact");
    expect(profile.wasm.threads).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.storage.freeBytes).toMatchObject({ value: 500_000_000, confidence: "coarse" });
    expect(profile.storage.persisted).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.platform.browserFamily).toMatchObject({ value: "chrome", confidence: "coarse" });
    expect(profile.platform.browserMajor).toMatchObject({ value: 130, confidence: "coarse" });
    expect(profile.platform.osFamily).toMatchObject({ value: "android", confidence: "coarse" });
    expect(profile.platform.isMobile).toMatchObject({ value: true, confidence: "coarse" });
    expect(profile.meta.timedOut).toBe(false);
    expect(profile.meta.partial).toBe(false);
    expect(profile.meta.errors).toEqual([]);
  });

  it("probes midRangeAndroid fixture with Qualcomm Adreno WebGPU limits", async () => {
    const fx = DEVICE_FIXTURES.midRangeAndroid;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.webgpu.available).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.webgpu.adapterBucket).toMatchObject({ value: "qualcomm", confidence: "coarse" });
    expect(profile.webgpu.isFallbackAdapter).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.webgpu.hasShaderF16).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.webgpu.limits.maxBufferSize).toMatchObject({
      value: 268_435_456,
      confidence: "exact",
    });
    expect(profile.webgpu.limits.maxComputeWorkgroupStorageSize).toMatchObject({
      value: 16_384,
      confidence: "exact",
    });
    expect(profile.meta.partial).toBe(false);
  });

  it("probes flagshipIosSafari fixture (no deviceMemory -> unknown & partial)", async () => {
    const fx = DEVICE_FIXTURES.flagshipIosSafari;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.memory.deviceMemoryGiB).toMatchObject({ value: null, confidence: "unknown" });
    expect(profile.webgpu.adapterBucket).toMatchObject({ value: "apple", confidence: "coarse" });
    expect(profile.wasm.threads).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.platform.browserFamily).toMatchObject({ value: "safari", confidence: "coarse" });
    expect(profile.platform.browserMajor).toMatchObject({ value: 18, confidence: "coarse" });
    expect(profile.platform.osFamily).toMatchObject({ value: "ios", confidence: "coarse" });
    expect(profile.meta.partial).toBe(true);
    expect(profile.meta.errors).toEqual([]);
  });

  it("probes laptopNoWebGpu fixture honestly", async () => {
    const fx = DEVICE_FIXTURES.laptopNoWebGpu;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.webgpu.available).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.platform.browserFamily).toMatchObject({ value: "firefox", confidence: "coarse" });
    expect(profile.platform.osFamily).toMatchObject({ value: "linux", confidence: "coarse" });
    expect(profile.platform.isMobile).toMatchObject({ value: false, confidence: "coarse" });
    expect(profile.memory.deviceMemoryGiB.confidence).toBe("unknown");
    expect(profile.meta.partial).toBe(true);
  });

  it("probes desktopWebGpu fixture with persisted storage and NVIDIA bucket", async () => {
    const fx = DEVICE_FIXTURES.desktopWebGpu;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.webgpu.adapterBucket).toMatchObject({ value: "nvidia", confidence: "coarse" });
    expect(profile.storage.persisted).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.storage.freeBytes.value).toBe(48_000_000_000);
    expect(profile.platform.osFamily).toMatchObject({ value: "windows", confidence: "coarse" });
    expect(profile.meta.partial).toBe(false);
  });

  it("never throws on safariPrivateMode fixture where storage rejects", async () => {
    const fx = DEVICE_FIXTURES.safariPrivateMode;
    if (!fx) throw new Error("Missing fixture");
    const profile = await probe({
      navigator: fx.navigator,
      crossOriginIsolated: fx.crossOriginIsolated,
      skipBenchmark: true,
    });

    expect(profile.webgpu.apiPresent).toMatchObject({ value: true, confidence: "exact" });
    expect(profile.webgpu.available).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.storage.freeBytes).toMatchObject({ value: null, confidence: "unknown" });
    expect(profile.storage.persisted).toMatchObject({ value: null, confidence: "unknown" });
    expect(profile.meta.partial).toBe(true);
    expect(profile.meta.errors.length).toBeGreaterThanOrEqual(1);
    expect(profile.meta.timedOut).toBe(false);
  });
});

describe("probe() resilience, budget, privacy, and micro-benchmark", () => {
  it("clamps budgetMs to hard 3000 ms maximum", async () => {
    const profile = await probe({
      navigator: {},
      budgetMs: 99_999,
      skipBenchmark: true,
    });
    expect(profile.meta.budgetMs).toBe(3000);
  });

  it("returns partial results when async probes hang past budget", async () => {
    const neverResolving = new Promise<never>(() => undefined);
    const hangingNav: ProbeNavigatorLike = {
      hardwareConcurrency: 4,
      deviceMemory: 4,
      userAgent: "Mozilla/5.0 (Linux; Android 13) Chrome/131.0.0.0 Mobile Safari/537.36",
      gpu: {
        requestAdapter: () => neverResolving,
      },
      storage: {
        estimate: () => neverResolving,
        persisted: () => neverResolving,
      },
    };

    const start = performance.now();
    const profile = await probe({
      navigator: hangingNav,
      crossOriginIsolated: true,
      budgetMs: 120,
    });
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(1000);
    expect(profile.meta.timedOut).toBe(true);
    expect(profile.meta.partial).toBe(true);
    expect(profile.cpu.logicalCores.value).toBe(4);
    expect(profile.webgpu.available.confidence).toBe("unknown");
    expect(profile.storage.freeBytes.confidence).toBe("unknown");
    expect(profile.benchmark.completed).toBe(false);
    expect(profile.meta.errors.some((e) => e.timedOut)).toBe(true);
  });

  it("never throws when navigator getters throw synchronously", async () => {
    const hostileNav = {
      get hardwareConcurrency(): number {
        throw new Error("blocked cpu");
      },
      get deviceMemory(): number {
        throw new Error("blocked mem");
      },
      get userAgent(): string {
        throw new Error("blocked ua");
      },
      get gpu(): ProbeNavigatorLike["gpu"] {
        throw new Error("blocked gpu");
      },
      get storage(): ProbeNavigatorLike["storage"] {
        throw new Error("blocked storage");
      },
    } as unknown as ProbeNavigatorLike;

    const profile = await probe({ navigator: hostileNav, skipBenchmark: true });
    expect(profile.cpu.logicalCores.confidence).toBe("unknown");
    expect(profile.memory.deviceMemoryGiB.confidence).toBe("unknown");
    expect(profile.webgpu.apiPresent.confidence).toBe("unknown");
    expect(profile.storage.freeBytes.confidence).toBe("unknown");
    expect(profile.platform.browserFamily.confidence).toBe("unknown");
    expect(profile.meta.partial).toBe(true);
    expect(profile.meta.errors.length).toBeGreaterThanOrEqual(4);
  });

  it("discards raw GPU description strings and never calls getHighEntropyValues", async () => {
    const getHighEntropyValues = vi.fn(async () => ({ model: "SecretPhone 9000" }));
    const rawSecret = "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Super Secret Serial #12345)";
    const nav = {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      userAgentData: {
        brands: [{ brand: "Google Chrome", version: "136" }],
        mobile: false,
        platform: "Windows",
        getHighEntropyValues,
      },
      gpu: {
        requestAdapter: async () => ({
          limits: { maxBufferSize: 1024 },
          requestAdapterInfo: async () => ({
            vendor: "nvidia",
            description: rawSecret,
          }),
        }),
      },
    } as unknown as ProbeNavigatorLike;

    const profile = await probe({ navigator: nav, skipBenchmark: true });
    expect(getHighEntropyValues).not.toHaveBeenCalled();
    expect(profile.webgpu.adapterBucket).toMatchObject({ value: "nvidia", confidence: "coarse" });
    expect(JSON.stringify(profile)).not.toContain("Secret Serial");
    expect(JSON.stringify(profile)).not.toContain("4090");
    assertValidConfidence(profile.webgpu.adapterBucket.confidence);
  });

  it("runs micro-benchmark within the 200-300 ms target window", async () => {
    const profile = await probe({
      navigator: DEVICE_FIXTURES.budgetAndroid?.navigator ?? {},
      crossOriginIsolated: true,
      benchmarkDurationMs: 220,
    });

    expect(profile.benchmark.completed).toBe(true);
    expect(profile.benchmark.durationMs.confidence).toBe("exact");
    expect(profile.benchmark.durationMs.value).toBeGreaterThanOrEqual(180);
    expect(profile.benchmark.durationMs.value).toBeLessThan(600);
    expect(profile.benchmark.mflops.value).toBeGreaterThan(0);
    expect(profile.benchmark.memoryBandwidthGBps.value).toBeGreaterThan(0);
    expect(profile.benchmark.completedIterations.value).toBeGreaterThan(0);
    expect(profile.meta.totalDurationMs).toBeLessThan(3000);
  });

  it("reports threads false when crossOriginIsolated is false", async () => {
    const profile = await probe({
      navigator: {},
      crossOriginIsolated: false,
      skipBenchmark: true,
    });
    expect(profile.wasm.crossOriginIsolated).toMatchObject({ value: false, confidence: "exact" });
    expect(profile.wasm.threads).toMatchObject({ value: false, confidence: "exact" });
  });
});
