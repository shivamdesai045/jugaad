import { runMicroBenchmark } from "./benchmark.js";
import { probeCpu, probeMemory } from "./cpu-memory.js";
import { probePlatform } from "./platform.js";
import { probeStorage } from "./storage.js";
import type {
  DeviceProfile,
  ProbeError,
  ProbeNavigatorLike,
  ProbeOptions,
} from "./types.js";
import { probeWasm } from "./wasm.js";
import { probeWebGpu } from "./webgpu.js";

const HARD_MAX_BUDGET_MS = 3000;
const DEFAULT_BUDGET_MS = 3000;
const BENCH_SAFETY_MARGIN_MS = 25;

function defaultNow(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function getDefaultNavigator(): ProbeNavigatorLike | undefined {
  try {
    return typeof navigator !== "undefined"
      ? (navigator as unknown as ProbeNavigatorLike)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Probes device capabilities, browser/OS buckets, WebGPU limits, WASM SIMD/threads,
 * storage quota, and a bounded 200-300 ms micro-benchmark.
 *
 * - Every field carries a confidence label: `"exact" | "coarse" | "unknown"`.
 * - Enforces a hard 3 s timeout budget.
 * - Never throws; returns partial results with `meta.timedOut`, `meta.partial`,
 *   and `meta.errors` if any probe fails or times out.
 * - Privacy-preserving: never calls `getHighEntropyValues()` and discards raw GPU strings.
 */
export async function probe(options: ProbeOptions = {}): Promise<DeviceProfile> {
  const now = options.now ?? defaultNow;
  const start = now();
  const rawBudget = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const budgetMs =
    typeof rawBudget === "number" && Number.isFinite(rawBudget) && rawBudget > 0
      ? Math.min(HARD_MAX_BUDGET_MS, rawBudget)
      : DEFAULT_BUDGET_MS;
  const deadline = start + budgetMs;

  const errors: ProbeError[] = [];
  let timedOut = false;

  const runWithTimeout = async <T>(
    promise: Promise<T>,
    _label: string,
  ): Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean }> => {
    const remaining = deadline - now();
    if (remaining <= 0) {
      timedOut = true;
      return { ok: false, timedOut: true };
    }

    return new Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean }>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          timedOut = true;
          resolve({ ok: false, timedOut: true });
        }
      }, remaining);

      promise.then(
        (value) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ ok: true, value });
          }
        },
        (err: unknown) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            errors.push({
              stage: _label.startsWith("gpu") ? "webgpu" : "storage",
              message: err instanceof Error ? err.message : String(err),
            });
            resolve({ ok: false, timedOut: false });
          }
        },
      );
    });
  };

  const nav = options.navigator ?? getDefaultNavigator();

  const cpu = probeCpu(nav, errors);
  const memory = probeMemory(nav, errors);
  const wasm = probeWasm(options.crossOriginIsolated, errors);
  const platform = probePlatform(nav, errors);

  const [webgpu, storage] = await Promise.all([
    probeWebGpu(nav, errors, runWithTimeout),
    probeStorage(nav, errors, runWithTimeout),
  ]);

  const remainingForBench = Math.max(0, deadline - now() - BENCH_SAFETY_MARGIN_MS);
  const benchmark = runMicroBenchmark(
    options.benchmarkDurationMs,
    remainingForBench,
    now,
    errors,
    Boolean(options.skipBenchmark),
  );

  const totalDurationMs = Math.max(0, Math.round((now() - start) * 100) / 100);
  const hasUnknownCoreField =
    cpu.logicalCores.confidence === "unknown" ||
    memory.deviceMemoryGiB.confidence === "unknown" ||
    webgpu.available.confidence === "unknown" ||
    wasm.supported.confidence === "unknown" ||
    storage.freeBytes.confidence === "unknown" ||
    platform.browserFamily.confidence === "unknown";

  const partial =
    timedOut ||
    errors.length > 0 ||
    hasUnknownCoreField ||
    (!benchmark.completed && !options.skipBenchmark);

  return {
    cpu,
    memory,
    webgpu,
    wasm,
    storage,
    platform,
    benchmark,
    meta: {
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      totalDurationMs,
      budgetMs,
      timedOut,
      partial,
      errors,
    },
  };
}
