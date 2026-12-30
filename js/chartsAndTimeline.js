/**
 * Interactive Major Events Timeline + Chart.js Population & Cultural Shift Studio
 */

const CATEGORY_LABELS = {
  all: "All Milestones",
  indigenous_and_treaties: "Indigenous & Treaties",
  governance_and_borders: "Governance & Borders",
  demographics_and_culture: "Demographics & Culture",
  infrastructure_and_transit: "Infrastructure & Transit",
  shoreline_and_environment: "Shoreline & Environment",
  economy_and_architecture: "Economy & Architecture",
  disasters_and_turning_points: "Disasters & Turning Points",
};

const PALETTE = [
  "#13202c",
  "#b54526",
  "#1c6b78",
  "#9b7428",
  "#2e6b4f",
  "#6e5b7b",
  "#c97a40",
  "#4c7a96",
  "#8c4a3e",
  "#5a7d6b",
  "#a38b52",
  "#7b8794",
];

export function initTimeline(timelineData, mapController) {
  const filtersEl = document.getElementById("timeline-filters");
  const gridEl = document.getElementById("timeline-grid");
  let activeCategory = "all";

  function renderCards() {
    const items =
      activeCategory === "all"
        ? timelineData.events
        : timelineData.events.filter((e) => e.category === activeCategory);

    gridEl.innerHTML = "";
    items.forEach((ev) => {
      const card = document.createElement("article");
      card.className = "event-card";
      card.innerHTML = `
        <div class="event-card-top">
          <span class="event-date">${ev.date_display}</span>
          <span class="event-cat">${CATEGORY_LABELS[ev.category] || ev.category}</span>
        </div>
        <h3>${ev.title}</h3>
        <p>${ev.summary}</p>
        <div class="event-card-footer">
          <button type="button" class="event-loc-btn">Locate on Map &rarr;</button>
          <span class="event-sources">${ev.source_ids.length} source${ev.source_ids.length > 1 ? "s" : ""}</span>
        </div>
      `;
      card.querySelector(".event-loc-btn").addEventListener("click", () => {
        mapController.focusEvent(ev);
      });
      gridEl.appendChild(card);
    });
  }

  filtersEl.innerHTML = "";
  Object.entries(CATEGORY_LABELS).forEach(([catKey, label]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-btn${catKey === "all" ? " active" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeCategory = catKey;
      filtersEl.querySelectorAll(".pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderCards();
    });
    filtersEl.appendChild(btn);
  });

  renderCards();
}

