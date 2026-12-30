/**
 * Reusable Historical Period Map Engine for TorontoHistory.
 *
 * Built once and shared across events.html, index.html, and any future Leaflet map.
 * Supports 3 clean visual modes:
 *   1. "modern" — Archival-tinted OpenStreetMap (current Toronto street orientation)
 *   2. "period" — Museum-grade Vintage Period Atlas:
 *        Warm antique parchment canvas, engraved lat/lon graticule, Lake Ontario water
 *        polygon with coastal contours, single time-matched 1802–1886 hydrography survey,
 *        time-matched 1818–1910 shoreline, historically emerging trails/roads/highways/
 *        subways, era-appropriate boundaries, and dynamic serif cartographic typography
 *        that appears and renames itself across centuries (zero modern anachronisms!).
 *   3. "aerial" — Official City of Toronto Historical Aerial Orthophotos
 *        (1939, 1954, 1965, 1978, 1999, 2015, 2025) framed cleanly over warm parchment
 *        and Lake Ontario water (no clashing modern OSM highways around the edges).
 */

import { fetchJSON } from "./dataLoader.js";

const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const COT_BASE = "https://gis.toronto.ca/arcgis/rest/services/basemap";

const AERIAL_TILE_SPECS = [
  {
    id: "aerial_1939",
    minYear: -10000,
    maxYear: 1949,
    aerialYear: 1939,
    url: `${COT_BASE}/cot_historic_aerial_1939/MapServer/tile/{z}/{y}/{x}`,
    label: "1939 City of Toronto Historic Aerial (40cm)",
    attribution: "City of Toronto 1939 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1954",
    minYear: 1950,
    maxYear: 1960,
    aerialYear: 1954,
    url: `${COT_BASE}/cot_historic_aerial_1954/MapServer/tile/{z}/{y}/{x}`,
    label: "1954 City of Toronto Historic Aerial (Metro Era)",
    attribution: "City of Toronto 1954 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1965",
    minYear: 1961,
    maxYear: 1972,
    aerialYear: 1965,
    url: `${COT_BASE}/cot_historic_aerial_1965/MapServer/tile/{z}/{y}/{x}`,
    label: "1965 City of Toronto Historic Aerial",
    attribution: "City of Toronto 1965 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1978",
    minYear: 1973,
    maxYear: 1994,
    aerialYear: 1978,
    url: `${COT_BASE}/cot_historic_aerial_1978/MapServer/tile/{z}/{y}/{x}`,
    label: "1978 City of Toronto Historic Aerial",
    attribution: "City of Toronto 1978 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "ortho_1999",
    minYear: 1995,
    maxYear: 2010,
    aerialYear: 1999,
    url: `${COT_BASE}/cot_ortho_1999_greyscale_15cm/MapServer/tile/{z}/{y}/{x}`,
    label: "1999 City of Toronto Orthophoto (Amalgamation)",
    attribution: "City of Toronto 1999 Orthophoto",
    maxNativeZoom: 18,
  },
  {
    id: "ortho_2015",
    minYear: 2011,
    maxYear: 2019,
    aerialYear: 2015,
    url: `${COT_BASE}/cot_ortho_2015_color_8cm/MapServer/tile/{z}/{y}/{x}`,
    label: "2015 City of Toronto Color Orthophoto",
    attribution: "City of Toronto 2015 Orthophoto",
    maxNativeZoom: 18,
  },
  {
    id: "ortho_2025",
    minYear: 2020,
    maxYear: 2100,
    aerialYear: 2025,
    url: `${COT_BASE}/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{y}/{x}`,
    label: "2025 City of Toronto Color Orthophoto (8cm)",
    attribution: "City of Toronto 2025 Orthophoto",
    maxNativeZoom: 18,
  },
];

