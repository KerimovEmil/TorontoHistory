/**
 * Reusable Historical Period Map Engine for TorontoHistory.
 *
 * Built once and shared across events.html, index.html, and any future Leaflet view.
 * Switches cleanly between:
 *   - "modern": Archival-styled OpenStreetMap street basemap (current Toronto orientation)
 *   - "period": Time-accurate regional map for year Y:
 *       * Pre-1793 to 1929: Official City of Toronto Bare-Earth LiDAR Hillshade
 *         (strips away modern roads/buildings) + historical hydrography, time-matched
 *         shoreline surveys, era boundaries/streetcars, and an optional georeferenced
 *         archival survey plate over the downtown harbourfront.
 *       * 1930–2025: Official City of Toronto historical aerial orthophotos
 *         (1939, 1954, 1965, 1978, 1999, 2015, 2025) from gis.toronto.ca/arcgis/rest/services/basemap
 *         layered over a subtle muted regional context underlay outside city limits.
 */

import { fetchJSON } from "./dataLoader.js";

const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const COT_BASE = "https://gis.toronto.ca/arcgis/rest/services/basemap";

const PERIOD_TILE_SPECS = [
  {
    id: "lidar_bare_earth",
    minYear: -10000,
    maxYear: 1929,
    kind: "terrain",
    url: `${COT_BASE}/cot_LiDAR_2015_Hillshade_BareEarth/MapServer/tile/{z}/{y}/{x}`,
    label: "Bare-Earth Terrain & Historical Cartography",
    attribution: "City of Toronto LiDAR & Historical Archives",
    maxNativeZoom: 18,
  },
  {
    id: "aerial_1939",
    minYear: 1930,
    maxYear: 1949,
    kind: "aerial",
    url: `${COT_BASE}/cot_historic_aerial_1939/MapServer/tile/{z}/{y}/{x}`,
    label: "1939 City of Toronto Historic Aerial (40cm)",
    attribution: "City of Toronto 1939 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1954",
    minYear: 1950,
    maxYear: 1960,
    kind: "aerial",
    url: `${COT_BASE}/cot_historic_aerial_1954/MapServer/tile/{z}/{y}/{x}`,
    label: "1954 City of Toronto Historic Aerial (Metro Era)",
    attribution: "City of Toronto 1954 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1965",
    minYear: 1961,
    maxYear: 1972,
    kind: "aerial",
    url: `${COT_BASE}/cot_historic_aerial_1965/MapServer/tile/{z}/{y}/{x}`,
    label: "1965 City of Toronto Historic Aerial",
    attribution: "City of Toronto 1965 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "aerial_1978",
    minYear: 1973,
    maxYear: 1994,
    kind: "aerial",
    url: `${COT_BASE}/cot_historic_aerial_1978/MapServer/tile/{z}/{y}/{x}`,
    label: "1978 City of Toronto Historic Aerial",
    attribution: "City of Toronto 1978 Historic Aerial",
    maxNativeZoom: 17,
  },
  {
    id: "ortho_1999",
    minYear: 1995,
    maxYear: 2010,
    kind: "aerial",
    url: `${COT_BASE}/cot_ortho_1999_greyscale_15cm/MapServer/tile/{z}/{y}/{x}`,
    label: "1999 City of Toronto Orthophoto (Amalgamation Era)",
    attribution: "City of Toronto 1999 Orthophoto",
    maxNativeZoom: 18,
  },
  {
    id: "ortho_2015",
    minYear: 2011,
    maxYear: 2019,
    kind: "aerial",
    url: `${COT_BASE}/cot_ortho_2015_color_8cm/MapServer/tile/{z}/{y}/{x}`,
    label: "2015 City of Toronto Color Orthophoto",
    attribution: "City of Toronto 2015 Orthophoto",
    maxNativeZoom: 18,
  },
  {
    id: "ortho_2025",
    minYear: 2020,
    maxYear: 2100,
    kind: "aerial",
    url: `${COT_BASE}/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{y}/{x}`,
    label: "2025 City of Toronto Color Orthophoto (8cm)",
    attribution: "City of Toronto 2025 Orthophoto",
    maxNativeZoom: 18,
  },
];

async function safeFetchJSON(path) {
  try {
    return await fetchJSON(path);
  } catch (err) {
    console.warn(`PeriodMapEngine: optional layer unavailable (${path}):`, err.message);
    return null;
  }
}

