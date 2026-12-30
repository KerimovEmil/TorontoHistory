import { loadCoreDatasets } from "./dataLoader.js";
import { initMapExplorer } from "./mapExplorer.js";

async function bootstrap() {
  try {
    const datasets = await loadCoreDatasets();
    const countEl = document.getElementById("hero-source-count");
    if (countEl) {
      countEl.innerHTML = `${datasets.registry.sources.length} <span class="metric-unit">CI-enforced</span>`;
    }

    const mapController = initMapExplorer(datasets);

    // Handle deep links from maps.html (?overlay=<map_id>) or events.html (?lat=...&lon=...&year=...&label=...)
    const params = new URLSearchParams(window.location.search);
    const overlayId = params.get("overlay");
    if (overlayId) {
      const targetMap = datasets.mapsCatalog.maps.find((m) => m.id === overlayId);
      if (targetMap) {
        mapController.projectArchivalMap(targetMap);
      }
    } else if (params.has("lat") && params.has("lon")) {
      const lat = Number(params.get("lat"));
      const lon = Number(params.get("lon"));
      const year = Number(params.get("year")) || 1912;
      const label = params.get("label") || "Historical Location";
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        mapController.focusEvent({
          title: label,
          start_year: year,
          date_display: String(year),
          summary: `Focused from the TorontoHistory timeline/namesakes archive (${label}).`,
          location: { lat, lon, label },
          source_ids: ["cot-archives-history"],
        });
      }
    }
  } catch (err) {
    console.error("TorontoHistory initialization error:", err);
    const eraDesc = document.getElementById("era-description");
    if (eraDesc) {
      eraDesc.textContent = `Could not load historical datasets (${err.message}). Please serve this site via HTTP/GitHub Pages.`;
    }
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