const ERA_ATLAS_TITLES = [
  { maxYear: 1792, title: "Period Atlas · Pre-1793 Indigenous Homelands & Portage Trails" },
  { maxYear: 1833, title: "Period Atlas · 1793–1833 Town of York & Natural Harbour" },
  { maxYear: 1882, title: "Period Atlas · 1834–1882 Victorian City of Toronto" },
  { maxYear: 1914, title: "Period Atlas · 1883–1914 Great Annexations & Streetcar Era" },
  { maxYear: 1953, title: "Period Atlas · 1915–1953 Interwar City & Growing Townships" },
  { maxYear: 1997, title: "Period Atlas · 1954–1997 Metropolitan Toronto & Subway Era" },
  { maxYear: 2100, title: "Period Atlas · 1998–Present Amalgamated Toronto" },
];

async function safeFetchJSON(path) {
  try {
    return await fetchJSON(path);
  } catch (err) {
    console.warn(`PeriodMapEngine: optional layer unavailable (${path}):`, err.message);
    return null;
  }
}

function getAerialSpecForYear(year) {
  for (const spec of AERIAL_TILE_SPECS) {
    if (year >= spec.minYear && year <= spec.maxYear) return spec;
  }
  return AERIAL_TILE_SPECS[AERIAL_TILE_SPECS.length - 1];
}

function getAtlasTitleForYear(year) {
  for (const item of ERA_ATLAS_TITLES) {
    if (year <= item.maxYear) return item.title;
  }
  return ERA_ATLAS_TITLES[ERA_ATLAS_TITLES.length - 1].title;
}

function findNearestArchivalPlate(catalog, year) {
  if (!catalog || !catalog.maps || year >= 1930) return null;
  const candidates = catalog.maps.filter(
    (m) => m.local_preview_path && m.approx_bbox_wgs84 && m.id !== "1886-don-river-straightening-plan"
  );
  if (!candidates.length) return null;
  let best = candidates[0];
  let bestDiff = Math.abs(best.year - year);
  for (const m of candidates) {
    const diff = Math.abs(m.year - year);
    if (diff < bestDiff) {
      best = m;
      bestDiff = diff;
    }
  }
  return best;
}

function buildGraticuleLayer(paneName) {
  const lines = [];
  for (let lat = 43.35; lat <= 44.10; lat += 0.05) {
    lines.push(
      L.polyline(
        [
          [lat, -80.1],
          [lat, -78.7],
        ],
        {
          pane: paneName,
          color: "#8c7456",
          weight: 0.7,
          opacity: 0.22,
          dashArray: "3 5",
          interactive: false,
        }
      )
    );
  }
  for (let lon = -80.0; lon <= -78.7; lon += 0.05) {
    lines.push(
      L.polyline(
        [
          [43.35, lon],
          [44.10, lon],
        ],
        {
          pane: paneName,
          color: "#8c7456",
          weight: 0.7,
          opacity: 0.22,
          dashArray: "3 5",
          interactive: false,
        }
      )
    );
  }
  return L.layerGroup(lines);
}

/**
 * Attach a reusable Modern / Period Atlas / Historic Aerial controller to any Leaflet map.
 */
