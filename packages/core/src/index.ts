export const JUGAAD_VERSION = "0.0.0";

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
 * Lightweight Phase 0 backend capability check.
 * Full `probe()` with confidence labels, adapter limits, storage, and
 * micro-benchmark is implemented in Phase 1.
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
