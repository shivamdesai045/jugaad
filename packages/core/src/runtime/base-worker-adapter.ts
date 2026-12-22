import type { BackendKind, EngineId } from "../index.js";
import type {
  AdapterOptions,
  GenerateOptions,
  ModelEntry,
  OnProgress,
  RuntimeAdapter,
  RuntimeState,
  RuntimeStats,
  TokenChunk,
  WorkerLike,
} from "./types.js";
import type { WorkerEvent, WorkerRequest } from "./worker-protocol.js";

function nextRequestId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface PendingLoad {
  resolve: () => void;
  reject: (err: Error) => void;
  onProgress?: OnProgress | undefined;
}

interface ActiveStream {
  push: (event: WorkerEvent) => void;
}

/**
 * Shared Worker-backed RuntimeAdapter implementation.
 * Engines are lazy-loaded inside their dedicated Web Worker — zero heavy engine
 * code runs on the main thread or ships in `@jugaad/core`'s entry bundle.
 */
export abstract class BaseWorkerAdapter implements RuntimeAdapter {
  public readonly engine: EngineId;
  private readonly workerFactory: () => WorkerLike;
  private readonly ortWasmBaseUrl: string | undefined;
  private readonly preferredBackend: Exclude<BackendKind, "unavailable"> | undefined;

  private worker: WorkerLike | null = null;
  private state: RuntimeState = "idle";
  private model: ModelEntry | null = null;
  private backend: BackendKind = "unavailable";
  private loadTimeMs: number | null = null;
  private ttftMs: number | null = null;
  private tokensGenerated = 0;
  private tokensPerSecond: number | null = null;
  private lastGenerationMs: number | null = null;

  private pendingLoads = new Map<string, PendingLoad>();
  private pendingUnloads = new Map<string, { resolve: () => void; reject: (err: Error) => void }>();
  private activeStreams = new Map<string, ActiveStream>();

  protected constructor(
    engine: EngineId,
    defaultWorkerFactory: () => WorkerLike,
    options: AdapterOptions = {},
  ) {
    this.engine = engine;
    this.workerFactory = options.workerFactory ?? defaultWorkerFactory;
    this.ortWasmBaseUrl = options.ortWasmBaseUrl;
    this.preferredBackend = options.preferredBackend;
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.workerFactory();
    w.onmessage = (ev: MessageEvent<unknown>) => {
      this.handleWorkerEvent(ev.data as WorkerEvent);
    };
    w.onerror = (ev: ErrorEvent) => {
      const err = new Error(ev.message || `${this.engine} worker crashed`);
      this.failAllPending(err);
      this.state = "error";
    };
    this.worker = w;
    return w;
  }

  private failAllPending(err: Error): void {
    for (const pending of this.pendingLoads.values()) {
      pending.reject(err);
    }
    this.pendingLoads.clear();

    for (const pending of this.pendingUnloads.values()) {
      pending.reject(err);
    }
    this.pendingUnloads.clear();

    for (const stream of this.activeStreams.values()) {
      stream.push({ type: "error", requestId: "", message: err.message });
    }
    this.activeStreams.clear();
  }

  private handleWorkerEvent(event: WorkerEvent): void {
    if (!event || typeof event !== "object" || typeof event.type !== "string") return;

    switch (event.type) {
      case "progress": {
        this.pendingLoads.get(event.requestId)?.onProgress?.(event.event);
        break;
      }
      case "loaded": {
        const pending = this.pendingLoads.get(event.requestId);
        if (pending) {
          this.pendingLoads.delete(event.requestId);
          this.backend = event.backend;
          this.loadTimeMs = event.loadTimeMs;
          this.state = "ready";
          pending.resolve();
        }
        break;
      }
      case "token": {
        this.activeStreams.get(event.requestId)?.push(event);
        break;
      }
      case "done": {
        this.ttftMs = event.ttftMs;
        this.tokensGenerated = event.tokensGenerated;
        this.lastGenerationMs = event.durationMs;
        this.tokensPerSecond = event.tokensPerSecond;
        this.state = "ready";
        const stream = this.activeStreams.get(event.requestId);
        if (stream) {
          this.activeStreams.delete(event.requestId);
          stream.push(event);
        }
        break;
      }
      case "unloaded": {
        const pending = this.pendingUnloads.get(event.requestId);
        if (pending) {
          this.pendingUnloads.delete(event.requestId);
          pending.resolve();
        }
        break;
      }
      case "error": {
        const err = new Error(event.message);
        const load = this.pendingLoads.get(event.requestId);
        if (load) {
          this.pendingLoads.delete(event.requestId);
          this.state = "error";
          load.reject(err);
          return;
        }
        const unload = this.pendingUnloads.get(event.requestId);
        if (unload) {
          this.pendingUnloads.delete(event.requestId);
          unload.reject(err);
          return;
        }
        const stream = this.activeStreams.get(event.requestId);
        if (stream) {
          this.activeStreams.delete(event.requestId);
          this.state = "ready";
          stream.push(event);
        }
        break;
      }
    }
  }

