import { fetchJSON } from "./dataLoader.js";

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

async function initCulturePage() {
  const [culturalData, boundaryDefs, timelineData, registry] = await Promise.all([
    fetchJSON("data/demographics/cultural_shifts_1871_2021.json"),
    fetchJSON("data/demographics/boundary_definitions.json"),
    fetchJSON("data/timeline/events.json"),
    fetchJSON("sources/registry.json"),
  ]);

  const sourceMap = new Map(registry.sources.map((s) => [s.id, s]));
  const bdefMap = new Map(boundaryDefs.definitions.map((d) => [d.id, d]));
  const snapshots = culturalData.snapshots;

  Chart.defaults.font.family = '"Plus Jakarta Sans", -apple-system, sans-serif';
  Chart.defaults.color = "#4a5966";

  // DOM references
  const railEl = document.getElementById("census-rail");
  const btnPrev = document.getElementById("btn-prev-year");
  const btnNext = document.getElementById("btn-next-year");
  const btnPlay = document.getElementById("btn-play-culture");
  const playIcon = document.getElementById("culture-play-icon");
  const playLabel = document.getElementById("culture-play-label");

  const stageTitle = document.getElementById("stage-chart-title");
  const stageBoundaryNote = document.getElementById("stage-boundary-note");
  const stageYearBadge = document.getElementById("stage-year-badge");
  const stripEl = document.getElementById("composition-strip");

  const ctxYear = document.getElementById("context-year");
  const ctxBoundary = document.getElementById("context-boundary-label");
  const ctxKpis = document.getElementById("context-kpis");
  const ctxSummary = document.getElementById("context-summary");
  const ctxCitations = document.getElementById("context-citations");

  let activeIdx = snapshots.length - 1; // Default to 2021
  let playTimer = null;

  // 1. Main Horizontal Bar Chart
  const mainCtx = document.getElementById("culture-main-chart").getContext("2d");
  const mainChart = new Chart(mainCtx, {
    type: "bar",
    data: {
      labels: [],
      datasets: [
        {
          data: [],
          backgroundColor: PALETTE,
          borderRadius: 5,
          barThickness: "flex",
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.parsed.x}% of census population`,
          },
        },
      },
      scales: {
        x: {
          min: 0,
          max: 100,
          ticks: { callback: (v) => `${v}%` },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
        y: {
          grid: { display: false },
          ticks: {
            font: { size: 12, weight: "500" },
            color: "#17232e",
          },
        },
      },
    },
  });

  // 2. Build Fixed 6-Column Census Rail
  railEl.innerHTML = "";
  const railButtons = snapshots.map((snap, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "census-node-btn";
    btn.setAttribute("role", "tab");
    btn.dataset.index = String(idx);
    btn.dataset.year = String(snap.year);
    btn.innerHTML = `
      <span class="census-node-dot" aria-hidden="true"></span>
      <span class="census-node-year">${snap.year}</span>
      <span class="census-node-pop">${snap.total_population >= 1_000_000 ? `${(snap.total_population / 1_000_000).toFixed(2)}M` : `${Math.round(snap.total_population / 1000)}k`}</span>
    `;
    btn.addEventListener("click", () => {
      stopAutoPlay();
      selectIndex(idx);
    });
    railEl.appendChild(btn);
    return btn;
  });

  function formatCitations(sourceIds) {
    return sourceIds
      .map((id) => {
        const s = sourceMap.get(id);
        if (!s) return id;
        return `<a href="${s.url}" target="_blank" rel="noopener">${s.title} &nearr;</a>`;
      })
      .join("");
  }

  function renderProportionalStrip(highlights) {
    stripEl.innerHTML = "";
    highlights.forEach((h, i) => {
      const seg = document.createElement("div");
      seg.className = "strip-segment";
      seg.style.width = `${h.share_pct}%`;
      seg.style.backgroundColor = PALETTE[i % PALETTE.length];
      seg.title = `${h.group}: ${h.share_pct}%`;
      if (h.share_pct >= 9) {
        seg.textContent = `${h.share_pct}%`;
      }
      stripEl.appendChild(seg);
    });
  }

  function selectIndex(idx) {
    activeIdx = Math.max(0, Math.min(snapshots.length - 1, idx));
    const snap = snapshots[activeIdx];
    const bdef = bdefMap.get(snap.boundary_definition_id);

    // Update fixed rail state (classes only — zero layout geometry change)
    railButtons.forEach((btn, i) => {
      const isActive = i === activeIdx;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    btnPrev.disabled = activeIdx === 0;
    btnNext.disabled = activeIdx === snapshots.length - 1;

    // Update chart header & proportional strip
    stageTitle.textContent = `${snap.year} Census Composition`;
    stageBoundaryNote.textContent = bdef ? bdef.label : snap.boundary_definition_id;
    stageYearBadge.textContent = `${snap.year} Census`;
    renderProportionalStrip(snap.highlights);

    // Update Chart.js bar chart
    mainChart.data.labels = snap.highlights.map((h) => h.group);
    mainChart.data.datasets[0].data = snap.highlights.map((h) => h.share_pct);
    mainChart.data.datasets[0].backgroundColor = snap.highlights.map((_, i) => PALETTE[i % PALETTE.length]);
    mainChart.update();

    // Update right context panel
    ctxYear.textContent = String(snap.year);
    ctxBoundary.textContent =
      snap.boundary_definition_id === "old_toronto_contemporaneous"
        ? "Old City of Toronto (Contemporaneous Borders)"
        : "Modern City of Toronto Footprint (630.2 km²)";

    const topGroup = snap.highlights[0];
    const kpiItems = [
      { value: snap.total_population.toLocaleString(), label: "Total Population" },
      { value: `${topGroup.share_pct}%`, label: "Largest Recorded Group" },
      {
        value: snap.foreign_born_pct != null ? `${snap.foreign_born_pct}%` : "N/A",
        label: "Foreign-Born Share",
      },
      {
        value: snap.visible_minority_pct != null ? `${snap.visible_minority_pct}%` : "Pre-1996",
        label: "Visible Minority Share",
      },
    ];
    ctxKpis.innerHTML = kpiItems
      .map(
        (k) => `
      <div class="cultural-kpi">
        <strong>${k.value}</strong>
        <span>${k.label}</span>
      </div>`
      )
      .join("");

    ctxSummary.textContent = snap.era_summary;
    ctxCitations.innerHTML = formatCitations(snap.source_ids);
  }

  function stopAutoPlay() {
    if (playTimer !== null) {
      clearInterval(playTimer);
      playTimer = null;
      playIcon.innerHTML = "&#9654;";
      playLabel.textContent = "Play";
    }
  }

  function startAutoPlay() {
    if (activeIdx >= snapshots.length - 1) {
      selectIndex(0);
    }
    playIcon.innerHTML = "&#9646;&#9646;";
    playLabel.textContent = "Pause";
    playTimer = setInterval(() => {
      if (activeIdx >= snapshots.length - 1) {
        stopAutoPlay();
        return;
      }
      selectIndex(activeIdx + 1);
    }, 1600);
  }

  btnPrev.addEventListener("click", () => {
    stopAutoPlay();
    selectIndex(activeIdx - 1);
  });
  btnNext.addEventListener("click", () => {
    stopAutoPlay();
    selectIndex(activeIdx + 1);
  });
  btnPlay.addEventListener("click", () => {
    if (playTimer !== null) stopAutoPlay();
    else startAutoPlay();
  });

  document.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
    if (e.key === "ArrowLeft") {
      stopAutoPlay();
      selectIndex(activeIdx - 1);
    } else if (e.key === "ArrowRight") {
      stopAutoPlay();
      selectIndex(activeIdx + 1);
    }
  });

  // 3. 150-Year Structural Transformation Arc Chart
  const arcYears = snapshots.map((s) => String(s.year));
  const majorityShares = snapshots.map((s) => s.highlights[0].share_pct);
  const otherShares = majorityShares.map((v) => Number((100 - v).toFixed(1)));

  const arcCtx = document.getElementById("culture-arc-chart").getContext("2d");
  new Chart(arcCtx, {
    type: "line",
    data: {
      labels: arcYears,
      datasets: [
        {
          label: "British Isles (1871–1971) / European Majority (1996–2021)",
          data: majorityShares,
          borderColor: "#13202c",
          backgroundColor: "rgba(19, 32, 44, 0.10)",
          fill: true,
          tension: 0.25,
          pointRadius: 5,
          pointHoverRadius: 7,
          borderWidth: 2.5,
        },
        {
          label: "All Other Origins & Racialized / Visible Minority Communities",
          data: otherShares,
          borderColor: "#b54526",
          backgroundColor: "rgba(181, 69, 38, 0.14)",
          fill: true,
          tension: 0.25,
          pointRadius: 5,
          pointHoverRadius: 7,
          borderWidth: 2.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_event, elements) => {
        if (elements.length > 0) {
          stopAutoPlay();
          selectIndex(elements[0].index);
          document.getElementById("studio-heading").scrollIntoView({ behavior: "smooth" });
        }
      },
      scales: {
        y: {
          min: 0,
          max: 100,
          ticks: { callback: (v) => `${v}%` },
          grid: { color: "rgba(23,35,46,0.06)" },
        },
        x: { grid: { display: false } },
      },
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y}%`,
          },
        },
      },
    },
  });

  // 4. Side-by-Side Era Comparison Widget
  const selA = document.getElementById("compare-select-a");
  const selB = document.getElementById("compare-select-b");
  const compareCols = document.getElementById("compare-columns");

  snapshots.forEach((s, i) => {
    const optA = new Option(`${s.year} Census`, String(i));
    const optB = new Option(`${s.year} Census`, String(i));
    selA.add(optA);
    selB.add(optB);
  });
  selA.value = "0"; // 1871
  selB.value = String(snapshots.length - 1); // 2021

  function renderComparison() {
    const a = snapshots[Number(selA.value)];
    const b = snapshots[Number(selB.value)];
    compareCols.innerHTML = [a, b]
      .map((snap) => {
        const rows = snap.highlights
          .slice(0, 6)
          .map(
            (h, i) => `
          <div class="compare-row">
            <div class="compare-row-top">
              <span>${h.group}</span>
              <strong>${h.share_pct}%</strong>
            </div>
            <div class="compare-bar-track">
              <div class="compare-bar-fill" style="width:${h.share_pct}%;background:${PALETTE[i % PALETTE.length]};"></div>
            </div>
          </div>`
          )
          .join("");
        return `
        <div class="compare-col">
          <div class="compare-col-head">
            <span class="compare-year">${snap.year}</span>
            <span class="compare-pop">${snap.total_population.toLocaleString()} pop.</span>
          </div>
          <div class="compare-rows">${rows}</div>
        </div>`;
      })
      .join("");
  }

  selA.addEventListener("change", renderComparison);
  selB.addEventListener("change", renderComparison);
  renderComparison();

  // 5. Cultural & Immigration Milestones + Methodology Note
  const milestonesGrid = document.getElementById("culture-milestones-grid");
  const cultureEvents = timelineData.events.filter(
    (ev) => ev.category === "demographics_and_culture" || ev.id === "metro-six-municipality-consolidation-1967"
  );
  milestonesGrid.innerHTML = cultureEvents
    .map(
      (ev) => `
    <article class="event-card">
      <div class="event-card-top">
        <span class="event-date">${ev.date_display}</span>
        <span class="event-cat">Demographics &amp; Culture</span>
      </div>
      <h3>${ev.title}</h3>
      <p>${ev.summary}</p>
      <div class="event-card-footer">
        <a href="index.html#atlas" class="event-loc-btn">Explore on Atlas &rarr;</a>
        <span class="event-sources">${ev.source_ids.length} source${ev.source_ids.length > 1 ? "s" : ""}</span>
      </div>
    </article>`
    )
    .join("");

  document.getElementById("methodology-text").textContent = culturalData.methodology_note;

  // Initial render
  selectIndex(activeIdx);
}

document.addEventListener("DOMContentLoaded", () => {
  initCulturePage().catch((err) => {
    console.error("Culture page initialization error:", err);
  });
});
