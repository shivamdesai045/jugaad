import { probe, type DeviceProfile, type ProbeField } from "@jugaad/core";

const summaryEl = document.getElementById("summary");
const rowsEl = document.getElementById("rows");
const jsonEl = document.getElementById("json-output");
const runBtn = document.getElementById("run-btn") as HTMLButtonElement | null;

function formatBytes(val: number | null): string {
  if (val === null) return "—";
  if (val >= 1024 * 1024 * 1024) return `${(val / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  if (val >= 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(1)} MiB`;
  return `${val} B`;
}

function addRow(
  tbody: HTMLElement,
  label: string,
  field: ProbeField<unknown>,
  format?: (val: unknown) => string,
): void {
  const tr = document.createElement("tr");
  tr.setAttribute("data-field", label);
  tr.setAttribute("data-confidence", field.confidence);

  const tdLabel = document.createElement("td");
  tdLabel.textContent = label;

  const tdVal = document.createElement("td");
  tdVal.textContent =
    field.value === null ? "—" : format ? format(field.value) : String(field.value);

  const tdConf = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = `badge ${field.confidence}`;
  badge.textContent = field.confidence;
  tdConf.appendChild(badge);

  tr.append(tdLabel, tdVal, tdConf);
  tbody.appendChild(tr);
}

function render(profile: DeviceProfile): void {
  if (summaryEl) {
    summaryEl.textContent = `Done in ${profile.meta.totalDurationMs} ms · budget ${profile.meta.budgetMs} ms · timedOut=${String(profile.meta.timedOut)} · partial=${String(profile.meta.partial)}`;
    summaryEl.setAttribute("data-status", "done");
  }
  if (rowsEl) {
    rowsEl.replaceChildren();
    addRow(rowsEl, "cpu.logicalCores", profile.cpu.logicalCores);
    addRow(rowsEl, "memory.deviceMemoryGiB", profile.memory.deviceMemoryGiB);
    addRow(rowsEl, "webgpu.apiPresent", profile.webgpu.apiPresent);
    addRow(rowsEl, "webgpu.available", profile.webgpu.available);
    addRow(rowsEl, "webgpu.adapterBucket", profile.webgpu.adapterBucket);
    addRow(rowsEl, "webgpu.isFallbackAdapter", profile.webgpu.isFallbackAdapter);
    addRow(rowsEl, "webgpu.hasShaderF16", profile.webgpu.hasShaderF16);
    addRow(rowsEl, "webgpu.limits.maxBufferSize", profile.webgpu.limits.maxBufferSize, (v) =>
      formatBytes(typeof v === "number" ? v : null),
    );
    addRow(
      rowsEl,
      "webgpu.limits.maxStorageBufferBindingSize",
      profile.webgpu.limits.maxStorageBufferBindingSize,
      (v) => formatBytes(typeof v === "number" ? v : null),
    );
    addRow(rowsEl, "wasm.supported", profile.wasm.supported);
    addRow(rowsEl, "wasm.simd", profile.wasm.simd);
    addRow(rowsEl, "wasm.relaxedSimd", profile.wasm.relaxedSimd);
    addRow(rowsEl, "wasm.threads", profile.wasm.threads);
    addRow(rowsEl, "wasm.crossOriginIsolated", profile.wasm.crossOriginIsolated);
    addRow(rowsEl, "storage.quotaBytes", profile.storage.quotaBytes, (v) =>
      formatBytes(typeof v === "number" ? v : null),
    );
    addRow(rowsEl, "storage.freeBytes", profile.storage.freeBytes, (v) =>
      formatBytes(typeof v === "number" ? v : null),
    );
    addRow(rowsEl, "storage.persisted", profile.storage.persisted);
    addRow(rowsEl, "platform.browserFamily", profile.platform.browserFamily);
    addRow(rowsEl, "platform.browserMajor", profile.platform.browserMajor);
    addRow(rowsEl, "platform.osFamily", profile.platform.osFamily);
    addRow(rowsEl, "platform.isMobile", profile.platform.isMobile);
    addRow(rowsEl, "benchmark.durationMs", profile.benchmark.durationMs, (v) => `${String(v)} ms`);
    addRow(rowsEl, "benchmark.mflops", profile.benchmark.mflops);
    addRow(rowsEl, "benchmark.memoryBandwidthGBps", profile.benchmark.memoryBandwidthGBps, (v) =>
      `${String(v)} GB/s`,
    );
    addRow(rowsEl, "benchmark.completedIterations", profile.benchmark.completedIterations);
  }
  if (jsonEl) {
    jsonEl.textContent = JSON.stringify(profile, null, 2);
  }
}

async function run(): Promise<void> {
  if (summaryEl) {
    summaryEl.textContent = "Probing…";
    summaryEl.setAttribute("data-status", "running");
  }
  const profile = await probe();
  render(profile);
}

void run();
runBtn?.addEventListener("click", () => {
  void run();
});
