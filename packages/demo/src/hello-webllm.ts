import type { BackendKind } from "@jugaad/core";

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
  const gpu = await detectWebGpuAdapter();
  const selectedBackend: BackendKind = gpu.available ? "webgpu" : "unavailable";

  const info: Record<string, unknown> = {
    engine: "@mlc-ai/web-llm",
    selectedBackend,
    webgpu: gpu,
    packageLoaded: false,
  };

  if (loadPackage) {
    if (outputEl) outputEl.textContent = "Lazy-loading @mlc-ai/web-llm…";
    try {
      const webllm = await import("@mlc-ai/web-llm");
      info.packageLoaded = true;
      info.prebuiltModelCount = webllm.prebuiltAppConfig.model_list.length;
      info.note = gpu.available
        ? "WebLLM module loaded and WebGPU adapter is ready."
        : "WebLLM module loaded, but WebGPU is unavailable on this device/browser so inference cannot run.";
    } catch (err) {
      info.error = err instanceof Error ? err.message : String(err);
      setStatus("error", info);
      return;
    }
  } else {
    info.note = "Click button above to lazy-load @mlc-ai/web-llm.";
  }

  setStatus(selectedBackend, info);
}

void inspectRuntime(false);

loadBtn?.addEventListener("click", () => {
  void inspectRuntime(true);
});
