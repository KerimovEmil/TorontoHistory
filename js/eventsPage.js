import { fetchJSON } from "./dataLoader.js";

const CATEGORY_LABELS = {
  all: "All Milestones",
  people_and_namesakes: "People & Namesakes",
  indigenous_and_treaties: "Indigenous & Treaties",
  governance_and_borders: "Governance & Borders",
  demographics_and_culture: "Demographics & Culture",
  infrastructure_and_transit: "Infrastructure & Transit",
  shoreline_and_environment: "Shoreline & Environment",
  economy_and_architecture: "Economy & Architecture",
  disasters_and_turning_points: "Disasters & Turning Points",
};

const ERA_TITLES = {
  pre_1793_indigenous: "Pre-1793 · Indigenous Homelands, Portage Trails & Treaties",
  "1793_1834_town_of_york": "1793–1834 · Town of York & Early Land Grants",
  "1834_1882_early_city": "1834–1882 · Incorporation, Railways & Victorian City",
  "1883_1914_great_annexations": "1883–1914 · Yorkville Annexation & Streetcar Boom",
  "1915_1953_interwar_consolidation": "1915–1953 · Interwar Infrastructure & Harbourfront",
  "1954_1997_metro_toronto": "1954–1997 · Metropolitan Toronto Federation",
  "1998_present_amalgamated": "1998–Present · Amalgamated City of Toronto",
};

