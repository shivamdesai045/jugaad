export type Confidence = "exact" | "coarse" | "unknown";

export interface ProbeField<T> {
  readonly value: T | null;
  readonly confidence: Confidence;
  readonly note?: string;
}

export type GpuBucket =
  | "apple"
  | "qualcomm"
  | "arm"
  | "intel"
  | "amd"
  | "nvidia"
  | "swiftshader"
  | "other"
  | "unknown";

export type BrowserFamily =
  | "chrome"
  | "edge"
  | "firefox"
  | "safari"
  | "samsung"
  | "opera"
  | "other"
  | "unknown";

export type OsFamily =
  | "android"
  | "ios"
  | "windows"
  | "macos"
  | "linux"
  | "chromeos"
  | "other"
  | "unknown";

export interface WebGpuLimitsProfile {
  readonly maxBufferSize: ProbeField<number>;
  readonly maxStorageBufferBindingSize: ProbeField<number>;
  readonly maxComputeWorkgroupStorageSize: ProbeField<number>;
  readonly maxComputeInvocationsPerWorkgroup: ProbeField<number>;
  readonly maxComputeWorkgroupsPerDimension: ProbeField<number>;
  readonly maxTextureDimension2D: ProbeField<number>;
  readonly maxBindGroups: ProbeField<number>;
}

export interface WebGpuProfile {
  readonly apiPresent: ProbeField<boolean>;
  readonly available: ProbeField<boolean>;
  readonly adapterBucket: ProbeField<GpuBucket>;
  readonly isFallbackAdapter: ProbeField<boolean>;
  readonly hasShaderF16: ProbeField<boolean>;
  readonly limits: WebGpuLimitsProfile;
}

export interface WasmProfile {
  readonly supported: ProbeField<boolean>;
  readonly simd: ProbeField<boolean>;
  readonly relaxedSimd: ProbeField<boolean>;
  readonly threads: ProbeField<boolean>;
  readonly crossOriginIsolated: ProbeField<boolean>;
}

export interface StorageProfile {
  readonly quotaBytes: ProbeField<number>;
  readonly usageBytes: ProbeField<number>;
  readonly freeBytes: ProbeField<number>;
  readonly persisted: ProbeField<boolean>;
}

export interface PlatformProfile {
  readonly browserFamily: ProbeField<BrowserFamily>;
  readonly browserMajor: ProbeField<number>;
  readonly osFamily: ProbeField<OsFamily>;
  readonly isMobile: ProbeField<boolean>;
}

export interface MicroBenchmarkProfile {
  readonly completed: boolean;
  readonly skippedReason?: string;
  readonly durationMs: ProbeField<number>;
  readonly mflops: ProbeField<number>;
  readonly memoryBandwidthGBps: ProbeField<number>;
  readonly completedIterations: ProbeField<number>;
}

export interface ProbeError {
  readonly stage: "cpu" | "memory" | "webgpu" | "wasm" | "storage" | "platform" | "benchmark";
  readonly message: string;
  readonly timedOut?: boolean;
}

export interface ProbeMeta {
  readonly schemaVersion: 1;
  readonly timestamp: string;
  readonly totalDurationMs: number;
  readonly budgetMs: number;
  readonly timedOut: boolean;
  readonly partial: boolean;
  readonly errors: readonly ProbeError[];
}

export interface DeviceProfile {
  readonly cpu: {
    readonly logicalCores: ProbeField<number>;
  };
  readonly memory: {
    readonly deviceMemoryGiB: ProbeField<number>;
  };
  readonly webgpu: WebGpuProfile;
  readonly wasm: WasmProfile;
  readonly storage: StorageProfile;
  readonly platform: PlatformProfile;
  readonly benchmark: MicroBenchmarkProfile;
  readonly meta: ProbeMeta;
}

export interface MinimalGpuAdapterInfo {
  readonly vendor?: string;
  readonly architecture?: string;
  readonly description?: string;
  readonly isFallbackAdapter?: boolean;
}

export interface MinimalGpuAdapter {
  readonly limits?: Readonly<Record<string, number>>;
  readonly features?: { readonly has: (name: string) => boolean };
  readonly isFallbackAdapter?: boolean;
  readonly info?: MinimalGpuAdapterInfo;
  readonly requestAdapterInfo?: () => Promise<MinimalGpuAdapterInfo>;
}

export interface MinimalUserAgentBrand {
  readonly brand: string;
  readonly version: string;
}

export interface MinimalUserAgentData {
  readonly brands?: readonly MinimalUserAgentBrand[];
  readonly mobile?: boolean;
  readonly platform?: string;
}

export interface ProbeNavigatorLike {
  readonly hardwareConcurrency?: number;
  readonly deviceMemory?: number;
  readonly userAgent?: string;
  readonly userAgentData?: MinimalUserAgentData;
  readonly gpu?: {
    readonly requestAdapter?: (options?: {
      powerPreference?: "low-power" | "high-performance";
    }) => Promise<MinimalGpuAdapter | null>;
  };
  readonly storage?: {
    readonly estimate?: () => Promise<{ quota?: number; usage?: number }>;
    readonly persisted?: () => Promise<boolean>;
  };
}

export interface ProbeOptions {
  /** Hard time budget in milliseconds. Defaults to 3000 ms (max 3000 ms). */
  readonly budgetMs?: number;
  /** Target micro-benchmark duration in ms (clamped to [50, 300]). Defaults to 250 ms. */
  readonly benchmarkDurationMs?: number;
  /** Skip the micro-benchmark (e.g. for ultra-fast metadata-only checks). */
  readonly skipBenchmark?: boolean;
  /** Override navigator (useful for unit tests and simulations). */
  readonly navigator?: ProbeNavigatorLike;
  /** Override globalThis.crossOriginIsolated for tests. */
  readonly crossOriginIsolated?: boolean;
  /** Override clock source for deterministic unit tests. */
  readonly now?: () => number;
}

export function unknownField<T>(note?: string): ProbeField<T> {
  return note === undefined ? { value: null, confidence: "unknown" } : { value: null, confidence: "unknown", note };
}

export function exactField<T>(value: T, note?: string): ProbeField<T> {
  return note === undefined ? { value, confidence: "exact" } : { value, confidence: "exact", note };
}

export function coarseField<T>(value: T, note?: string): ProbeField<T> {
  return note === undefined ? { value, confidence: "coarse" } : { value, confidence: "coarse", note };
}
