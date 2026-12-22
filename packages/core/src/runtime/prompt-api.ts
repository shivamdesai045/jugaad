import type { PromptApiStatus } from "./types.js";

interface LegacyAiNamespace {
  readonly languageModel?: {
    readonly capabilities?: () => Promise<{ readonly available?: string }>;
  };
}

interface LanguageModelGlobal {
  readonly availability?: () => Promise<string>;
}

/**
 * Feature-detect only for Chrome's built-in Prompt API.
 * Never downloads weights or initiates inference.
 */
export async function detectChromePromptApi(
  target: Record<string, unknown> = globalThis as Record<string, unknown>,
): Promise<PromptApiStatus> {
  const lm = target["LanguageModel"] as LanguageModelGlobal | undefined;
  if (lm && typeof lm.availability === "function") {
    try {
      const availability = await lm.availability();
      return {
        available: availability === "available" || availability === "readily",
        apiSurface: "LanguageModel",
        availability,
        reason: `globalThis.LanguageModel reported "${availability}".`,
      };
    } catch (err) {
      return {
        available: false,
        apiSurface: "LanguageModel",
        availability: null,
        reason: `LanguageModel.availability() failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const ai = target["ai"] as LegacyAiNamespace | undefined;
  if (ai?.languageModel && typeof ai.languageModel.capabilities === "function") {
    try {
      const caps = await ai.languageModel.capabilities();
      const availability = caps?.available ?? "unknown";
      return {
        available: availability === "readily" || availability === "available",
        apiSurface: "ai.languageModel",
        availability,
        reason: `globalThis.ai.languageModel reported "${availability}".`,
      };
    } catch (err) {
      return {
        available: false,
        apiSurface: "ai.languageModel",
        availability: null,
        reason: `ai.languageModel.capabilities() failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    available: false,
    apiSurface: "none",
    availability: null,
    reason: "Chrome Prompt API is not exposed in this browser.",
  };
}