async function initEventsPage() {
  const [timelineData, namesakesData, registry] = await Promise.all([
    fetchJSON("data/timeline/events.json"),
    fetchJSON("data/timeline/namesakes.json"),
    fetchJSON("sources/registry.json"),
  ]);

  const sourceMap = new Map(registry.sources.map((s) => [s.id, s]));

  document.getElementById("metric-event-count").innerHTML = `${timelineData.events.length} <span class="metric-unit">cited</span>`;
  document.getElementById("metric-namesake-count").innerHTML = `${namesakesData.namesakes.length} <span class="metric-unit">profiles</span>`;

  const filterBar = document.getElementById("events-filter-bar");
  const container = document.getElementById("events-container");
  const searchInput = document.getElementById("events-search");
  const btnTimeline = document.getElementById("btn-view-timeline");
  const btnGrid = document.getElementById("btn-view-grid");

  let activeCat = "all";
  let viewMode = "timeline";
  let searchQuery = "";

  function mapDeepLink(loc, year) {
    if (!loc) return "index.html";
    const y = Math.max(1787, Math.min(2025, year || 1912));
    return `index.html?lat=${loc.lat}&lon=${loc.lon}&year=${y}&label=${encodeURIComponent(loc.label)}`;
  }

  function formatSourceLinks(ids = []) {
    return ids
      .map((id) => {
        const s = sourceMap.get(id);
        return s ? `<a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>` : id;
      })
      .join(" · ");
  }

  function renderEvents() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = timelineData.events.filter((ev) => {
      if (activeCat !== "all" && ev.category !== activeCat) return false;
      if (!q) return true;
      const hay = `${ev.title} ${ev.summary} ${ev.date_display} ${ev.location?.label || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      container.className = "";
      container.innerHTML = `<div class="chart-card" style="text-align:center;color:var(--text-muted);">No milestones match "${searchQuery}". Try clearing your search or category filter.</div>`;
      return;
    }

    if (viewMode === "grid") {
      container.className = "timeline-grid";
      container.innerHTML = filtered
        .map(
          (ev) => `
        <article class="event-card">
          <div class="event-card-top">
            <span class="event-date">${ev.date_display}</span>
            <span class="event-cat">${CATEGORY_LABELS[ev.category] || ev.category}</span>
          </div>
          <h3>${ev.title}</h3>
          <p>${ev.summary}</p>
          <div class="event-card-footer">
            <a href="${mapDeepLink(ev.location, ev.start_year)}" class="event-loc-btn">Locate on Map &rarr;</a>
            <span class="event-sources">${ev.source_ids.length} source${ev.source_ids.length > 1 ? "s" : ""}</span>
          </div>
        </article>`
        )
        .join("");
      return;
    }

    // Chronological Vertical Timeline View grouped by historical era
    container.className = "timeline-spine-wrap";
    const grouped = new Map();
    for (const ev of filtered) {
      const era = ev.era_id || "other";
      if (!grouped.has(era)) grouped.set(era, []);
      grouped.get(era).push(ev);
    }

    let html = "";
    for (const [eraId, items] of grouped.entries()) {
      const eraHeading = ERA_TITLES[eraId] || eraId;
      html += `
        <div class="timeline-era-group">
          <div class="timeline-era-banner">${eraHeading}</div>
          <div class="timeline-spine">
            ${items
              .map(
                (ev) => `
              <article class="timeline-node">
                <div class="timeline-node-marker" aria-hidden="true"></div>
                <div class="timeline-node-year">${ev.date_display}</div>
                <div class="timeline-node-card">
                  <div class="event-card-top">
                    <span class="event-cat">${CATEGORY_LABELS[ev.category] || ev.category}</span>
                    ${ev.location ? `<span class="timeline-loc-tag">${ev.location.label}</span>` : ""}
                  </div>
                  <h3>${ev.title}</h3>
                  <p>${ev.summary}</p>
                  <div class="timeline-node-footer">
                    <div class="timeline-node-actions">
                      <a href="${mapDeepLink(ev.location, ev.start_year)}" class="event-loc-btn">Locate on 2D Map &rarr;</a>
                      <a href="explore3d.html?year=${Math.max(1793, Math.min(2025, ev.start_year))}" class="event-loc-btn">View in 3D &rarr;</a>
                    </div>
                    <div class="timeline-node-sources">${formatSourceLinks(ev.source_ids)}</div>
                  </div>
                </div>
              </article>`
              )
              .join("")}
          </div>
        </div>`;
    }
    container.innerHTML = html;
  }

  // Category filter pills
  filterBar.innerHTML = "";
  Object.entries(CATEGORY_LABELS).forEach(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pill-btn${key === "all" ? " active" : ""}`;
    b.textContent = label;
    b.addEventListener("click", () => {
      activeCat = key;
      filterBar.querySelectorAll(".pill-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      renderEvents();
    });
    filterBar.appendChild(b);
  });

  [btnTimeline, btnGrid].forEach((btn) => {
    btn.addEventListener("click", () => {
      viewMode = btn.dataset.view;
      btnTimeline.classList.toggle("active", viewMode === "timeline");
      btnGrid.classList.toggle("active", viewMode === "grid");
      renderEvents();
    });
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderEvents();
  });

  renderEvents();

  // Namesakes Directory
  const namesakesGrid = document.getElementById("namesakes-grid");
  const namesakesSearch = document.getElementById("namesakes-search");

  function renderNamesakes(query = "") {
    const q = query.trim().toLowerCase();
    const list = namesakesData.namesakes.filter((n) => {
      if (!q) return true;
      const hay = `${n.person_or_origin} ${n.role} ${n.places_named.join(" ")} ${n.biography} ${n.legacy_notes || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (!list.length) {
      namesakesGrid.innerHTML = `<div class="chart-card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">No namesakes match "${query}".</div>`;
      return;
    }

    namesakesGrid.innerHTML = list
      .map(
        (n) => `
      <article class="namesake-card">
        <div class="namesake-head">
          <div>
            <span class="namesake-lifespan">${n.lifespan}</span>
            <h3>${n.person_or_origin}</h3>
            <p class="namesake-role">${n.role}</p>
          </div>
        </div>
        <div class="namesake-places">
          ${n.places_named.map((pl) => `<span class="place-chip">${pl}</span>`).join("")}
        </div>
        <p class="namesake-bio">${n.biography}</p>
        ${n.legacy_notes ? `<p class="namesake-legacy"><strong>Historical Note:</strong> ${n.legacy_notes}</p>` : ""}
        <div class="event-card-footer">
          <a href="${mapDeepLink(n.location, n.era_year)}" class="event-loc-btn">Locate on Map &rarr;</a>
          <span class="event-sources">${n.source_ids.length} source${n.source_ids.length > 1 ? "s" : ""}</span>
        </div>
      </article>`
      )
      .join("");
  }

  namesakesSearch.addEventListener("input", (e) => renderNamesakes(e.target.value));
  renderNamesakes();
}

document.addEventListener("DOMContentLoaded", () => {
  initEventsPage().catch((err) => console.error("Events page error:", err));
});