  public async load(model: ModelEntry, onProgress?: OnProgress): Promise<void> {
    if (model.engine !== this.engine) {
      throw new Error(
        `Model "${model.id}" targets engine "${model.engine}", cannot load with "${this.engine}" adapter.`,
      );
    }

    const worker = this.ensureWorker();
    const requestId = nextRequestId("load");
    this.state = "loading";
    this.model = model;
    this.ttftMs = null;
    this.tokensGenerated = 0;
    this.tokensPerSecond = null;
    this.lastGenerationMs = null;

    const req: WorkerRequest = {
      type: "load",
      requestId,
      model,
      ...(this.ortWasmBaseUrl !== undefined ? { ortWasmBaseUrl: this.ortWasmBaseUrl } : {}),
      ...(this.preferredBackend !== undefined ? { preferredBackend: this.preferredBackend } : {}),
    };

    await new Promise<void>((resolve, reject) => {
      this.pendingLoads.set(requestId, { resolve, reject, onProgress });
      worker.postMessage(req);
    });
  }

  public async *generate(
    prompt: string,
    options: GenerateOptions = {},
  ): AsyncIterable<TokenChunk> {
    if (!this.worker || !this.model || this.state !== "ready") {
      throw new Error(`Cannot generate: "${this.engine}" adapter is in state "${this.state}".`);
    }

    const worker = this.worker;
    const requestId = nextRequestId("gen");
    this.state = "generating";

    const queue: WorkerEvent[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let streamError: Error | null = null;

    const notify = (): void => {
      if (wake) {
        const fn = wake;
        wake = null;
        fn();
      }
    };

    this.activeStreams.set(requestId, {
      push: (event) => {
        queue.push(event);
        notify();
      },
    });

    const onAbort = (): void => {
      const abortReq: WorkerRequest = { type: "abort", requestId };
      worker.postMessage(abortReq);
      streamError = new DOMException("Generation aborted", "AbortError");
      finished = true;
      this.activeStreams.delete(requestId);
      if (this.state === "generating") {
        this.state = "ready";
      }
      notify();
    };

    if (options.signal?.aborted) {
      this.activeStreams.delete(requestId);
      this.state = "ready";
      throw new DOMException("Generation aborted", "AbortError");
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const { signal: _signal, ...serializableOptions } = options;
    const req: WorkerRequest = {
      type: "generate",
      requestId,
      prompt,
      options: serializableOptions,
    };
    worker.postMessage(req);

    try {
      let lastIndex = -1;
      while (!finished || queue.length > 0) {
        if (queue.length === 0) {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
          continue;
        }
        const event = queue.shift();
        if (!event) continue;

        if (event.type === "token") {
          lastIndex = event.index;
          yield { text: event.text, index: event.index, done: false };
        } else if (event.type === "done") {
          finished = true;
          yield { text: "", index: lastIndex + 1, done: true };
        } else if (event.type === "error") {
          finished = true;
          throw new Error(event.message);
        }
      }
      if (streamError) {
        throw streamError;
      }
    } finally {
      options.signal?.removeEventListener("abort", onAbort);
      this.activeStreams.delete(requestId);
      if (this.state === "generating") {
        this.state = "ready";
      }
    }
  }

  public async unload(): Promise<void> {
    if (!this.worker) {
      this.resetState();
      return;
    }

    const worker = this.worker;
    const requestId = nextRequestId("unload");
    const req: WorkerRequest = { type: "unload", requestId };

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pendingUnloads.delete(requestId);
          resolve();
        }, 2_000);
        this.pendingUnloads.set(requestId, {
          resolve: () => {
            clearTimeout(timer);
            resolve();
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        worker.postMessage(req);
      });
    } finally {
      worker.terminate();
      this.worker = null;
      this.resetState();
    }
  }

  private resetState(): void {
    this.failAllPending(new Error(`${this.engine} adapter unloaded`));
    this.state = "idle";
    this.model = null;
    this.backend = "unavailable";
    this.loadTimeMs = null;
    this.ttftMs = null;
    this.tokensGenerated = 0;
    this.tokensPerSecond = null;
    this.lastGenerationMs = null;
  }

  public stats(): RuntimeStats {
    return {
      engine: this.engine,
      state: this.state,
      modelId: this.model?.id ?? null,
      backend: this.backend,
      loadTimeMs: this.loadTimeMs,
      ttftMs: this.ttftMs,
      tokensGenerated: this.tokensGenerated,
      tokensPerSecond: this.tokensPerSecond,
      lastGenerationMs: this.lastGenerationMs,
      peakMemoryEstimateBytes: this.model?.peakMemoryBytes ?? null,
    };
  }
}