export function initDemographicsCharts(populationData, culturalData) {
  Chart.defaults.font.family = '"Plus Jakarta Sans", -apple-system, sans-serif';
  Chart.defaults.color = "#4a5966";

  // 1. Multi-series Population Trajectory (1797–2021)
  const yorkPts = populationData.records
    .filter((r) => r.boundary_definition_id === "town_of_york")
    .map((r) => ({ x: r.year, y: r.population }));
  const oldPts = populationData.records
    .filter((r) => r.boundary_definition_id === "old_toronto_contemporaneous")
    .map((r) => ({ x: r.year, y: r.population }));
  const modPts = populationData.records
    .filter((r) => r.boundary_definition_id === "metro_amalgamated_footprint")
    .map((r) => ({ x: r.year, y: r.population }));

  const popCtx = document.getElementById("population-chart").getContext("2d");
  const popChart = new Chart(popCtx, {
    type: "line",
    data: {
      datasets: [
        {
          label: "Modern Footprint (Metro / Amalgamated 630 km²)",
          data: modPts,
          borderColor: "#1c6b78",
          backgroundColor: "rgba(28, 107, 120, 0.12)",
          fill: true,
          tension: 0.2,
          pointRadius: 3.5,
          borderWidth: 2.5,
        },
        {
          label: "Old City of Toronto (Contemporaneous Borders)",
          data: oldPts,
          borderColor: "#b54526",
          backgroundColor: "rgba(181, 69, 38, 0.08)",
          fill: false,
          tension: 0.2,
          pointRadius: 3.5,
          borderWidth: 2.4,
        },
        {
          label: "Town of York (1797–1830)",
          data: yorkPts,
          borderColor: "#9b7428",
          backgroundColor: "#9b7428",
          fill: false,
          tension: 0.2,
          pointRadius: 4,
          borderWidth: 2.2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      interaction: { mode: "nearest", intersect: false },
      scales: {
        x: {
          type: "linear",
          min: 1795,
          max: 2025,
          ticks: {
            callback: (val) => String(val),
            stepSize: 25,
          },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
        y: {
          type: "linear",
          beginAtZero: true,
          ticks: {
            callback: (val) => (val >= 1_000_000 ? `${(val / 1_000_000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : val),
          },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
      },
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            title: (items) => `Census Year: ${items[0].parsed.x}`,
            label: (item) => `${item.dataset.label}: ${Number(item.parsed.y).toLocaleString()}`,
          },
        },
      },
    },
  });

  document.querySelectorAll("[data-scale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const scaleType = btn.dataset.scale;
      document.querySelectorAll("[data-scale]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      popChart.options.scales.y.type = scaleType;
      popChart.options.scales.y.beginAtZero = scaleType === "linear";
      popChart.update();
    });
  });

  document.getElementById("population-footnote").textContent =
    "Note: Old Toronto jumped from 664,584 (1966) to 712,786 (1971) primarily due to the Jan 1, 1967 annexation of Forest Hill and Swansea. Sources: Firth (Town of York); Statistics Canada Historical Censuses & 2001–2021 Profiles.";

  // 2. 1996 Pre-Amalgamation 6-Municipality Bar Chart
  const munis1996 = populationData.records
    .filter((r) => r.year === 1996 && r.boundary_definition_id === "metro_constituent_municipality")
    .sort((a, b) => b.population - a.population);

  const metroCtx = document.getElementById("metro-1996-chart").getContext("2d");
  new Chart(metroCtx, {
    type: "bar",
    data: {
      labels: munis1996.map((m) => m.municipality),
      datasets: [
        {
          label: "1996 Census Population",
          data: munis1996.map((m) => m.population),
          backgroundColor: ["#b54526", "#1c6b78", "#2e6b4f", "#9b7428", "#4c7a96", "#6c7a86"],
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${Number(ctx.parsed.x).toLocaleString()} residents`,
          },
        },
      },
      scales: {
        x: {
          ticks: { callback: (v) => `${Math.round(v / 1000)}k` },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
        y: { grid: { display: false } },
      },
    },
  });

  // 3. Cultural & Immigration Shifts Interactive Explorer (moved to dedicated culture.html)
  const cultCanvas = document.getElementById("cultural-chart");
  if (!cultCanvas) return;
  const pillsEl = document.getElementById("cultural-year-pills");
  const summaryEl = document.getElementById("cultural-era-summary");
  const metaEl = document.getElementById("cultural-meta");
  const cultCtx = cultCanvas.getContext("2d");

  const cultChart = new Chart(cultCtx, {
    type: "bar",
    data: { labels: [], datasets: [{ data: [], backgroundColor: PALETTE, borderRadius: 4 }] },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: (ctx) => `${ctx.parsed.x}% of population` },
        },
      },
      scales: {
        x: {
          max: 100,
          ticks: { callback: (v) => `${v}%` },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
        y: { grid: { display: false } },
      },
    },
  });

  function selectCulturalYear(snap) {
    summaryEl.textContent = snap.era_summary;
    cultChart.data.labels = snap.highlights.map((h) => h.group);
    cultChart.data.datasets[0].data = snap.highlights.map((h) => h.share_pct);
    cultChart.data.datasets[0].backgroundColor = snap.highlights.map((_, idx) => PALETTE[idx % PALETTE.length]);
    cultChart.update();

    const kpis = [
      `<div class="cultural-kpi"><strong>${snap.total_population.toLocaleString()}</strong><span>Census Pop. (${snap.year})</span></div>`,
    ];
    if (snap.foreign_born_pct != null) {
      kpis.push(`<div class="cultural-kpi"><strong>${snap.foreign_born_pct}%</strong><span>Foreign-Born</span></div>`);
    }
    if (snap.visible_minority_pct != null) {
      kpis.push(`<div class="cultural-kpi"><strong>${snap.visible_minority_pct}%</strong><span>Visible Minority</span></div>`);
    }
    metaEl.innerHTML = `
      <div class="cultural-stat-row">${kpis.join("")}</div>
      <p>${snap.era_summary}</p>
      <p style="font-size:0.78rem;color:#6c7a86;"><strong>Methodology:</strong> ${culturalData.methodology_note}</p>
    `;
  }

  pillsEl.innerHTML = "";
  culturalData.snapshots.forEach((snap, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pill-btn${idx === culturalData.snapshots.length - 1 ? " active" : ""}`;
    b.textContent = String(snap.year);
    b.addEventListener("click", () => {
      pillsEl.querySelectorAll(".pill-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      selectCulturalYear(snap);
    });
    pillsEl.appendChild(b);
  });

  // Default to 2021 snapshot
  selectCulturalYear(culturalData.snapshots[culturalData.snapshots.length - 1]);
}