export function createPeriodMapController(map, options = {}) {
  const {
    initialMode = "modern",
    initialYear = 1912,
    includeBoundaryVectors = true,
    includeArchivalPlate = true,
    plateOpacity = 0.42,
    onStateChange = null,
  } = options;

  // Create ordered cartographic panes so water, graticule, roads, boundaries, and labels never clash
  if (!map.getPane("atlasWaterPane")) {
    const p = map.createPane("atlasWaterPane");
    p.style.zIndex = "210";
    p.style.pointerEvents = "none";
  }
  if (!map.getPane("atlasGraticulePane")) {
    const p = map.createPane("atlasGraticulePane");
    p.style.zIndex = "220";
    p.style.pointerEvents = "none";
  }
  if (!map.getPane("atlasRoadsPane")) {
    const p = map.createPane("atlasRoadsPane");
    p.style.zIndex = "350";
    p.style.pointerEvents = "none";
  }
  if (!map.getPane("atlasLabelsPane")) {
    const p = map.createPane("atlasLabelsPane");
    p.style.zIndex = "520";
    p.style.pointerEvents = "none";
  }

  let mode = initialMode;
  let currentYear = initialYear;
  let plateEnabled = false; // Default clean Period Atlas vector plate; user can toggle scanned survey plate on
  let currentPlateOpacity = plateOpacity;
  let activeTileKey = null;
  let activeTileLayer = null;
  let activePlateLayer = null;
  let activePlateId = null;
  let renderToken = 0;

  const tileLayerCache = new Map();
  const atlasWaterGroup = L.layerGroup().addTo(map);
  const atlasRoadsGroup = L.layerGroup().addTo(map);
  const atlasBoundariesGroup = L.layerGroup().addTo(map);
  const atlasLabelsGroup = L.layerGroup().addTo(map);
  const graticuleLayer = buildGraticuleLayer("atlasGraticulePane");
  const mapContainer = map.getContainer();

  function getOrCreateTileLayer(key, url, attribution, maxNativeZoom = 18) {
    if (tileLayerCache.has(key)) return tileLayerCache.get(key);
    const layer = L.tileLayer(url, {
      attribution,
      maxZoom: 19,
      maxNativeZoom,
    });
    tileLayerCache.set(key, layer);
    return layer;
  }

  function setBaseTile(key, url, attribution, maxNativeZoom) {
    if (activeTileKey === key && activeTileLayer) return;
    if (activeTileLayer) {
      map.removeLayer(activeTileLayer);
      activeTileLayer = null;
      activeTileKey = null;
    }
    if (!key) return;
    const nextLayer = getOrCreateTileLayer(key, url, attribution, maxNativeZoom);
    nextLayer.addTo(map);
    nextLayer.bringToBack();
    activeTileLayer = nextLayer;
    activeTileKey = key;
  }

  function clearPlate() {
    if (activePlateLayer) {
      map.removeLayer(activePlateLayer);
      activePlateLayer = null;
      activePlateId = null;
    }
  }

  function clearAtlasLayers() {
    atlasWaterGroup.clearLayers();
    atlasRoadsGroup.clearLayers();
    atlasBoundariesGroup.clearLayers();
    atlasLabelsGroup.clearLayers();
    if (map.hasLayer(graticuleLayer)) {
      map.removeLayer(graticuleLayer);
    }
  }

  // Eagerly warm the fetchJSON cache on page load so switching to Period Atlas is instant (0ms)
  const preloadPaths = [
    "data/physical/period_atlas_context.json",
    "data/physical/hydrography_1802_1886.geojson",
    "data/physical/shoreline_evolution.geojson",
  ];
  if (includeBoundaryVectors) {
    preloadPaths.push(
      "data/boundaries/indigenous_treaties.geojson",
      "data/boundaries/town_of_york_1793_1834.geojson",
      "data/boundaries/annexations_1834_1967.geojson",
      "data/boundaries/metro_municipalities_1954_1997.geojson",
      "data/boundaries/city_boundary_1998_present.geojson"
    );
  }
  if (includeArchivalPlate) {
    preloadPaths.push("data/maps/catalog.json");
  }
  preloadPaths.forEach((p) => {
    safeFetchJSON(p);
  });

  function emitState(info) {
    if (typeof onStateChange === "function") {
      onStateChange(info);
    }
  }

  function renderLakeAndContext(atlasCtx, { showRoads = true, showLabels = true } = {}) {
    if (!atlasCtx) return;

    // 1. Engraved Lake Ontario Water Polygon with subtle coastal contour halo
    if (atlasCtx.lake_ontario) {
      L.geoJSON(atlasCtx.lake_ontario, {
        pane: "atlasWaterPane",
        style: {
          color: "#6b92a6",
          weight: 5,
          opacity: 0.25,
          fillColor: "#c1d6e0",
          fillOpacity: 1,
        },
        interactive: false,
      }).addTo(atlasWaterGroup);

      L.geoJSON(atlasCtx.lake_ontario, {
        pane: "atlasWaterPane",
        style: {
          color: "#4a7388",
          weight: 1.4,
          opacity: 0.85,
          fillOpacity: 0,
        },
        interactive: false,
      }).addTo(atlasWaterGroup);
    }

    // 2. Historically emerging trails, roads, highways & TTC subways
    if (showRoads && Array.isArray(atlasCtx.corridors)) {
      atlasCtx.corridors.forEach((c) => {
        if (currentYear < c.start_year || currentYear > c.end_year) return;
        if (c.kind === "trail") {
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: "#8c6533",
            weight: 2.2,
            opacity: 0.78,
            dashArray: "6 5",
            interactive: false,
          }).addTo(atlasRoadsGroup);
        } else if (c.kind === "road") {
          // Warm parchment casing + vintage ink line
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: "#f5eddc",
            weight: 3.4,
            opacity: 0.85,
            interactive: false,
          }).addTo(atlasRoadsGroup);
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: "#7f6951",
            weight: 1.5,
            opacity: 0.85,
            interactive: false,
          }).addTo(atlasRoadsGroup);
        } else if (c.kind === "highway") {
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: "#f5eddc",
            weight: 4.5,
            opacity: 0.9,
            interactive: false,
          }).addTo(atlasRoadsGroup);
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: "#a87948",
            weight: 2.3,
            opacity: 0.9,
            interactive: false,
          }).addTo(atlasRoadsGroup);
        } else if (c.kind === "subway") {
          L.polyline(c.coords, {
            pane: "atlasRoadsPane",
            color: c.id === "ttc-yonge-subway" ? "#b54526" : "#2e6b4f",
            weight: 2.8,
            opacity: 0.9,
            dashArray: "8 3",
            interactive: false,
          }).addTo(atlasRoadsGroup);
        }
      });
    }

    // 3. Dynamic Period Cartographic Typography
    if (showLabels && Array.isArray(atlasCtx.labels)) {
      atlasCtx.labels.forEach((lbl) => {
        if (currentYear < lbl.min_year || currentYear > lbl.max_year) return;
        const icon = L.divIcon({
          className: `atlas-label atlas-label-${lbl.style}`,
          html: `<span>${lbl.text}</span>`,
          iconSize: null,
        });
        L.marker([lbl.lat, lbl.lon], {
          icon,
          pane: "atlasLabelsPane",
          interactive: false,
          keyboard: false,
        }).addTo(atlasLabelsGroup);
      });
    }
  }

  async function render() {
    const token = ++renderToken;

    if (mode === "modern") {
      mapContainer.classList.remove("is-period-atlas", "is-period-aerial");
      clearAtlasLayers();
      clearPlate();
      setBaseTile(
        "osm_modern",
        OSM_URL,
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        19
      );
      emitState({
        mode: "modern",
        year: currentYear,
        periodLabel: "Modern OpenStreetMap (Archival Tint)",
        hasArchivalPlate: false,
        plateEnabled,
      });
      return;
    }

    if (mode === "aerial") {
      mapContainer.classList.remove("is-period-atlas");
      mapContainer.classList.add("is-period-aerial");
      clearAtlasLayers();
      clearPlate();

      const spec = getAerialSpecForYear(currentYear);
      setBaseTile(spec.id, spec.url, spec.attribution, spec.maxNativeZoom);

      const notePrefix = currentYear < 1931 ? "Earliest aerial (1939) · " : "";
      emitState({
        mode: "aerial",
        year: currentYear,
        periodLabel: `${notePrefix}${spec.label}`,
        hasArchivalPlate: false,
        plateEnabled,
      });

      // Frame the clipped City of Toronto aerial cleanly against Lake Ontario water + serif water label
      const atlasCtx = await safeFetchJSON("data/physical/period_atlas_context.json");
      if (token !== renderToken) return;
      renderLakeAndContext(atlasCtx, { showRoads: false, showLabels: false });
      return;
    }

    // Mode === "period": Museum-Grade Vintage Period Atlas
    mapContainer.classList.remove("is-period-aerial");
    mapContainer.classList.add("is-period-atlas");
    setBaseTile(null); // Pure parchment canvas — zero modern street tiles!
    clearAtlasLayers();
    if (!map.hasLayer(graticuleLayer)) {
      graticuleLayer.addTo(map);
    }

    const baseTitle = getAtlasTitleForYear(currentYear);
    emitState({
      mode: "period",
      year: currentYear,
      periodLabel: baseTitle,
      hasArchivalPlate: includeArchivalPlate && currentYear < 1930,
      plateEnabled,
    });

    // 1. Load core Period Atlas context (Lake Ontario, emerging roads/subways, dynamic serif labels)
    const atlasCtx = await safeFetchJSON("data/physical/period_atlas_context.json");
    if (token !== renderToken) return;
    renderLakeAndContext(atlasCtx, { showRoads: true, showLabels: true });

    // 2. Time-matched 1802–1886 historical hydrography (single closest survey <= year, so marshes & creeks look crisp!)
    if (currentYear <= 1935) {
      const hydro = await safeFetchJSON("data/physical/hydrography_1802_1886.geojson");
      if (token !== renderToken) return;
      if (hydro && Array.isArray(hydro.features)) {
        const availableYears = [...new Set(hydro.features.map((f) => Number(f.properties.start_year || 1802)))].sort(
          (a, b) => a - b
        );
        let bestHydroYear = availableYears[0];
        for (const y of availableYears) {
          if (y <= currentYear) bestHydroYear = y;
        }
        const matchedHydro = hydro.features.filter((f) => Number(f.properties.start_year || 1802) === bestHydroYear);
        L.geoJSON(
          { type: "FeatureCollection", features: matchedHydro },
          {
            pane: "atlasWaterPane",
            style: (feat) => {
              if (feat.properties.feature_kind === "waterbody_or_marsh") {
                return {
                  color: "#528296",
                  weight: 1.1,
                  fillColor: "#9fc0cf",
                  fillOpacity: 0.72,
                };
              }
              return {
                color: "#3f7991",
                weight: 1.6,
                opacity: 0.85,
              };
            },
            interactive: false,
          }
        ).addTo(atlasWaterGroup);
      }
    }

    // 3. Time-matched official shoreline contour (1818–1910)
    if (currentYear <= 1935) {
      const shoreline = await safeFetchJSON("data/physical/shoreline_evolution.geojson");
      if (token !== renderToken) return;
      if (shoreline && Array.isArray(shoreline.features)) {
        const shoreYears = [...new Set(shoreline.features.map((f) => Number(f.properties.start_year || 1818)))].sort(
          (a, b) => a - b
        );
        let bestShoreYear = shoreYears[0];
        for (const y of shoreYears) {
          if (y <= currentYear) bestShoreYear = y;
        }
        const activeShore = shoreline.features.filter((f) => Number(f.properties.start_year || 1818) === bestShoreYear);
        L.geoJSON(
          { type: "FeatureCollection", features: activeShore },
          {
            pane: "atlasWaterPane",
            style: { color: "#2d5c70", weight: 2.0, opacity: 0.88 },
            interactive: false,
          }
        ).addTo(atlasWaterGroup);
      }
    }

    // 4. Optional scanned archival survey plate (pre-1930, toggled on by user)
    if (includeArchivalPlate && plateEnabled && currentYear < 1930) {
      const catalog = await safeFetchJSON("data/maps/catalog.json");
      if (token !== renderToken) return;
      const matchedPlate = findNearestArchivalPlate(catalog, currentYear);
      if (matchedPlate) {
        if (activePlateId !== matchedPlate.id) {
          clearPlate();
          const [minLon, minLat, maxLon, maxLat] = matchedPlate.approx_bbox_wgs84;
          activePlateLayer = L.imageOverlay(
            matchedPlate.local_preview_path,
            [
              [minLat, minLon],
              [maxLat, maxLon],
            ],
            { opacity: currentPlateOpacity, interactive: false }
          ).addTo(map);
          activePlateId = matchedPlate.id;
        }
        emitState({
          mode: "period",
          year: currentYear,
          periodLabel: `${baseTitle} + ${matchedPlate.year} Plate`,
          hasArchivalPlate: true,
          plateEnabled,
        });
      }
    } else {
      clearPlate();
    }

    // 5. Era-specific territory washes (for events.html mini-map; index.html renders its own interactive polygons)
    if (includeBoundaryVectors) {
      if (currentYear < 1834) {
        const treaties = await safeFetchJSON("data/boundaries/indigenous_treaties.geojson");
        if (token !== renderToken) return;
        if (treaties) {
          L.geoJSON(treaties, {
            style: (feat) =>
              feat.geometry.type === "LineString"
                ? { color: "#9b7428", weight: 2.6, dashArray: "6 5", opacity: 0.85 }
                : { color: "#9b7428", weight: 1.3, dashArray: "4 4", fillColor: "#d6b872", fillOpacity: 0.16 },
            pointToLayer: () => null,
            interactive: false,
          }).addTo(atlasBoundariesGroup);
        }
        if (currentYear >= 1793) {
          const york = await safeFetchJSON("data/boundaries/town_of_york_1793_1834.geojson");
          if (token !== renderToken) return;
          if (york) {
            L.geoJSON(
              {
                type: "FeatureCollection",
                features: york.features.filter((f) => (f.properties.start_year || 0) <= currentYear),
              },
              {
                style: { color: "#8c2f14", weight: 2, fillColor: "#c75d3b", fillOpacity: 0.42 },
                interactive: false,
              }
            ).addTo(atlasBoundariesGroup);
          }
        }
      } else if (currentYear < 1998) {
        if (currentYear >= 1954) {
          const metro = await safeFetchJSON("data/boundaries/metro_municipalities_1954_1997.geojson");
          if (token !== renderToken) return;
          if (metro) {
            L.geoJSON(metro, {
              style: { color: "#2b6777", weight: 1.6, fillColor: "#9cc1c9", fillOpacity: 0.22 },
              interactive: false,
            }).addTo(atlasBoundariesGroup);
          }
        }
        const annex = await safeFetchJSON("data/boundaries/annexations_1834_1967.geojson");
        if (token !== renderToken) return;
        if (annex) {
          const activeAnnex = annex.features.filter(
            (f) => f.properties.start_year !== null && f.properties.start_year <= currentYear
          );
          L.geoJSON(
            { type: "FeatureCollection", features: activeAnnex },
            {
              style: { color: "#9c3d20", weight: 1.1, fillColor: "#cf6b49", fillOpacity: 0.30 },
              interactive: false,
            }
          ).addTo(atlasBoundariesGroup);
        }
      } else {
        const amalg = await safeFetchJSON("data/boundaries/city_boundary_1998_present.geojson");
        if (token !== renderToken) return;
        if (amalg) {
          L.geoJSON(amalg, {
            style: { color: "#23394a", weight: 2.0, fillColor: "#9cc1c9", fillOpacity: 0.16 },
            interactive: false,
          }).addTo(atlasBoundariesGroup);
        }
      }
    }
  }

  // Initial render
  render();

  return {
    setMode(nextMode) {
      if (nextMode !== "modern" && nextMode !== "period" && nextMode !== "aerial") return;
      if (mode === nextMode) return;
      mode = nextMode;
      render();
    },
    setYear(year) {
      const y = Number(year);
      if (!Number.isFinite(y)) return;
      currentYear = y;
      if (mode === "period" || mode === "aerial") {
        render();
      }
    },
    setPlateVisible(visible) {
      plateEnabled = Boolean(visible);
      if (mode === "period") {
        render();
      }
    },
    setPlateOpacity(opacity) {
      currentPlateOpacity = Math.max(0.1, Math.min(1, Number(opacity)));
      if (activePlateLayer) {
        activePlateLayer.setOpacity(currentPlateOpacity);
      }
    },
    getMode() {
      return mode;
    },
  };
}
