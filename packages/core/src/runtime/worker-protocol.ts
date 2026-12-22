import type { BackendKind } from "../index.js";
import type { GenerateOptions, LoadProgress, ModelEntry } from "./types.js";

export type WorkerRequest =
  | {
      readonly type: "load";
      readonly requestId: string;
      readonly model: ModelEntry;
      readonly ortWasmBaseUrl?: string;
      readonly preferredBackend?: Exclude<BackendKind, "unavailable">;
    }
  | {
      readonly type: "generate";
      readonly requestId: string;
      readonly prompt: string;
      readonly options: Omit<GenerateOptions, "signal">;
    }
  | {
      readonly type: "abort";
      readonly requestId: string;
    }
  | {
      readonly type: "unload";
      readonly requestId: string;
    };

export type WorkerEvent =
  | {
      readonly type: "progress";
      readonly requestId: string;
      readonly event: LoadProgress;
    }
  | {
      readonly type: "loaded";
      readonly requestId: string;
      readonly backend: Exclude<BackendKind, "unavailable">;
      readonly loadTimeMs: number;
    }
  | {
      readonly type: "token";
      readonly requestId: string;
      readonly text: string;
      readonly index: number;
    }
  | {
      readonly type: "done";
      readonly requestId: string;
      readonly ttftMs: number | null;
      readonly tokensGenerated: number;
      readonly durationMs: number;
      readonly tokensPerSecond: number | null;
    }
  | {
      readonly type: "unloaded";
      readonly requestId: string;
    }
  | {
      readonly type: "error";
      readonly requestId: string;
      readonly message: string;
    };
