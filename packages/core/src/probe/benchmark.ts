import {
  coarseField,
  exactField,
  unknownField,
  type MicroBenchmarkProfile,
  type ProbeError,
} from "./types.js";

const VEC_LEN = 4096; // 16 KiB per Float32Array (fits L1/L2)
const STREAM_LEN = 262_144; // 1 MiB per array -> 2 MiB read+write sweep
const MIN_BENCH_MS = 50;
const MAX_BENCH_MS = 300;
const DEFAULT_BENCH_MS = 250;

export function runMicroBenchmark(
  requestedMs: number | undefined,
  remainingBudgetMs: number,
  now: () => number,
  errors: ProbeError[],
  skip: boolean,
): MicroBenchmarkProfile {
  if (skip) {
    return {
      completed: false,
      skippedReason: "Skipped by option",
      durationMs: unknownField("Benchmark skipped"),
      mflops: unknownField("Benchmark skipped"),
      memoryBandwidthGBps: unknownField("Benchmark skipped"),
      completedIterations: unknownField("Benchmark skipped"),
    };
  }

  const desired = Math.min(
    MAX_BENCH_MS,
    Math.max(MIN_BENCH_MS, requestedMs ?? DEFAULT_BENCH_MS),
  );
  const allowedMs = Math.min(desired, Math.max(0, remainingBudgetMs));

  if (allowedMs < MIN_BENCH_MS) {
    return {
      completed: false,
      skippedReason: "Insufficient remaining probe budget",
      durationMs: unknownField("Budget exhausted"),
      mflops: unknownField("Budget exhausted"),
      memoryBandwidthGBps: unknownField("Budget exhausted"),
      completedIterations: unknownField("Budget exhausted"),
    };
  }

  try {
    const start = now();
    const computeDeadline = start + allowedMs * 0.65;
    const totalDeadline = start + allowedMs;

    const a = new Float32Array(VEC_LEN);
    const b = new Float32Array(VEC_LEN);
    for (let i = 0; i < VEC_LEN; i += 1) {
      a[i] = (i % 97) * 0.01 + 0.5;
      b[i] = ((i * 7) % 89) * 0.01 + 0.25;
    }

    // Part 1: Float32 dot-product/FMA proxy (2 FLOPs per element).
    let acc = 0;
    let computeIterations = 0;
    while (now() < computeDeadline) {
      for (let rep = 0; rep < 32; rep += 1) {
        let sum = 0;
        for (let i = 0; i < VEC_LEN; i += 1) {
          sum += (a[i] ?? 0) * (b[i] ?? 0);
        }
        acc += sum;
        computeIterations += 1;
      }
    }
    const computeEnd = now();
    const computeMs = Math.max(1, computeEnd - start);
    const totalFlops = computeIterations * VEC_LEN * 2;
    const mflops = totalFlops / (computeMs * 1000);

    // Part 2: Memory copy/SAXPY sweep (2 MiB read+write per iteration).
    const src = new Float32Array(STREAM_LEN);
    const dst = new Float32Array(STREAM_LEN);
    src.fill(1.25);

    const bwStart = now();
    let bwIterations = 0;
    while (now() < totalDeadline) {
      for (let i = 0; i < STREAM_LEN; i += 1) {
        dst[i] = (src[i] ?? 0) * 1.0001 + 0.5;
      }
      bwIterations += 1;
    }
    const bwEnd = now();
    const bwMs = Math.max(1, bwEnd - bwStart);
    const totalBytesMoved = bwIterations * STREAM_LEN * 4 * 2; // read + write
    const bandwidthGBps = totalBytesMoved / (bwMs * 1_000_000);

    // Prevent dead-code elimination of acc / dst.
    if (acc === Number.POSITIVE_INFINITY && (dst[0] ?? 0) === -1) {
      throw new Error("unreachable");
    }

    const totalDuration = Math.max(0, bwEnd - start);
    return {
      completed: true,
      durationMs: exactField(Math.round(totalDuration * 100) / 100),
      mflops: coarseField(
        Math.round(mflops * 10) / 10,
        "Single-thread JS Float32 FMA proxy; indicative only.",
      ),
      memoryBandwidthGBps: coarseField(
        Math.round(bandwidthGBps * 100) / 100,
        "Single-thread Float32 read+write sweep over 2 MiB.",
      ),
      completedIterations: exactField(computeIterations + bwIterations),
    };
  } catch (err) {
    errors.push({
      stage: "benchmark",
      message: err instanceof Error ? err.message : String(err),
    });
    return {
      completed: false,
      skippedReason: "Benchmark threw unexpectedly",
      durationMs: unknownField("Error running benchmark"),
      mflops: unknownField(),
      memoryBandwidthGBps: unknownField(),
      completedIterations: unknownField(),
    };
  }
}
