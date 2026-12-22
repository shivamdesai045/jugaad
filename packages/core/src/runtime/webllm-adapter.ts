import { BaseWorkerAdapter } from "./base-worker-adapter.js";
import type { AdapterOptions, WorkerLike } from "./types.js";

function createDefaultWebLlmWorker(): WorkerLike {
  return new Worker(new URL("./webllm.worker.mjs", import.meta.url), {
    type: "module",
  }) as unknown as WorkerLike;
}

/**
 * Worker-backed RuntimeAdapter for MLC WebLLM (WebGPU only).
 */
export class WebLLMAdapter extends BaseWorkerAdapter {
  public constructor(options: AdapterOptions = {}) {
    super("webllm", createDefaultWebLlmWorker, options);
  }
}
