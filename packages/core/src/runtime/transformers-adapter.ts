import { BaseWorkerAdapter } from "./base-worker-adapter.js";
import type { AdapterOptions, WorkerLike } from "./types.js";

function createDefaultTransformersWorker(): WorkerLike {
  return new Worker(new URL("./transformers.worker.mjs", import.meta.url), {
    type: "module",
  }) as unknown as WorkerLike;
}

/**
 * Worker-backed RuntimeAdapter for Transformers.js v4 (WebGPU with WASM fallback).
 */
export class TransformersAdapter extends BaseWorkerAdapter {
  public constructor(options: AdapterOptions = {}) {
    super("transformers", createDefaultTransformersWorker, options);
  }
}
