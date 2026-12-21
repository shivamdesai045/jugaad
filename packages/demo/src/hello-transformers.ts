import { checkAvailableBackends, type BackendKind } from "@jugaad/core";

const backendEl = document.getElementById("backend");
const outputEl = document.getElementById("output");
const loadBtn = document.getElementById("load-btn") as HTMLButtonElement | null;

function setStatus(backend: BackendKind | "error", details: Record<string, unknown>): void {
  if (backendEl) {
    backendEl.textContent = backend;
    backendEl.setAttribute("data-backend", backend);
  }
  if (outputEl) {
    outputEl.textContent = JSON.stringify(details, null, 2);
  }
}

async function detectWebGpuAdapter(): Promise<{ available: boolean; reason: string }> {
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<unknown | null> };
  };
  if (!nav.gpu) {
    return { available: false, reason: "navigator.gpu is not exposed in this browser." };
  }
  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return { available: false, reason: "navigator.gpu.requestAdapter() returned null." };
    }
    return { available: true, reason: "WebGPU adapter acquired." };
  } catch (err) {
    return {
      available: false,
      reason: `requestAdapter() failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function inspectRuntime(loadPackage: boolean): Promise<void> {
  const check = checkAvailableBackends();
  const gpu = await detectWebGpuAdapter();
  const selectedBackend: BackendKind = gpu.available ? "webgpu" : check.wasm ? "wasm" : "unavailable";

  const info: Record<string, unknown> = {
    engine: "@huggingface/transformers (v4)",
    selectedBackend,
    webgpu: gpu,
    wasm: { available: check.wasm, threads: check.wasmThreads },
    packageLoaded: false,
  };

  if (loadPackage) {
    if (outputEl) outputEl.textContent = "Lazy-loading @huggingface/transformers…";
    try {
      const transformers = await import("@huggingface/transformers");
      const ortCdnBase = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${__ORT_WASM_VERSION__}/dist/`;
      const wasmPaths = {
        mjs: `${ortCdnBase}ort-wasm-simd-threaded.asyncify.mjs`,
        wasm: `${ortCdnBase}ort-wasm-simd-threaded.asyncify.wasm`,
      };
      if (transformers.env.backends.onnx?.wasm) {
        transformers.env.backends.onnx.wasm.wasmPaths = wasmPaths;
      }
      info.packageLoaded = true;
      info.envVersion = transformers.env.version;
      info.ortWasmVersion = __ORT_WASM_VERSION__;
      info.wasmPaths = wasmPaths;
      info.crossOriginIsolated = globalThis.crossOriginIsolated;
      info.note =
        selectedBackend === "webgpu"
          ? "Ready to run on WebGPU (with WASM fallback loaded from pinned jsDelivr CDN)."
          : selectedBackend === "wasm"
            ? "WebGPU unavailable; Transformers.js will fall back to WASM loaded from pinned jsDelivr CDN."
            : "Neither WebGPU nor WASM available.";
    } catch (err) {
      info.error = err instanceof Error ? err.message : String(err);
      setStatus("error", info);
      return;
    }
  } else {
    info.note = "Click button above to lazy-load @huggingface/transformers.";
  }

  setStatus(selectedBackend, info);
}

void inspectRuntime(false);

loadBtn?.addEventListener("click", () => {
  void inspectRuntime(true);
});
