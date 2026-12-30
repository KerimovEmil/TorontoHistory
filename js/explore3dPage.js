import { fetchJSON } from "./dataLoader.js";

const CAMERA_PRESETS = {
  downtown: { center: [-79.3815, 43.6495], zoom: 14.7, pitch: 54, bearing: -18 },
  oldtown: { center: [-79.3705, 43.6505], zoom: 15.4, pitch: 50, bearing: -12 },
  yorkville: { center: [-79.3902, 43.6712], zoom: 15.2, pitch: 52, bearing: -15 },
  waterfront: { center: [-79.3820, 43.6410], zoom: 14.5, pitch: 58, bearing: 16 },
  topdown: { center: [-79.3840, 43.6580], zoom: 13.0, pitch: 0, bearing: 0 },
};

const ERA_COLOR_EXPR = [
  "step",
  ["get", "start_year"],
  "#8c3b1e", // < 1860 (Early Victorian / Pre-Confederation)
  1860, "#b54526", // 1860–1914 (Victorian & Edwardian)
  1915, "#c98b32", // 1915–1945 (Interwar / Art Deco)
  1946, "#1c6b78", // 1946–1975 (Postwar Modernist)
  1976, "#2c4c6e", // 1976–2000 (Late 20th c.)
  2001, "#2e6b4f", // 2001–Present (21st c. High-Rise)
];

const SOURCE_COLOR_EXPR = [
  "match",
  ["get", "data_source_tier"],
  "curated_landmark", "#b54526",
  "heritage_register", "#2e6b4f",
  "rentsafeto", "#1c6b78",
  "#6c7a86",
];

const ERA_LEGEND = [
  { color: "#8c3b1e", label: "Pre-1860" },
  { color: "#b54526", label: "1860–1914" },
  { color: "#c98b32", label: "1915–1945" },
  { color: "#1c6b78", label: "1946–1975" },
  { color: "#2c4c6e", label: "1976–2000" },
  { color: "#2e6b4f", label: "2001–Present" },
];

const SOURCE_LEGEND = [
  { color: "#2e6b4f", label: "Heritage Register (Exact)" },
  { color: "#1c6b78", label: "RentSafeTO Registry (Exact)" },
  { color: "#b54526", label: "Curated Iconic Landmark" },
];