function getTileSpecForYear(year) {
  for (const spec of PERIOD_TILE_SPECS) {
    if (year >= spec.minYear && year <= spec.maxYear) return spec;
  }
  return PERIOD_TILE_SPECS[PERIOD_TILE_SPECS.length - 1];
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

/**
 * Attach a reusable Modern / Period basemap controller to any Leaflet map.
 */
export function createPeriodMapController(map, options = {}) {
  const {
    initialMode = "modern",
    initialYear = 1912,
    includeBoundaryVectors = true,
    includeArchivalPlate = true,
    plateOpacity = 0.48,
    onStateChange = null,
  } = options;

  let mode = initialMode;
  let currentYear = initialYear;
  let plateEnabled = includeArchivalPlate;
  let currentPlateOpacity = plateOpacity;
  let activeTileKey = null;
  let activeTileLayer = null;
  let underlayLayer = null;
  let activePlateLayer = null;
  let activePlateId = null;
  let renderToken = 0;

  const tileLayerCache = new Map();
  const periodVectorGroup = L.layerGroup().addTo(map);
  const mapContainer = map.getContainer();

  function getOrCreateTileLayer(key, url, attribution, maxNativeZoom = 18, extraOpts = {}) {
    if (tileLayerCache.has(key)) return tileLayerCache.get(key);
    const layer = L.tileLayer(url, {
      attribution,
      maxZoom: 19,
      maxNativeZoom,
      ...extraOpts,
    });
    tileLayerCache.set(key, layer);
    return layer;
  }

  function setUnderlayVisible(visible) {
    if (visible) {
      if (!underlayLayer) {
        underlayLayer = L.tileLayer(OSM_URL, {
          maxZoom: 19,
          opacity: 0.24,
          zIndex: 1,
        });
      }
      if (!map.hasLayer(underlayLayer)) {
        underlayLayer.addTo(map);
        underlayLayer.bringToBack();
      }
    } else if (underlayLayer && map.hasLayer(underlayLayer)) {
      map.removeLayer(underlayLayer);
    }
  }

  function swapBaseTile(key, url, attribution, maxNativeZoom, zIndex = 2) {
    if (activeTileKey === key && activeTileLayer) return;
    if (activeTileLayer) {
      map.removeLayer(activeTileLayer);
    }
    const nextLayer = getOrCreateTileLayer(key, url, attribution, maxNativeZoom, { zIndex });
    nextLayer.addTo(map);
    if (zIndex === 1) {
      nextLayer.bringToBack();
    }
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

  function emitState(info) {
    if (typeof onStateChange === "function") {
      onStateChange(info);
    }
  }

  async function render() {
    const token = ++renderToken;

    if (mode === "modern") {
      mapContainer.classList.remove("is-period-aerial", "is-period-terrain");
      setUnderlayVisible(false);
      swapBaseTile(
        "osm_modern",
        OSM_URL,
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        19,
        1
      );
      periodVectorGroup.clearLayers();
      clearPlate();
      emitState({
        mode: "modern",
        year: currentYear,
        kind: "modern",
        periodLabel: "Modern OpenStreetMap (Archival Tint)",
        hasArchivalPlate: false,
        plateTitle: null,
        plateEnabled,
      });
      return;
    }

    // Period Map Mode
    const spec = getTileSpecForYear(currentYear);
    mapContainer.classList.toggle("is-period-terrain", spec.kind === "terrain");
    mapContainer.classList.toggle("is-period-aerial", spec.kind === "aerial");

    // Keep subtle regional underlay for clipped City of Toronto aerials so Lake Ontario & suburbs remain legible
    setUnderlayVisible(spec.kind === "aerial");
    swapBaseTile(spec.id, spec.url, spec.attribution, spec.maxNativeZoom, 2);

    // Emit immediate status update before fetching any optional vector layers
    emitState({
      mode: "period",
      year: currentYear,
      kind: spec.kind,
      periodLabel: spec.label,
      hasArchivalPlate: spec.kind === "terrain" && includeArchivalPlate,
      plateTitle: null,
      plateEnabled,
    });

    periodVectorGroup.clearLayers();

    // 1. Pre-1930 Archival Survey Plate (lightweight single catalog.json fetch)
    let matchedPlate = null;
    if (spec.kind === "terrain" && includeArchivalPlate) {
      const catalog = await safeFetchJSON("data/maps/catalog.json");
      if (token !== renderToken) return;
      matchedPlate = findNearestArchivalPlate(catalog, currentYear);
      if (plateEnabled && matchedPlate) {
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
        } else if (activePlateLayer) {
          activePlateLayer.setOpacity(currentPlateOpacity);
        }
      } else {
        clearPlate();
      }

      if (matchedPlate) {
        emitState({
          mode: "period",
          year: currentYear,
          kind: spec.kind,
          periodLabel: plateEnabled ? `${spec.label} + ${matchedPlate.year} Survey Plate` : spec.label,
          hasArchivalPlate: true,
          plateTitle: `${matchedPlate.year} ${matchedPlate.cartographer}`,
          plateEnabled,
        });
      }
    } else {
      clearPlate();
    }

    // 2. Pre-1930 Natural Hydrography & Time-Matched Shoreline (fetched sequentially to avoid burst limits)
    if (spec.kind === "terrain") {
      const hydrography = await safeFetchJSON("data/physical/hydrography_1802_1886.geojson");
      if (token !== renderToken) return;
      if (hydrography) {
        L.geoJSON(hydrography, {
          style: { color: "#1d637d", weight: 1.8, fillColor: "#74aec2", fillOpacity: 0.35 },
          interactive: false,
        }).addTo(periodVectorGroup);
      }

      const shoreline = await safeFetchJSON("data/physical/shoreline_evolution.geojson");
      if (token !== renderToken) return;
      if (shoreline) {
        const shorelineFeats = shoreline.features.filter((f) => {
          const sy = Number(f.properties.start_year || 1818);
          return currentYear < 1818 ? sy === 1818 : sy <= currentYear;
        });
        if (shorelineFeats.length) {
          const latestShoreYear = Math.max(...shorelineFeats.map((f) => Number(f.properties.start_year || 1818)));
          const activeShore = shorelineFeats.filter((f) => Number(f.properties.start_year || 1818) === latestShoreYear);
          L.geoJSON(
            { type: "FeatureCollection", features: activeShore },
            {
              style: { color: "#174f63", weight: 2.5, opacity: 0.9 },
              interactive: false,
            }
          ).addTo(periodVectorGroup);
        }
      }
    }

    // 3. Era-specific boundary polygon context (only on pages like events.html where includeBoundaryVectors is true)
    if (includeBoundaryVectors) {
      if (currentYear < 1834) {
        const treaties = await safeFetchJSON("data/boundaries/indigenous_treaties.geojson");
        if (token !== renderToken) return;
        if (treaties) {
          L.geoJSON(treaties, {
            style: (feat) =>
              feat.geometry.type === "LineString"
                ? { color: "#9b7428", weight: 2.8, dashArray: "6 4" }
                : { color: "#9b7428", weight: 1.4, dashArray: "4 4", fillColor: "#c9a24b", fillOpacity: 0.14 },
            pointToLayer: () => null,
            interactive: false,
          }).addTo(periodVectorGroup);
        }
        if (currentYear >= 1793) {
          const townOfYork = await safeFetchJSON("data/boundaries/town_of_york_1793_1834.geojson");
          if (token !== renderToken) return;
          if (townOfYork) {
            L.geoJSON(
              {
                type: "FeatureCollection",
                features: townOfYork.features.filter((f) => (f.properties.start_year || 0) <= currentYear),
              },
              {
                style: { color: "#8a2c12", weight: 2.2, fillColor: "#b54526", fillOpacity: 0.34 },
                interactive: false,
              }
            ).addTo(periodVectorGroup);
          }
        }
      } else if (currentYear < 1998) {
        if (currentYear >= 1954) {
          const metroMunis = await safeFetchJSON("data/boundaries/metro_municipalities_1954_1997.geojson");
          if (token !== renderToken) return;
          if (metroMunis) {
            L.geoJSON(metroMunis, {
              style: { color: "#e8b95b", weight: 1.8, fillColor: "#1c6b78", fillOpacity: 0.08 },
              interactive: false,
            }).addTo(periodVectorGroup);
          }
        }
        const annexations = await safeFetchJSON("data/boundaries/annexations_1834_1967.geojson");
        if (token !== renderToken) return;
        if (annexations) {
          const activeAnnex = annexations.features.filter(
            (f) => f.properties.start_year !== null && f.properties.start_year <= currentYear
          );
          L.geoJSON(
            { type: "FeatureCollection", features: activeAnnex },
            {
              style: {
                color: spec.kind === "aerial" ? "#f4d28b" : "#8a2c12",
                weight: 1.4,
                fillColor: "#b54526",
                fillOpacity: spec.kind === "aerial" ? 0.1 : 0.22,
              },
              interactive: false,
            }
          ).addTo(periodVectorGroup);
        }
      } else {
        const amalgamated = await safeFetchJSON("data/boundaries/city_boundary_1998_present.geojson");
        if (token !== renderToken) return;
        if (amalgamated) {
          L.geoJSON(amalgamated, {
            style: { color: "#f4d28b", weight: 2.2, fillOpacity: 0.04 },
            interactive: false,
          }).addTo(periodVectorGroup);
        }
      }
    }
  }

  // Initial render
  render();

  return {
    setMode(nextMode) {
      if (nextMode !== "modern" && nextMode !== "period") return;
      if (mode === nextMode) return;
      mode = nextMode;
      render();
    },
    setYear(year) {
      const y = Number(year);
      if (!Number.isFinite(y)) return;
      currentYear = y;
      if (mode === "period") {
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
