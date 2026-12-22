import { describe, expect, it, vi } from "vitest";
import {
  detectChromePromptApi,
  getModelById,
  getModelCatalog,
  listModels,
  MODEL_TIERS,
  TransformersAdapter,
  WebLLMAdapter,
  type LoadProgress,
  type WorkerLike,
} from "./index.js";
import type { WorkerEvent, WorkerRequest } from "./runtime/worker-protocol.js";

class MockWorker implements WorkerLike {
  public onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  public onerror: ((event: ErrorEvent) => void) | null = null;
  public readonly sent: WorkerRequest[] = [];
  public terminated = false;
  public onRequest?: (req: WorkerRequest, emit: (ev: WorkerEvent) => void) => void;

  public postMessage(message: unknown): void {
    const req = message as WorkerRequest;
    this.sent.push(req);
    this.onRequest?.(req, (ev) => {
      this.onmessage?.({ data: ev } as MessageEvent<unknown>);
    });
  }

  public terminate(): void {
    this.terminated = true;
  }
}

describe("models.json catalog", () => {
  it("contains verified entries across all 4 tiers with required metadata and licences", () => {
    const catalog = getModelCatalog();
    expect(catalog.schemaVersion).toBe(1);
    expect(catalog.models.length).toBe(11);

    for (const tier of MODEL_TIERS) {
      expect(listModels({ tier }).length).toBeGreaterThanOrEqual(1);
    }

    for (const m of catalog.models) {
      expect(m.verified).toBe(true);
      expect(m.id.length).toBeGreaterThan(0);
      expect(m.family.length).toBeGreaterThan(0);
      expect(m.params.length).toBeGreaterThan(0);
      expect(m.quantization.length).toBeGreaterThan(0);
      expect(m.downloadSizeBytes).toBeGreaterThan(0);
      expect(m.peakMemoryBytes).toBeGreaterThan(0);
      expect(m.backends.length).toBeGreaterThan(0);
      expect(m.contextLength).toBeGreaterThan(0);
      expect(m.licence.length).toBeGreaterThan(0);
      expect(m.sourceUrl).toMatch(/^https:\/\/huggingface\.co\//);
    }
  });

  it("includes Gemma 3 270M for transformers only (no prebuilt WebLLM build in 0.2.89)", () => {
    const gemma3 = getModelById("onnx-community/gemma-3-270m-it-ONNX");
    expect(gemma3).toBeDefined();
    expect(gemma3?.engine).toBe("transformers");
    expect(gemma3?.tier).toBe("tiny");
    expect(gemma3?.licence).toBe("gemma");

    const webllmGemma3 = listModels({ engine: "webllm" }).find((m) => m.family === "gemma-3");
    expect(webllmGemma3).toBeUndefined();
  });

  it("filters models cleanly by tier and engine", () => {
    expect(listModels({ engine: "transformers" }).length).toBe(6);
    expect(listModels({ engine: "webllm" }).length).toBe(5);
    expect(listModels({ tier: "strong" }).length).toBe(2);
    expect(getModelById("Qwen3-0.6B-q4f16_1-MLC")?.peakMemorySource).toBe("mlc-vram-required");
  });
});

describe("detectChromePromptApi()", () => {
  it("detects modern globalThis.LanguageModel surface", async () => {
    const status = await detectChromePromptApi({
      LanguageModel: { availability: async () => "available" },
    });
    expect(status.available).toBe(true);
    expect(status.apiSurface).toBe("LanguageModel");
    expect(status.availability).toBe("available");
  });

  it("detects legacy globalThis.ai.languageModel surface", async () => {
    const status = await detectChromePromptApi({
      ai: { languageModel: { capabilities: async () => ({ available: "readily" }) } },
    });
    expect(status.available).toBe(true);
    expect(status.apiSurface).toBe("ai.languageModel");
  });

  it("returns unavailable cleanly when absent or throwing", async () => {
    const absent = await detectChromePromptApi({});
    expect(absent.available).toBe(false);
    expect(absent.apiSurface).toBe("none");

    const failed = await detectChromePromptApi({
      LanguageModel: {
        availability: async () => {
          throw new Error("boom");
        },
      },
    });
    expect(failed.available).toBe(false);
    expect(failed.reason).toContain("boom");
  });
});

describe("RuntimeAdapter lifecycle (mock Worker)", () => {
  it("TransformersAdapter loads, reports progress, streams tokens, tracks stats, and unloads", async () => {
    const worker = new MockWorker();
    worker.onRequest = (req, emit) => {
      if (req.type === "load") {
        emit({
          type: "progress",
          requestId: req.requestId,
          event: { phase: "downloading", progress: 0.5 },
        });
        emit({
          type: "loaded",
          requestId: req.requestId,
          backend: "wasm",
          loadTimeMs: 420,
        });
      } else if (req.type === "generate") {
        emit({ type: "token", requestId: req.requestId, text: "Hello", index: 0 });
        emit({ type: "token", requestId: req.requestId, text: " world", index: 1 });
        emit({
          type: "done",
          requestId: req.requestId,
          ttftMs: 55,
          tokensGenerated: 2,
          durationMs: 120,
          tokensPerSecond: 30.77,
        });
      } else if (req.type === "unload") {
        emit({ type: "unloaded", requestId: req.requestId });
      }
    };

    const adapter = new TransformersAdapter({
      workerFactory: () => worker,
      ortWasmBaseUrl: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/",
    });
    const model = getModelById("onnx-community/SmolLM2-360M-Instruct-ONNX");
    if (!model) throw new Error("Missing model");

    const progressEvents: LoadProgress[] = [];
    await adapter.load(model, (ev) => progressEvents.push(ev));

    expect(progressEvents).toEqual([{ phase: "downloading", progress: 0.5 }]);
    expect(adapter.stats()).toMatchObject({
      engine: "transformers",
      state: "ready",
      modelId: model.id,
      backend: "wasm",
      loadTimeMs: 420,
      peakMemoryEstimateBytes: model.peakMemoryBytes,
    });

    const chunks: string[] = [];
    let sawDone = false;
    for await (const chunk of adapter.generate("Say hi")) {
      if (chunk.done) sawDone = true;
      else chunks.push(chunk.text);
    }
    expect(chunks.join("")).toBe("Hello world");
    expect(sawDone).toBe(true);
    expect(adapter.stats()).toMatchObject({
      state: "ready",
      ttftMs: 55,
      tokensGenerated: 2,
      tokensPerSecond: 30.77,
      lastGenerationMs: 120,
    });

    await adapter.unload();
    expect(worker.terminated).toBe(true);
    expect(adapter.stats()).toMatchObject({
      state: "idle",
      modelId: null,
      backend: "unavailable",
      tokensGenerated: 0,
    });
  });

  it("rejects mismatched engine models cleanly", async () => {
    const adapter = new TransformersAdapter({ workerFactory: () => new MockWorker() });
    const webllmModel = getModelById("Qwen3-0.6B-q4f16_1-MLC");
    if (!webllmModel) throw new Error("Missing model");
    await expect(adapter.load(webllmModel)).rejects.toThrow(/targets engine "webllm"/);
  });

  it("WebLLMAdapter supports AbortController cancellation and worker errors", async () => {
    const worker = new MockWorker();
    const abortSpy = vi.fn();
    worker.onRequest = (req, emit) => {
      if (req.type === "load") {
        emit({ type: "loaded", requestId: req.requestId, backend: "webgpu", loadTimeMs: 900 });
      } else if (req.type === "abort") {
        abortSpy();
      } else if (req.type === "unload") {
        emit({ type: "unloaded", requestId: req.requestId });
      }
    };

    const adapter = new WebLLMAdapter({ workerFactory: () => worker });
    const model = getModelById("SmolLM2-360M-Instruct-q4f16_1-MLC");
    if (!model) throw new Error("Missing model");

    await adapter.load(model);
    const controller = new AbortController();
    const iter = adapter.generate("Long answer", { signal: controller.signal })[Symbol.asyncIterator]();
    const nextPromise = iter.next();
    controller.abort();

    await expect(nextPromise).rejects.toThrow(/aborted/i);
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(adapter.stats().state).toBe("ready");
    await adapter.unload();
  });

  it("propagates worker load error honestly", async () => {
    const worker = new MockWorker();
    worker.onRequest = (req, emit) => {
      if (req.type === "load") {
        emit({
          type: "error",
          requestId: req.requestId,
          message: "WebLLM requires WebGPU, but no WebGPU adapter is available.",
        });
      }
    };
    const adapter = new WebLLMAdapter({ workerFactory: () => worker });
    const model = getModelById("SmolLM2-360M-Instruct-q4f16_1-MLC");
    if (!model) throw new Error("Missing model");
    await expect(adapter.load(model)).rejects.toThrow(/requires WebGPU/i);
    expect(adapter.stats().state).toBe("error");
  });
});
