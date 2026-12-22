/// <reference lib="webworker" />

import type { BackendKind } from "../../index.js";
import type { WorkerEvent, WorkerRequest } from "../worker-protocol.js";

interface TextGenerationPipeline {
  tokenizer?: unknown;
  dispose?: () => Promise<void>;
  (
    input: Array<{ role: string; content: string }> | string,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
}

interface TransformersModule {
  env: {
    backends?: {
      onnx?: {
        versions?: { web?: string };
        wasm?: {
          wasmPaths?: { mjs: string; wasm: string } | string;
        };
      };
    };
  };
  pipeline: (
    task: string,
    model: string,
    options?: Record<string, unknown>,
  ) => Promise<TextGenerationPipeline>;
  TextStreamer: new (
    tokenizer: unknown,
    options?: {
      skip_prompt?: boolean;
      skip_special_tokens?: boolean;
      callback_function?: (text: string) => void;
    },
  ) => unknown;
}

let activePipeline: TextGenerationPipeline | null = null;
let activeModule: TransformersModule | null = null;
let activeRequestId: string | null = null;
let aborted = false;

function post(event: WorkerEvent): void {
  self.postMessage(event);
}

async function hasWebGpuAdapter(): Promise<boolean> {
  const nav = self.navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<unknown | null> };
  };
  if (!nav?.gpu) return false;
  try {
    return (await nav.gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

async function loadModel(req: Extract<WorkerRequest, { type: "load" }>): Promise<void> {
  const start = performance.now();
  post({
    type: "progress",
    requestId: req.requestId,
    event: { phase: "init", progress: 0, message: "Lazy-loading @huggingface/transformers…" },
  });

  const mod = (await import("@huggingface/transformers")) as unknown as TransformersModule;
  activeModule = mod;

  const onnxWasm = mod.env.backends?.onnx?.wasm;
  if (onnxWasm) {
    const version = mod.env.backends?.onnx?.versions?.web;
    const base =
      req.ortWasmBaseUrl ??
      (version ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/` : undefined);
    if (base) {
      onnxWasm.wasmPaths = {
        mjs: `${base}ort-wasm-simd-threaded.asyncify.mjs`,
        wasm: `${base}ort-wasm-simd-threaded.asyncify.wasm`,
      };
    }
  }

  const wantsWebGpu =
    req.preferredBackend !== "wasm" &&
    req.model.backends.includes("webgpu") &&
    (await hasWebGpuAdapter());

  const tryDevices: Exclude<BackendKind, "unavailable">[] = wantsWebGpu
    ? ["webgpu", "wasm"]
    : ["wasm"];

  let lastErr: unknown;
  for (const device of tryDevices) {
    if (!req.model.backends.includes(device)) continue;
    try {
      post({
        type: "progress",
        requestId: req.requestId,
        event: {
          phase: "downloading",
          progress: null,
          message: `Loading ${req.model.displayName} on ${device}…`,
        },
      });

      const pipe = await mod.pipeline("text-generation", req.model.id, {
        dtype: req.model.quantization,
        device,
        progress_callback: (info: {
          status?: string;
          progress?: number;
          loaded?: number;
          total?: number;
          file?: string;
        }) => {
          const progress =
            typeof info.progress === "number" ? Math.max(0, Math.min(1, info.progress / 100)) : null;
          post({
            type: "progress",
            requestId: req.requestId,
            event: {
              phase: info.status === "ready" ? "ready" : "downloading",
              progress,
              ...(typeof info.loaded === "number" ? { loadedBytes: info.loaded } : {}),
              ...(typeof info.total === "number" ? { totalBytes: info.total } : {}),
              ...(typeof info.file === "string" ? { file: info.file } : {}),
            },
          });
        },
      });

      activePipeline = pipe;
      post({
        type: "loaded",
        requestId: req.requestId,
        backend: device,
        loadTimeMs: Math.round(performance.now() - start),
      });
      return;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? "Model load failed"));
}

async function generateText(req: Extract<WorkerRequest, { type: "generate" }>): Promise<void> {
  if (!activePipeline || !activeModule) {
    throw new Error("No Transformers.js model loaded.");
  }

  activeRequestId = req.requestId;
  aborted = false;

  const start = performance.now();
  let firstTokenTime: number | null = null;
  let tokenCount = 0;

  const streamer = new activeModule.TextStreamer(activePipeline.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text: string) => {
      if (aborted || activeRequestId !== req.requestId || !text) return;
      if (firstTokenTime === null) {
        firstTokenTime = performance.now();
      }
      post({
        type: "token",
        requestId: req.requestId,
        text,
        index: tokenCount,
      });
      tokenCount += 1;
    },
  });

  const messages: Array<{ role: string; content: string }> = [];
  if (req.options.systemPrompt) {
    messages.push({ role: "system", content: req.options.systemPrompt });
  }
  messages.push({ role: "user", content: req.prompt });

  await activePipeline(messages, {
    max_new_tokens: req.options.maxNewTokens ?? 256,
    temperature: req.options.temperature ?? 0.7,
    top_p: req.options.topP ?? 0.9,
    do_sample: (req.options.temperature ?? 0.7) > 0,
    streamer,
  });

  const durationMs = Math.max(1, performance.now() - start);
  const ttftMs = firstTokenTime === null ? null : Math.round(firstTokenTime - start);
  const decodeMs = firstTokenTime === null ? durationMs : Math.max(1, performance.now() - firstTokenTime);
  const tokensPerSecond =
    tokenCount > 0 ? Math.round((tokenCount / (decodeMs / 1000)) * 100) / 100 : null;

  activeRequestId = null;
  post({
    type: "done",
    requestId: req.requestId,
    ttftMs,
    tokensGenerated: tokenCount,
    durationMs: Math.round(durationMs),
    tokensPerSecond,
  });
}

async function unloadModel(req: Extract<WorkerRequest, { type: "unload" }>): Promise<void> {
  if (activePipeline?.dispose) {
    await activePipeline.dispose();
  }
  activePipeline = null;
  post({ type: "unloaded", requestId: req.requestId });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case "load":
        await loadModel(req);
        break;
      case "generate":
        await generateText(req);
        break;
      case "abort":
        if (activeRequestId === req.requestId) {
          aborted = true;
        }
        break;
      case "unload":
        await unloadModel(req);
        break;
    }
  } catch (err) {
    post({
      type: "error",
      requestId: req.requestId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
