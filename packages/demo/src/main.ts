import { checkAvailableBackends, JUGAAD_VERSION, PIPELINE_STAGES } from "@jugaad/core";

const el = document.getElementById("core-info");
if (el) {
  const check = checkAvailableBackends();
  el.textContent = `@jugaad/core v${JUGAAD_VERSION} · stages: ${PIPELINE_STAGES.join(" → ")} · preferred backend: ${check.preferred}`;
}
