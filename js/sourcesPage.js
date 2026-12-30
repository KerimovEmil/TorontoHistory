import { fetchJSON } from "./dataLoader.js";

const TYPE_LABELS = {
  all: "All Sources",
  official_government_open_data: "Government Open Data",
  peer_reviewed_hgis: "Peer-Reviewed HGIS",
  official_census: "Official Census",
  archival_map: "Archival Maps",
  indigenous_nation_record: "Indigenous & Treaties",
  municipal_archive: "Municipal Archives",
  primary_document_compilation: "Primary Documents",
  academic_reference: "Academic Reference",
};

async function initSourcesPage() {
  const registry = await fetchJSON("sources/registry.json");
  const sources = registry.sources;

  const openCount = sources.filter((s) => s.commercial_use_allowed).length;
  const ncCount = sources.length - openCount;
  document.getElementById("metric-total-sources").innerHTML = `${sources.length} <span class="metric-unit">entries</span>`;
  document.getElementById("metric-open-sources").innerHTML = `${openCount} <span class="metric-unit">datasets</span>`;
  document.getElementById("metric-nc-sources").innerHTML = `${ncCount} <span class="metric-unit">flagged NC</span>`;

  const filterBar = document.getElementById("sources-filter-bar");
  const searchInput = document.getElementById("sources-search");
  const tbody = document.getElementById("sources-tbody");

  let activeType = "all";
  let query = "";

  function render() {
    const q = query.trim().toLowerCase();
    const filtered = sources.filter((s) => {
      if (activeType !== "all" && s.source_type !== activeType) return false;
      if (!q) return true;
      const hay = `${s.id} ${s.title} ${s.authors.join(" ")} ${s.license} ${s.notes || ""}`.toLowerCase();
      return hay.includes(q);
    });

    tbody.innerHTML = filtered
      .map((s) => {
        const isNc = !s.commercial_use_allowed;
        return `
        <tr>
          <td class="source-title-cell">
            <strong>${s.title}</strong>
            <small>${s.authors.join(", ")}</small>
            ${s.notes ? `<div style="margin-top:0.25rem;font-size:0.78rem;color:var(--text-secondary);">${s.notes}</div>` : ""}
          </td>
          <td>${TYPE_LABELS[s.source_type] || s.source_type}</td>
          <td style="font-family:var(--font-mono);white-space:nowrap;">${s.year}</td>
          <td><span class="license-pill${isNc ? " nc" : ""}">${s.license}</span></td>
          <td><a href="${s.url}" target="_blank" rel="noopener">${s.persistent_id || "View Source"} &nearr;</a></td>
        </tr>`;
      })
      .join("");
  }

  filterBar.innerHTML = "";
  Object.entries(TYPE_LABELS).forEach(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pill-btn${key === "all" ? " active" : ""}`;
    b.textContent = label;
    b.addEventListener("click", () => {
      activeType = key;
      filterBar.querySelectorAll(".pill-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      render();
    });
    filterBar.appendChild(b);
  });

  searchInput.addEventListener("input", (e) => {
    query = e.target.value;
    render();
  });

  render();
}

document.addEventListener("DOMContentLoaded", () => {
  initSourcesPage().catch((err) => console.error("Sources page error:", err));
});
