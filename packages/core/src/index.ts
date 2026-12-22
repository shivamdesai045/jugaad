export const JUGAAD_VERSION = "0.2.0";

export const PIPELINE_STAGES = ["probe", "decide", "load", "run", "learn"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export type EngineId = "transformers" | "webllm";
export type BackendKind = "webgpu" | "wasm" | "unavailable";

export interface BackendCheck {
  readonly webgpu: boolean;
  readonly wasm: boolean;
  readonly wasmThreads: boolean;
  readonly preferred: BackendKind;
  readonly reason: string;
}

/**
 * Lightweight synchronous backend capability check.
 * For full device profiling with confidence labels, limits, storage, and
 * micro-benchmark, use `probe()`.
 */
export function checkAvailableBackends(nav?: Partial<Navigator>): BackendCheck {
  const targetNav = nav ?? (typeof navigator !== "undefined" ? navigator : undefined);
  const webgpu = Boolean(targetNav && "gpu" in targetNav && targetNav.gpu != null);
  const wasm = typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
  const isolated =
    typeof globalThis.crossOriginIsolated === "boolean"
      ? globalThis.crossOriginIsolated
      : false;
  const wasmThreads = wasm && typeof SharedArrayBuffer !== "undefined" && isolated;

  if (webgpu) {
    return {
      webgpu,
      wasm,
      wasmThreads,
      preferred: "webgpu",
      reason: "navigator.gpu is present; adapter availability must be verified via requestAdapter().",
    };
  }
  if (wasm) {
    return {
      webgpu,
      wasm,
      wasmThreads,
      preferred: "wasm",
      reason: "navigator.gpu is unavailable; falling back to WebAssembly.",
    };
  }
  return {
    webgpu,
    wasm,
    wasmThreads,
    preferred: "unavailable",
    reason: "Neither WebGPU nor WebAssembly is available in this runtime.",
  };
}

export { probe } from "./probe/probe.js";
export type {
  BrowserFamily,
  Confidence,
  DeviceProfile,
  GpuBucket,
  MicroBenchmarkProfile,
  MinimalGpuAdapter,
  MinimalGpuAdapterInfo,
  MinimalUserAgentBrand,
  MinimalUserAgentData,
  OsFamily,
  PlatformProfile,
  ProbeError,
  ProbeField,
  ProbeMeta,
  ProbeNavigatorLike,
  ProbeOptions,
  StorageProfile,
  WasmProfile,
  WebGpuLimitsProfile,
  WebGpuProfile,
} from "./probe/types.js";

export { getModelById, getModelCatalog, listModels, MODEL_TIERS } from "./runtime/catalog.js";
export { detectChromePromptApi } from "./runtime/prompt-api.js";
export { BaseWorkerAdapter } from "./runtime/base-worker-adapter.js";
export { TransformersAdapter } from "./runtime/transformers-adapter.js";
export { WebLLMAdapter } from "./runtime/webllm-adapter.js";
export type {
  AdapterOptions,
  GenerateOptions,
  LoadProgress,
  ModelCatalog,
  ModelEntry,
  ModelTier,
  OnProgress,
  PeakMemorySource,
  PromptApiStatus,
  RuntimeAdapter,
  RuntimeState,
  RuntimeStats,
  TokenChunk,
  WorkerLike,
} from "./runtime/types.js";
