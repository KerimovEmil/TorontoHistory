import { fetchJSON } from "./dataLoader.js";
import { initDemographicsCharts } from "./chartsAndTimeline.js";

async function initPopulationPage() {
  const [population, boundaryDefs, culturalShifts] = await Promise.all([
    fetchJSON("data/demographics/population_1793_2021.json"),
    fetchJSON("data/demographics/boundary_definitions.json"),
    fetchJSON("data/demographics/cultural_shifts_1871_2021.json"),
  ]);

  initDemographicsCharts(population, culturalShifts);

  const grid = document.getElementById("boundary-defs-grid");
  grid.innerHTML = boundaryDefs.definitions
    .map(
      (d) => `
    <article class="event-card">
      <div class="event-card-top">
        <span class="event-date">${d.start_year}–${d.end_year || "Present"}</span>
        <span class="event-cat">${d.approx_area_km2 ? `${d.approx_area_km2} km²` : "Sub-municipal"}</span>
      </div>
      <h3>${d.label}</h3>
      <p>${d.notes}</p>
      <div class="event-card-footer">
        <span class="event-sources"><code>${d.id}</code></span>
        <span class="event-sources">${d.source_ids.length} source${d.source_ids.length > 1 ? "s" : ""}</span>
      </div>
    </article>`
    )
    .join("");
}

document.addEventListener("DOMContentLoaded", () => {
  initPopulationPage().catch((err) => console.error("Population page error:", err));
});