async function init3DPage() {
  const [buildings, annexations, shoreline, streetcars, registry] = await Promise.all([
    fetchJSON("data/physical/buildings_3d_dated.geojson"),
    fetchJSON("data/boundaries/annexations_1834_1967.geojson"),
    fetchJSON("data/physical/shoreline_evolution.geojson"),
    fetchJSON("data/physical/streetcar_routes_1861_1961.geojson"),
    fetchJSON("sources/registry.json"),
  ]);

  const sourceMap = new Map(registry.sources.map((s) => [s.id, s]));
  const totalBuildings = buildings.features.length;

  const slider = document.getElementById("year-3d-slider");
  const yearDisplay = document.getElementById("year-3d-display");
  const countBadge = document.getElementById("bldg-count-badge");
  const btnPlay = document.getElementById("btn-3d-play");
  const playIcon = document.getElementById("play-3d-icon");
  const playLabel = document.getElementById("play-3d-label");
  const speedSel = document.getElementById("speed-3d");
  const legendEl = document.getElementById("legend-3d");
  const inspector = document.getElementById("inspector-3d");

  const urlYear = Number(new URLSearchParams(window.location.search).get("year"));
  let activeYear = urlYear >= 1793 && urlYear <= 2025 ? urlYear : 2025;
  slider.value = String(activeYear);
  yearDisplay.textContent = String(activeYear);

  function renderLegend(mode) {
    const items = mode === "era" ? ERA_LEGEND : SOURCE_LEGEND;
    legendEl.innerHTML = items
      .map((it) => `<div class="legend-item"><span class="swatch" style="background:${it.color};"></span><span>${it.label}</span></div>`)
      .join("");
  }
  renderLegend("era");

  const map = new maplibregl.Map({
    container: "map-3d",
    style: "https://tiles.openfreemap.org/styles/positron",
    center: CAMERA_PRESETS.downtown.center,
    zoom: CAMERA_PRESETS.downtown.zoom,
    pitch: CAMERA_PRESETS.downtown.pitch,
    bearing: CAMERA_PRESETS.downtown.bearing,
    antialias: true,
  });

  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

  function updateYearFilter(year) {
    activeYear = Math.max(1793, Math.min(2025, Number(year)));
    slider.value = String(activeYear);
    yearDisplay.textContent = String(activeYear);

    const visibleCount = buildings.features.filter((f) => f.properties.start_year <= activeYear).length;
    countBadge.textContent = `${visibleCount.toLocaleString()} / ${totalBuildings.toLocaleString()} 3D buildings`;

    if (map.getLayer("dated-buildings-3d")) {
      map.setFilter("dated-buildings-3d", ["<=", ["get", "start_year"], activeYear]);
    }
    if (map.getLayer("annex-lines-3d")) {
      map.setFilter("annex-lines-3d", ["<=", ["coalesce", ["get", "start_year"], 9999], activeYear]);
    }
    if (map.getLayer("shoreline-lines-3d")) {
      map.setFilter("shoreline-lines-3d", ["<=", ["coalesce", ["get", "start_year"], 9999], activeYear]);
    }
  }

  map.on("load", () => {
    map.addSource("annexations-src", { type: "geojson", data: annexations });
    map.addSource("shoreline-src", { type: "geojson", data: shoreline });
    map.addSource("streetcars-src", { type: "geojson", data: streetcars });
    map.addSource("buildings-3d-src", { type: "geojson", data: buildings });

    map.addLayer({
      id: "annex-lines-3d",
      type: "line",
      source: "annexations-src",
      paint: { "line-color": "#b54526", "line-width": 1.6, "line-opacity": 0.55 },
    });

    map.addLayer({
      id: "shoreline-lines-3d",
      type: "line",
      source: "shoreline-src",
      paint: { "line-color": "#1c6b78", "line-width": 2.2, "line-opacity": 0.78 },
    });

    map.addLayer({
      id: "streetcars-lines-3d",
      type: "line",
      source: "streetcars-src",
      layout: { visibility: "none" },
      paint: { "line-color": "#c43c2b", "line-width": 1.5, "line-opacity": 0.65 },
    });

    map.addLayer({
      id: "dated-buildings-3d",
      type: "fill-extrusion",
      source: "buildings-3d-src",
      paint: {
        "fill-extrusion-color": ERA_COLOR_EXPR,
        "fill-extrusion-height": ["get", "height_m"],
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": 0.9,
      },
    });

    updateYearFilter(activeYear);

    map.on("mouseenter", "dated-buildings-3d", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "dated-buildings-3d", () => {
      map.getCanvas().style.cursor = "";
    });

    map.on("click", "dated-buildings-3d", (e) => {
      const feat = e.features && e.features[0];
      if (!feat) return;
      const p = feat.properties;
      let sids = [];
      try {
        sids = typeof p.source_ids === "string" ? JSON.parse(p.source_ids) : p.source_ids || [];
      } catch {
        sids = [];
      }
      const cites = sids
        .map((id) => {
          const s = sourceMap.get(id);
          return s ? `<a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>` : id;
        })
        .join(" · ");

      inspector.innerHTML = `
        <div class="inspector-title">${p.name}</div>
        <div class="inspector-meta">Built ${p.start_year} · ${p.height_m} m tall · ${String(p.data_source_tier || "").replaceAll("_", " ")}</div>
        ${p.address ? `<p style="margin-bottom:0.35rem;">Address: ${p.address}</p>` : ""}
        <div style="font-size:0.75rem;color:#4a5966;"><strong>Verified Sources:</strong> ${cites}</div>
      `;
    });
  });

  // Playback loop
  let timer = null;
  function stopPlay() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
      playIcon.innerHTML = "&#9654;";
      playLabel.textContent = "Play Growth";
    }
  }

  btnPlay.addEventListener("click", () => {
    if (timer !== null) {
      stopPlay();
      return;
    }
    if (activeYear >= 2025) updateYearFilter(1810);
    playIcon.innerHTML = "&#9646;&#9646;";
    playLabel.textContent = "Pause";
    timer = setInterval(() => {
      const step = Math.max(1, Math.round(Number(speedSel.value) / 3));
      const next = activeYear + step;
      if (next >= 2025) {
        updateYearFilter(2025);
        stopPlay();
        return;
      }
      updateYearFilter(next);
    }, 330);
  });

  slider.addEventListener("input", (e) => {
    stopPlay();
    updateYearFilter(Number(e.target.value));
  });

  // Color mode switch
  const btnEra = document.getElementById("mode-era");
  const btnSrc = document.getElementById("mode-source");
  [btnEra, btnSrc].forEach((b) => {
    b.addEventListener("click", () => {
      const mode = b.dataset.mode;
      btnEra.classList.toggle("active", mode === "era");
      btnSrc.classList.toggle("active", mode === "source");
      renderLegend(mode);
      if (map.getLayer("dated-buildings-3d")) {
        map.setPaintProperty("dated-buildings-3d", "fill-extrusion-color", mode === "era" ? ERA_COLOR_EXPR : SOURCE_COLOR_EXPR);
      }
    });
  });

  // Layer visibility toggles
  const toggleMap = [
    ["toggle-3d-annex", "annex-lines-3d"],
    ["toggle-3d-shoreline", "shoreline-lines-3d"],
    ["toggle-3d-streetcars", "streetcars-lines-3d"],
  ];
  toggleMap.forEach(([cbId, layerId]) => {
    const cb = document.getElementById(cbId);
    cb.addEventListener("change", () => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, "visibility", cb.checked ? "visible" : "none");
      }
    });
  });

  // Camera presets
  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = CAMERA_PRESETS[btn.dataset.preset];
      if (!preset) return;
      document.querySelectorAll("[data-preset]").forEach((x) => x.classList.remove("active"));
      btn.classList.add("active");
      map.flyTo({ ...preset, duration: 1100 });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  init3DPage().catch((err) => console.error("3D explorer error:", err));
});
