import type { BackendKind, EngineId } from "../index.js";

export type ModelTier = "tiny" | "small" | "medium" | "strong";

export type PeakMemorySource = "mlc-vram-required" | "estimated-from-weights" | "measured";

export interface ModelEntry {
  readonly id: string;
  readonly displayName: string;
  readonly family: string;
  readonly tier: ModelTier;
  readonly engine: EngineId;
  readonly params: string;
  readonly quantization: string;
  readonly downloadSizeBytes: number;
  readonly peakMemoryBytes: number;
  readonly peakMemorySource: PeakMemorySource;
  readonly backends: readonly Exclude<BackendKind, "unavailable">[];
  readonly contextLength: number;
  readonly licence: string;
  readonly sourceUrl: string;
  readonly verified: boolean;
  readonly verifiedAt: string;
}

export interface ModelCatalog {
  readonly schemaVersion: 1;
  readonly verifiedAt: string;
  readonly notes: string;
  readonly models: readonly ModelEntry[];
}

export interface LoadProgress {
  readonly phase: "init" | "downloading" | "compiling" | "ready";
  /** Progress ratio in [0, 1] when known. */
  readonly progress: number | null;
  readonly loadedBytes?: number;
  readonly totalBytes?: number;
  readonly file?: string;
  readonly message?: string;
}

export type OnProgress = (event: LoadProgress) => void;

export interface GenerateOptions {
  readonly maxNewTokens?: number;
  readonly temperature?: number;
  readonly topP?: number;
  readonly systemPrompt?: string;
  readonly signal?: AbortSignal;
}

export interface TokenChunk {
  readonly text: string;
  readonly index: number;
  readonly done: boolean;
}

export type RuntimeState = "idle" | "loading" | "ready" | "generating" | "error";

export interface RuntimeStats {
  readonly engine: EngineId;
  readonly state: RuntimeState;
  readonly modelId: string | null;
  readonly backend: BackendKind;
  readonly loadTimeMs: number | null;
  readonly ttftMs: number | null;
  readonly tokensGenerated: number;
  readonly tokensPerSecond: number | null;
  readonly lastGenerationMs: number | null;
  readonly peakMemoryEstimateBytes: number | null;
}

export interface RuntimeAdapter {
  readonly engine: EngineId;
  load(model: ModelEntry, onProgress?: OnProgress): Promise<void>;
  generate(prompt: string, options?: GenerateOptions): AsyncIterable<TokenChunk>;
  unload(): Promise<void>;
  stats(): RuntimeStats;
}

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface AdapterOptions {
  /** Override Worker instantiation (for bundlers or unit tests). */
  readonly workerFactory?: () => WorkerLike;
  /** Optional pinned jsDelivr base URL for ONNX Runtime WASM assets. */
  readonly ortWasmBaseUrl?: string;
  /** Override preferred backend when supported by the model. */
  readonly preferredBackend?: Exclude<BackendKind, "unavailable">;
}

export interface PromptApiStatus {
  readonly available: boolean;
  readonly apiSurface: "LanguageModel" | "ai.languageModel" | "none";
  readonly availability: string | null;
  readonly reason: string;
}
