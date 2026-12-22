import { detectChromePromptApi, getModelCatalog } from "@jugaad/core";

const metaEl = document.getElementById("catalog-meta");
const rowsEl = document.getElementById("model-rows");
const promptApiEl = document.getElementById("prompt-api-status");

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

const catalog = getModelCatalog();
if (metaEl) {
  metaEl.textContent = `${catalog.models.length} verified builds · verified ${catalog.verifiedAt}. Gemma 3 270M IT has no prebuilt WebLLM build in @mlc-ai/web-llm@0.2.89, so it is Transformers.js only.`;
}

if (rowsEl) {
  for (const m of catalog.models) {
    const tr = document.createElement("tr");
    tr.setAttribute("data-model-id", m.id);
    tr.setAttribute("data-tier", m.tier);
    tr.setAttribute("data-engine", m.engine);

    const tdTier = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = m.tier;
    tdTier.appendChild(pill);

    const tdModel = document.createElement("td");
    tdModel.textContent = `${m.displayName} (${m.params})`;

    const tdEngine = document.createElement("td");
    tdEngine.textContent = m.engine;

    const tdQuant = document.createElement("td");
    tdQuant.textContent = m.quantization;

    const tdDownload = document.createElement("td");
    tdDownload.textContent = formatSize(m.downloadSizeBytes);

    const tdMem = document.createElement("td");
    tdMem.textContent = `${formatSize(m.peakMemoryBytes)} (${m.peakMemorySource === "mlc-vram-required" ? "MLC VRAM" : "est."})`;

    const tdBackends = document.createElement("td");
    tdBackends.textContent = m.backends.join(", ");

    const tdCtx = document.createElement("td");
    tdCtx.textContent = m.contextLength.toLocaleString("en-US");

    const tdLicence = document.createElement("td");
    tdLicence.textContent = m.licence;

    const tdSource = document.createElement("td");
    const link = document.createElement("a");
    link.href = m.sourceUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "HF card";
    tdSource.appendChild(link);

    tr.append(
      tdTier,
      tdModel,
      tdEngine,
      tdQuant,
      tdDownload,
      tdMem,
      tdBackends,
      tdCtx,
      tdLicence,
      tdSource,
    );
    rowsEl.appendChild(tr);
  }
}

void detectChromePromptApi().then((status) => {
  if (promptApiEl) {
    promptApiEl.textContent = status.available
      ? `available (${status.apiSurface})`
      : `unavailable — ${status.reason}`;
    promptApiEl.setAttribute("data-available", String(status.available));
  }
});
