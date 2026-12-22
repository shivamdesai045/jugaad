import rawCatalog from "../../models.json" with { type: "json" };
import type { EngineId } from "../index.js";
import type { ModelCatalog, ModelEntry, ModelTier } from "./types.js";

const catalog = rawCatalog as ModelCatalog;

export const MODEL_TIERS: readonly ModelTier[] = ["tiny", "small", "medium", "strong"];

export function getModelCatalog(): ModelCatalog {
  return catalog;
}

export function listModels(filter?: {
  readonly tier?: ModelTier;
  readonly engine?: EngineId;
}): readonly ModelEntry[] {
  return catalog.models.filter((m) => {
    if (filter?.tier && m.tier !== filter.tier) return false;
    if (filter?.engine && m.engine !== filter.engine) return false;
    return true;
  });
}

export function getModelById(id: string): ModelEntry | undefined {
  return catalog.models.find((m) => m.id === id);
}
