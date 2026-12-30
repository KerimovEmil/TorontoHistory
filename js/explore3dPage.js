import { fetchJSON } from "./dataLoader.js";
import {
  registerFacadeTextures,
  DAY_PATTERN_EXPR,
  NIGHT_PATTERN_EXPR,
  REALISTIC_ROOF_COLOR_EXPR,
  REALISTIC_LEGEND,
} from "./facadeTextures3d.js";
import { createLandmarks3DLayer, SCULPTED_LANDMARK_NAMES } from "./landmarks3d.js";

const CAMERA_PRESETS = {
  downtown: { center: [-79.3832, 43.6478], zoom: 14.9, pitch: 58, bearing: -20 },
  oldtown: { center: [-79.3738, 43.6495], zoom: 15.6, pitch: 54, bearing: -14 },
  yorkville: { center: [-79.3902, 43.6712], zoom: 15.3, pitch: 54, bearing: -15 },
  waterfront: { center: [-79.3845, 43.6415], zoom: 14.7, pitch: 60, bearing: 18 },
  topdown: { center: [-79.3840, 43.6580], zoom: 13.0, pitch: 0, bearing: 0 },
};

const ERA_COLOR_EXPR = [
  "step",
  ["get", "start_year"],
  "#8c3b1e",
  1860, "#b54526",
  1915, "#c98b32",
  1946, "#1c6b78",
  1976, "#2c4c6e",
  2001, "#2e6b4f",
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

const COT_BASE = "https://gis.toronto.ca/arcgis/rest/services/basemap";
const AERIAL_3D_SPECS = [
  { id: "aerial3d_1939", maxYear: 1949, label: "1939 Historic Aerial", url: `${COT_BASE}/cot_historic_aerial_1939/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_1954", maxYear: 1960, label: "1954 Historic Aerial", url: `${COT_BASE}/cot_historic_aerial_1954/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_1965", maxYear: 1972, label: "1965 Historic Aerial", url: `${COT_BASE}/cot_historic_aerial_1965/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_1978", maxYear: 1994, label: "1978 Historic Aerial", url: `${COT_BASE}/cot_historic_aerial_1978/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_1999", maxYear: 2010, label: "1999 Orthophoto", url: `${COT_BASE}/cot_ortho_1999_greyscale_15cm/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_2015", maxYear: 2019, label: "2015 Color Orthophoto", url: `${COT_BASE}/cot_ortho_2015_color_8cm/MapServer/tile/{z}/{y}/{x}` },
  { id: "aerial3d_2025", maxYear: 2100, label: "2025 Color Orthophoto", url: `${COT_BASE}/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{y}/{x}` },
];

function getAerial3DSpec(year) {
  for (const s of AERIAL_3D_SPECS) {
    if (year <= s.maxYear) return s;
  }
  return AERIAL_3D_SPECS[AERIAL_3D_SPECS.length - 1];
}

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

  const mapEl = document.getElementById("map-3d");
  const slider = document.getElementById("year-3d-slider");
  const yearDisplay = document.getElementById("year-3d-display");
  const countBadge = document.getElementById("bldg-count-badge");
  const btnPlay = document.getElementById("btn-3d-play");
  const playIcon = document.getElementById("play-3d-icon");
  const playLabel = document.getElementById("play-3d-label");
  const speedSel = document.getElementById("speed-3d");
  const legendEl = document.getElementById("legend-3d");
  const inspector = document.getElementById("inspector-3d");
  const groundStatusEl = document.getElementById("ground-3d-status");

  const urlYear = Number(new URLSearchParams(window.location.search).get("year"));
  let activeYear = urlYear >= 1793 && urlYear <= 2025 ? urlYear : 2025;
  let buildingMode = "realistic"; // "realistic" | "era" | "source"
  let lightingMode = "golden"; // "golden" | "noon" | "night"
  let groundMode = "streets"; // "streets" | "aerial"
  let activeAerialId = null;

  slider.value = String(activeYear);
  yearDisplay.textContent = String(activeYear);

  function renderLegend(mode) {
    const items = mode === "realistic" ? REALISTIC_LEGEND : mode === "era" ? ERA_LEGEND : SOURCE_LEGEND;
    legendEl.innerHTML = items
      .map((it) => `<div class="legend-item"><span class="swatch" style="background:${it.color};"></span><span>${it.label}</span></div>`)
      .join("");
  }
  renderLegend(buildingMode);

  const map = new maplibregl.Map({
    container: "map-3d",
    style: "https://tiles.openfreemap.org/styles/positron",
    center: CAMERA_PRESETS.downtown.center,
    zoom: CAMERA_PRESETS.downtown.zoom,
    pitch: CAMERA_PRESETS.downtown.pitch,
    bearing: CAMERA_PRESETS.downtown.bearing,
    maxPitch: 72,
    antialias: true,
  });

  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

  const landmarks3d = createLandmarks3DLayer({
    initialYear: activeYear,
    initialLighting: lightingMode,
  });

  function styleBasemapForLighting(mode) {
    const isNight = mode === "night";
    const style = map.getStyle();
    if (!style || !style.layers) return;

    style.layers.forEach((layer) => {
      const id = layer.id.toLowerCase();
      try {
        if (layer.type === "background") {
          map.setPaintProperty(layer.id, "background-color", isNight ? "#121a24" : "#e8e3d8");
        } else if (layer.type === "fill" && (id.includes("water") || id.includes("lake"))) {
          map.setPaintProperty(layer.id, "fill-color", isNight ? "#0d1b2a" : "#89aec4");
        } else if (layer.type === "fill" && (id.includes("park") || id.includes("green") || id.includes("wood") || id.includes("grass"))) {
          map.setPaintProperty(layer.id, "fill-color", isNight ? "#172924" : "#bdd0ad");
        } else if (layer.type === "fill" && id.includes("land")) {
          map.setPaintProperty(layer.id, "fill-color", isNight ? "#18222e" : "#e6e0d4");
        } else if (layer.type === "line" && (id.includes("road") || id.includes("highway") || id.includes("street") || id.includes("motorway"))) {
          map.setPaintProperty(layer.id, "line-color", isNight ? "#2a394a" : "#cfc9be");
        } else if (layer.type === "symbol") {
          map.setPaintProperty(layer.id, "text-color", isNight ? "#9bb2c9" : "#4a5560");
          map.setPaintProperty(layer.id, "text-halo-color", isNight ? "#101822" : "#f5f1e8");
        }
      } catch {
        // Ignore style layers that do not expose that paint property
      }
    });
  }

  function applyAtmosphere(mode) {
    lightingMode = mode;
    mapEl.classList.remove("map-3d-golden", "map-3d-noon", "map-3d-night");
    mapEl.classList.add(`map-3d-${mode}`);

    if (mode === "golden") {
      map.setLight({ anchor: "viewport", color: "#fff0d6", intensity: 0.62, position: [1.4, 220, 48] });
      try {
        map.setSky?.({
          "sky-color": "#7da7cf",
          "sky-horizon-blend": 0.45,
          "horizon-color": "#f4dec1",
          "horizon-fog-blend": 0.55,
          "fog-color": "#ece2d2",
          "fog-ground-blend": 0.35,
        });
      } catch {}
    } else if (mode === "noon") {
      map.setLight({ anchor: "viewport", color: "#ffffff", intensity: 0.48, position: [1.1, 160, 28] });
      try {
        map.setSky?.({
          "sky-color": "#8cbbe3",
          "sky-horizon-blend": 0.35,
          "horizon-color": "#e8eff5",
          "horizon-fog-blend": 0.4,
          "fog-color": "#e6edf2",
          "fog-ground-blend": 0.25,
        });
      } catch {}
    } else {
      map.setLight({ anchor: "viewport", color: "#7ba2d4", intensity: 0.35, position: [1.2, 210, 40] });
      try {
        map.setSky?.({
          "sky-color": "#0b1424",
          "sky-horizon-blend": 0.5,
          "horizon-color": "#1e304a",
          "horizon-fog-blend": 0.6,
          "fog-color": "#142030",
          "fog-ground-blend": 0.4,
        });
      } catch {}
    }

    styleBasemapForLighting(mode);
    landmarks3d.setLightingMode(mode);
    applyBuildingStyle();
  }

  function applyBuildingStyle() {
    if (!map.getLayer("dated-buildings-3d")) return;

    const isRealistic = buildingMode === "realistic";
    const isNight = lightingMode === "night";

    if (isRealistic) {
      map.setPaintProperty("dated-buildings-3d", "fill-extrusion-pattern", isNight ? NIGHT_PATTERN_EXPR : DAY_PATTERN_EXPR);
      map.setPaintProperty("dated-buildings-3d", "fill-extrusion-opacity", 0.98);
      if (map.getLayer("dated-buildings-roofs")) {
        map.setLayoutProperty("dated-buildings-roofs", "visibility", "visible");
        map.setPaintProperty("dated-buildings-roofs", "fill-extrusion-color", isNight ? "#1c2630" : REALISTIC_ROOF_COLOR_EXPR);
      }
      landmarks3d.setVisible(true);
    } else {
      map.setPaintProperty("dated-buildings-3d", "fill-extrusion-pattern", undefined);
      map.setPaintProperty("dated-buildings-3d", "fill-extrusion-color", buildingMode === "era" ? ERA_COLOR_EXPR : SOURCE_COLOR_EXPR);
      map.setPaintProperty("dated-buildings-3d", "fill-extrusion-opacity", 0.92);
      if (map.getLayer("dated-buildings-roofs")) {
        map.setLayoutProperty("dated-buildings-roofs", "visibility", "none");
      }
      landmarks3d.setVisible(false);
    }

    updateYearFilter(activeYear);
  }

  function syncHistoricAerialGround() {
    if (groundMode !== "aerial") {
      if (activeAerialId && map.getLayer(activeAerialId)) {
        map.setLayoutProperty(activeAerialId, "visibility", "none");
      }
      if (groundStatusEl) groundStatusEl.hidden = true;
      return;
    }

    const spec = getAerial3DSpec(activeYear);
    if (activeAerialId && activeAerialId !== spec.id && map.getLayer(activeAerialId)) {
      map.setLayoutProperty(activeAerialId, "visibility", "none");
    }

    if (!map.getSource(spec.id)) {
      map.addSource(spec.id, {
        type: "raster",
        tiles: [spec.url],
        tileSize: 256,
        maxzoom: 17,
      });
    }
    if (!map.getLayer(spec.id)) {
      // Insert aerial raster right underneath annex-lines-3d so all 3D buildings & borders sit on top
      map.addLayer(
        {
          id: spec.id,
          type: "raster",
          source: spec.id,
          paint: { "raster-opacity": 0.92 },
        },
        "annex-lines-3d"
      );
    } else {
      map.setLayoutProperty(spec.id, "visibility", "visible");
    }

    activeAerialId = spec.id;
    if (groundStatusEl) {
      groundStatusEl.hidden = false;
      groundStatusEl.classList.add("is-period");
      groundStatusEl.textContent = activeYear < 1931 ? `Earliest aerial: ${spec.label}` : spec.label;
    }
  }

  function updateYearFilter(year) {
    activeYear = Math.max(1793, Math.min(2025, Number(year)));
    slider.value = String(activeYear);
    yearDisplay.textContent = String(activeYear);

    const visibleCount = buildings.features.filter((f) => f.properties.start_year <= activeYear).length;
    countBadge.textContent = `${visibleCount.toLocaleString()} / ${totalBuildings.toLocaleString()} 3D buildings`;

    // Suppress flat polygon duplicates of sculpted Three.js landmarks when in Realistic mode
    const bldgFilter =
      buildingMode === "realistic"
        ? ["all", ["<=", ["get", "start_year"], activeYear], ["!", ["in", ["get", "name"], ["literal", SCULPTED_LANDMARK_NAMES]]]]
        : ["<=", ["get", "start_year"], activeYear];

    if (map.getLayer("dated-buildings-3d")) {
      map.setFilter("dated-buildings-3d", bldgFilter);
    }
    if (map.getLayer("dated-buildings-roofs")) {
      map.setFilter("dated-buildings-roofs", bldgFilter);
    }
    if (map.getLayer("annex-lines-3d")) {
      map.setFilter("annex-lines-3d", ["<=", ["coalesce", ["get", "start_year"], 9999], activeYear]);
    }
    if (map.getLayer("shoreline-lines-3d")) {
      map.setFilter("shoreline-lines-3d", ["<=", ["coalesce", ["get", "start_year"], 9999], activeYear]);
    }

    landmarks3d.setYear(activeYear);
    syncHistoricAerialGround();
  }

  map.on("load", () => {
    // 1. Register procedural architectural facade textures (day & night)
    registerFacadeTextures(map);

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
      layout: { visibility: "none" },
      paint: { "line-color": "#1c6b78", "line-width": 2.2, "line-opacity": 0.78 },
    });

    map.addLayer({
      id: "streetcars-lines-3d",
      type: "line",
      source: "streetcars-src",
      layout: { visibility: "none" },
      paint: { "line-color": "#c43c2b", "line-width": 1.5, "line-opacity": 0.65 },
    });

    // Textured 3D Building Facades
    map.addLayer({
      id: "dated-buildings-3d",
      type: "fill-extrusion",
      source: "buildings-3d-src",
      paint: {
        "fill-extrusion-pattern": DAY_PATTERN_EXPR,
        "fill-extrusion-height": ["get", "height_m"],
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": 0.98,
        "fill-extrusion-vertical-gradient": true,
      },
    });

    // Crisp Architectural Roof Caps / Parapets
    map.addLayer({
      id: "dated-buildings-roofs",
      type: "fill-extrusion",
      source: "buildings-3d-src",
      paint: {
        "fill-extrusion-color": REALISTIC_ROOF_COLOR_EXPR,
        "fill-extrusion-base": ["get", "height_m"],
        "fill-extrusion-height": ["+", ["get", "height_m"], 0.85],
        "fill-extrusion-opacity": 0.96,
      },
    });

    // Mount sculpted Three.js iconic landmarks layer
    map.addLayer(landmarks3d.layer);

    applyAtmosphere(lightingMode);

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

  // 3D Style Mode switcher (Realistic | Era Colors | Provenance)
  const styleBtns = [
    document.getElementById("mode-realistic"),
    document.getElementById("mode-era"),
    document.getElementById("mode-source"),
  ];
  styleBtns.forEach((b) => {
    if (!b) return;
    b.addEventListener("click", () => {
      buildingMode = b.dataset.mode;
      styleBtns.forEach((x) => x?.classList.toggle("active", x.dataset.mode === buildingMode));
      renderLegend(buildingMode);
      applyBuildingStyle();
    });
  });

  // Lighting Atmosphere switcher (Golden Hour | Midday | Night)
  const lightBtns = [
    document.getElementById("light-golden"),
    document.getElementById("light-noon"),
    document.getElementById("light-night"),
  ];
  lightBtns.forEach((b) => {
    if (!b) return;
    b.addEventListener("click", () => {
      const next = b.dataset.light;
      lightBtns.forEach((x) => x?.classList.toggle("active", x.dataset.light === next));
      applyAtmosphere(next);
    });
  });

  // Ground Mode switcher (Realistic Streets | Historic Aerial)
  const groundBtns = [
    document.getElementById("ground-streets"),
    document.getElementById("ground-aerial"),
  ];
  groundBtns.forEach((b) => {
    if (!b) return;
    b.addEventListener("click", () => {
      groundMode = b.dataset.ground;
      groundBtns.forEach((x) => x?.classList.toggle("active", x.dataset.ground === groundMode));
      syncHistoricAerialGround();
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
