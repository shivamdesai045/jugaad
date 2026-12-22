/// <reference lib="webworker" />

import type { WorkerEvent, WorkerRequest } from "../worker-protocol.js";

interface WebLlmStreamChunk {
  choices?: Array<{ delta?: { content?: string | null } }>;
}

interface WebLlmEngine {
  chat: {
    completions: {
      create: (options: Record<string, unknown>) => Promise<AsyncIterable<WebLlmStreamChunk>>;
    };
  };
  interruptGenerate?: () => void;
  unload?: () => Promise<void>;
}

interface WebLlmModule {
  CreateMLCEngine: (
    modelId: string,
    options?: {
      initProgressCallback?: (report: { progress?: number; text?: string }) => void;
    },
  ) => Promise<WebLlmEngine>;
}

let activeEngine: WebLlmEngine | null = null;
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
  if (!(await hasWebGpuAdapter())) {
    throw new Error("WebLLM requires WebGPU, but no WebGPU adapter is available in this browser.");
  }

  post({
    type: "progress",
    requestId: req.requestId,
    event: { phase: "init", progress: 0, message: "Lazy-loading @mlc-ai/web-llm…" },
  });

  const mod = (await import("@mlc-ai/web-llm")) as unknown as WebLlmModule;
  const engine = await mod.CreateMLCEngine(req.model.id, {
    initProgressCallback: (report) => {
      post({
        type: "progress",
        requestId: req.requestId,
        event: {
          phase: (report.progress ?? 0) >= 1 ? "compiling" : "downloading",
          progress: typeof report.progress === "number" ? report.progress : null,
          ...(typeof report.text === "string" ? { message: report.text } : {}),
        },
      });
    },
  });

  activeEngine = engine;
  post({
    type: "loaded",
    requestId: req.requestId,
    backend: "webgpu",
    loadTimeMs: Math.round(performance.now() - start),
  });
}

async function generateText(req: Extract<WorkerRequest, { type: "generate" }>): Promise<void> {
  if (!activeEngine) {
    throw new Error("No WebLLM model loaded.");
  }

  activeRequestId = req.requestId;
  aborted = false;

  const start = performance.now();
  let firstTokenTime: number | null = null;
  let tokenCount = 0;

  const messages: Array<{ role: string; content: string }> = [];
  if (req.options.systemPrompt) {
    messages.push({ role: "system", content: req.options.systemPrompt });
  }
  messages.push({ role: "user", content: req.prompt });

  const stream = await activeEngine.chat.completions.create({
    messages,
    stream: true,
    max_tokens: req.options.maxNewTokens ?? 256,
    temperature: req.options.temperature ?? 0.7,
    top_p: req.options.topP ?? 0.9,
  });

  for await (const chunk of stream) {
    if (aborted || activeRequestId !== req.requestId) break;
    const text = chunk.choices?.[0]?.delta?.content ?? "";
    if (!text) continue;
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
  }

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
  if (activeEngine?.unload) {
    await activeEngine.unload();
  }
  activeEngine = null;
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
          activeEngine?.interruptGenerate?.();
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
