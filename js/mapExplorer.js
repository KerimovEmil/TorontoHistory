import { fetchJSON } from "./dataLoader.js";
import { createPeriodMapController } from "./periodMapEngine.js";

const TORONTO_CENTER = [43.685, -79.383];
const DEFAULT_ZOOM = 11;

const ERA_SHORT_LABELS = [
  { year: 1787, label: "Pre-1793 Treaties" },
  { year: 1793, label: "1793 York" },
  { year: 1834, label: "1834 Incorporation" },
  { year: 1889, label: "1883–1889 Expansion" },
  { year: 1912, label: "1912 Great Annexations" },
  { year: 1967, label: "1954–1997 Metro" },
  { year: 2021, label: "1998+ Amalgamated" },
];

export function initMapExplorer(datasets) {
  const { erasIndex, treaties, townOfYork, annexations, metroMunis, amalgamated, population, sourceMap } = datasets;

  const map = L.map("toronto-map", {
    center: TORONTO_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: true,
    scrollWheelZoom: true,
  });

  // Reusable Modern / Period Atlas / Historic Aerial Engine
  const mainStatusEl = document.getElementById("main-period-status");
  const btnModern = document.getElementById("main-basemap-modern");
  const btnPeriod = document.getElementById("main-basemap-period");
  const btnAerial = document.getElementById("main-basemap-aerial");

  const periodMap = createPeriodMapController(map, {
    initialMode: "modern",
    initialYear: 1912,
    includeBoundaryVectors: false,
    includeArchivalPlate: false,
    onStateChange(info) {
      if (mainStatusEl) {
        mainStatusEl.textContent = info.periodLabel;
        mainStatusEl.classList.toggle("is-period", info.mode !== "modern");
      }
    },
  });

  const mainBasemapBtns = [btnModern, btnPeriod, btnAerial];
  mainBasemapBtns.forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      const next = btn.dataset.basemap;
      mainBasemapBtns.forEach((b) => b?.classList.toggle("active", b.dataset.basemap === next));
      periodMap.setMode(next);
    });
  });

  const activeLayerGroup = L.layerGroup().addTo(map);
  const optionalLayers = new Map();
  let eventMarker = null;
  let rasterOverlay = null;

  // UI elements
  const yearSlider = document.getElementById("year-slider");
  const yearDisplay = document.getElementById("active-year-display");
  const eraTag = document.getElementById("active-era-tag");
  const eraTitle = document.getElementById("era-title");
  const eraDesc = document.getElementById("era-description");
  const statOldPop = document.getElementById("stat-old-pop");
  const statModernPop = document.getElementById("stat-modern-pop");
  const inspector = document.getElementById("feature-inspector");
  const btnPlay = document.getElementById("btn-play-pause");
  const playIcon = document.getElementById("play-icon");
  const playLabel = document.getElementById("play-label");
  const btnReset = document.getElementById("btn-reset-view");
  const quickTabsEl = document.getElementById("era-quick-tabs");

  const overlayBox = document.getElementById("raster-overlay-control");
  const overlayNameEl = document.getElementById("overlay-map-name");
  const overlayOpacityEl = document.getElementById("overlay-opacity");
  const btnClearOverlay = document.getElementById("btn-clear-overlay");

  // Build quick era tabs
  quickTabsEl.innerHTML = "";
  ERA_SHORT_LABELS.forEach((tab) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "era-tab-btn";
    b.textContent = tab.label;
    b.dataset.year = String(tab.year);
    b.addEventListener("click", () => {
      stopAnimation();
      setYear(tab.year, true);
    });
    quickTabsEl.appendChild(b);
  });

  function formatCitations(sourceIds = []) {
    if (!sourceIds.length) return "";
    return sourceIds
      .map((id) => {
        const s = sourceMap.get(id);
        if (!s) return id;
        return `<a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>`;
      })
      .join(" · ");
  }

  function inspectFeature(props, layerLabel) {
    const yrRange =
      props.start_year && props.end_year && props.start_year !== props.end_year
        ? `${props.start_year}–${props.end_year}`
        : props.start_year || props.start_date || "Historical";
    const metaParts = [layerLabel, yrRange];
    if (props.precision) metaParts.push(props.precision.replaceAll("_", " "));
    inspector.innerHTML = `
      <div class="inspector-title">${props.name || "Historical Feature"}</div>
      <div class="inspector-meta">${metaParts.join(" · ")}</div>
      ${props.notes ? `<p style="margin-bottom:0.4rem;">${props.notes}</p>` : ""}
      <div style="font-size:0.75rem;color:#4a5966;"><strong>Sources:</strong> ${formatCitations(props.source_ids)}</div>
    `;
  }

  function getNearestPop(year, defId) {
    const series = population.records.filter((r) => r.boundary_definition_id === defId);
    if (!series.length) return null;
    let best = null;
    let bestDist = Infinity;
    for (const r of series) {
      const d = Math.abs(r.year - year);
      if (d < bestDist && d <= 12) {
        best = r;
        bestDist = d;
      }
    }
    return best;
  }

  function findEra(year) {
    for (const era of erasIndex.eras) {
      const end = era.end_year ?? 9999;
      if (year >= era.start_year && year <= end) return era;
    }
    return erasIndex.eras[erasIndex.eras.length - 1];
  }

  function renderBoundariesForYear(year) {
    activeLayerGroup.clearLayers();

    // 1. Pre-1834: Treaties, Indigenous sites, and Town of York
    if (year < 1834) {
      L.geoJSON(treaties, {
        style: (feat) => {
          if (feat.geometry.type === "LineString") {
            return { color: "#9b7428", weight: 3.5, dashArray: "6 5" };
          }
          return {
            color: "#9b7428",
            weight: 1.8,
            dashArray: "5 4",
            fillColor: "#c9a24b",
            fillOpacity: 0.16,
          };
        },
        pointToLayer: (_feat, latlng) =>
          L.circleMarker(latlng, {
            radius: 7,
            color: "#13202c",
            weight: 2,
            fillColor: "#b54526",
            fillOpacity: 0.9,
          }),
        onEachFeature: (feat, layer) => {
          layer.bindTooltip(feat.properties.name, { sticky: true });
          layer.on("click", () => inspectFeature(feat.properties, "Indigenous & Treaties"));
        },
      }).addTo(activeLayerGroup);

      if (year >= 1793) {
        const yorkFiltered = {
          type: "FeatureCollection",
          features: townOfYork.features.filter((f) => (f.properties.start_year || 0) <= year),
        };
        L.geoJSON(yorkFiltered, {
          style: {
            color: "#8a2c12",
            weight: 2.5,
            fillColor: "#b54526",
            fillOpacity: 0.48,
          },
          onEachFeature: (feat, layer) => {
            layer.bindTooltip(feat.properties.name, { sticky: true });
            layer.on("click", () => inspectFeature(feat.properties, "Town of York"));
          },
        }).addTo(activeLayerGroup);
      }
      return;
    }

    // 2. 1834–1997: Cumulative Old Toronto Annexations
    if (year >= 1834 && year < 1998) {
      // Show Metro 6 municipalities as context from 1954 onward
      if (year >= 1954) {
        L.geoJSON(metroMunis, {
          style: {
            color: "#1c6b78",
            weight: 2,
            fillColor: "#1c6b78",
            fillOpacity: 0.14,
          },
          onEachFeature: (feat, layer) => {
            layer.bindTooltip(`Metro Municipality: ${feat.properties.name}`, { sticky: true });
            layer.on("click", () => inspectFeature(feat.properties, "Metropolitan Toronto"));
          },
        }).addTo(activeLayerGroup);
      }

      const activeAnnex = {
        type: "FeatureCollection",
        features: annexations.features.filter((f) => {
          const sy = f.properties.start_year;
          return sy !== null && sy <= year;
        }),
      };

      L.geoJSON(activeAnnex, {
        style: (feat) => {
          const sy = feat.properties.start_year;
          const isRecent = year - sy <= 3 && year <= 1970;
          return {
            color: isRecent ? "#7c220c" : "#b54526",
            weight: isRecent ? 2.4 : 1.1,
            fillColor: "#b54526",
            fillOpacity: isRecent ? 0.65 : 0.28,
          };
        },
        onEachFeature: (feat, layer) => {
          const p = feat.properties;
          layer.bindTooltip(`${p.name} (${p.start_date || p.start_year})`, { sticky: true });
          layer.on("click", () => inspectFeature(p, "Old Toronto Annexation"));
        },
      }).addTo(activeLayerGroup);
      return;
    }

    // 3. 1998–Present: Unified Amalgamated City of Toronto + Former Metro ghost outlines
    L.geoJSON(metroMunis, {
      style: {
        color: "#1c6b78",
        weight: 1.3,
        dashArray: "4 4",
        fillColor: "#1c6b78",
        fillOpacity: 0.08,
      },
      onEachFeature: (feat, layer) => {
        layer.bindTooltip(`Former Municipality: ${feat.properties.name} (pre-1998)`, { sticky: true });
        layer.on("click", () => inspectFeature(feat.properties, "Former Metro Municipality"));
      },
    }).addTo(activeLayerGroup);

    L.geoJSON(amalgamated, {
      style: {
        color: "#13202c",
        weight: 2.8,
        fillColor: "#1c6b78",
        fillOpacity: 0.12,
      },
      interactive: false,
    }).addTo(activeLayerGroup);
  }

  function setYear(year, adjustZoom = false) {
    year = Math.max(1787, Math.min(2025, Number(year)));
    yearSlider.value = String(year);
    yearDisplay.textContent = String(year);

    const era = findEra(year);
    eraTag.textContent = era.end_year ? `${Math.max(1787, era.start_year)}–${era.end_year}` : `${era.start_year}–Present`;
    eraTitle.textContent = era.label;
    eraDesc.textContent = era.description;

    // Update disambiguated population readouts
    const oldPop = year < 1834 ? getNearestPop(year, "town_of_york") : getNearestPop(year, "old_toronto_contemporaneous");
    const modPop = getNearestPop(year, "metro_amalgamated_footprint");
    statOldPop.textContent = oldPop ? `${oldPop.population.toLocaleString()} (${oldPop.year})` : "—";
    statModernPop.textContent = modPop ? `${modPop.population.toLocaleString()} (${modPop.year})` : "—";

    // Highlight active quick tab
    quickTabsEl.querySelectorAll(".era-tab-btn").forEach((btn) => {
      const ty = Number(btn.dataset.year);
      btn.classList.toggle("active", Math.abs(ty - year) <= 10 || (ty === 2021 && year >= 1998));
    });

    periodMap.setYear(year);
    renderBoundariesForYear(year);

    if (adjustZoom) {
      if (year < 1834) {
        map.flyTo([43.650, -79.380], 13, { duration: 0.7 });
      } else if (year < 1954) {
        map.flyTo([43.672, -79.392], 12, { duration: 0.7 });
      } else {
        map.flyTo([43.715, -79.375], 11, { duration: 0.7 });
      }
    }
  }

  // Animation loop
  let animTimer = null;
  function stopAnimation() {
    if (animTimer !== null) {
      clearInterval(animTimer);
      animTimer = null;
      playIcon.innerHTML = "&#9654;";
      playLabel.textContent = "Play Evolution";
    }
  }

  function startAnimation() {
    let cur = Number(yearSlider.value);
    if (cur >= 2021) cur = 1787;
    playIcon.innerHTML = "&#9646;&#9646;";
    playLabel.textContent = "Pause";
    animTimer = setInterval(() => {
      const step = cur < 1834 ? 4 : cur < 1915 ? 2 : 4;
      cur += step;
      if (cur >= 2025) {
        setYear(2025, false);
        stopAnimation();
        return;
      }
      setYear(cur, false);
    }, 260);
  }

  btnPlay.addEventListener("click", () => {
    if (animTimer !== null) stopAnimation();
    else startAnimation();
  });

  yearSlider.addEventListener("input", (e) => {
    stopAnimation();
    setYear(Number(e.target.value), false);
  });

  btnReset.addEventListener("click", () => {
    stopAnimation();
    map.flyTo(TORONTO_CENTER, DEFAULT_ZOOM, { duration: 0.6 });
    if (eventMarker) {
      map.removeLayer(eventMarker);
      eventMarker = null;
    }
  });

  // Lazy-loaded optional overlays
  const OVERLAY_SPECS = {
    "toggle-shoreline": {
      path: "data/physical/shoreline_evolution.geojson",
      label: "Shoreline Evolution",
      style: { color: "#1c6b78", weight: 2.2, opacity: 0.85 },
    },
    "toggle-wards": {
      path: "data/boundaries/wards_1834_1914.geojson",
      label: "Historical Ward",
      style: { color: "#9b7428", weight: 1.4, fillColor: "#9b7428", fillOpacity: 0.1 },
    },
    "toggle-streetcars": {
      path: "data/physical/streetcar_routes_1861_1961.geojson",
      label: "Historical Streetcar Route",
      style: { color: "#c43c2b", weight: 1.7, opacity: 0.72 },
    },
    "toggle-lost-rivers": {
      path: "data/physical/lost_rivers.geojson",
      label: "Lost River (CC-BY-NC-SA)",
      style: { color: "#2c7bb6", weight: 2.1, dashArray: "3 3", opacity: 0.85 },
    },
    "toggle-hcd": {
      path: "data/physical/heritage_conservation_districts.geojson",
      label: "Heritage Conservation District",
      style: { color: "#2e6b4f", weight: 2, fillColor: "#2e6b4f", fillOpacity: 0.25 },
    },
    "toggle-neighbourhoods": {
      path: "data/boundaries/neighbourhoods_modern.geojson",
      label: "Modern Neighbourhood",
      style: { color: "#5a6c7d", weight: 1, fillColor: "#5a6c7d", fillOpacity: 0.06 },
    },
  };

  Object.entries(OVERLAY_SPECS).forEach(([checkboxId, spec]) => {
    const cb = document.getElementById(checkboxId);
    if (!cb) return;
    cb.addEventListener("change", async () => {
      if (cb.checked) {
        if (!optionalLayers.has(checkboxId)) {
          cb.disabled = true;
          try {
            const gj = await fetchJSON(spec.path);
            const layer = L.geoJSON(gj, {
              style: spec.style,
              onEachFeature: (feat, lyr) => {
                lyr.bindTooltip(feat.properties.name || spec.label, { sticky: true });
                lyr.on("click", () => inspectFeature(feat.properties, spec.label));
              },
            });
            optionalLayers.set(checkboxId, layer);
          } finally {
            cb.disabled = false;
          }
        }
        optionalLayers.get(checkboxId).addTo(map);
      } else if (optionalLayers.has(checkboxId)) {
        map.removeLayer(optionalLayers.get(checkboxId));
      }
    });
  });

  // Archival raster map overlay projection
  function projectArchivalMap(mapEntry) {
    if (rasterOverlay) {
      map.removeLayer(rasterOverlay);
    }
    const [minLon, minLat, maxLon, maxLat] = mapEntry.approx_bbox_wgs84;
    const bounds = [
      [minLat, minLon],
      [maxLat, maxLon],
    ];
    const opacity = Number(overlayOpacityEl.value);
    rasterOverlay = L.imageOverlay(mapEntry.local_preview_path, bounds, { opacity, interactive: false }).addTo(map);
    overlayNameEl.textContent = `${mapEntry.year} ${mapEntry.cartographer}`;
    overlayBox.hidden = false;
    stopAnimation();
    setYear(mapEntry.year, false);
    map.flyToBounds(bounds, { padding: [24, 24], duration: 0.8 });
    document.getElementById("atlas").scrollIntoView({ behavior: "smooth" });
  }

  overlayOpacityEl.addEventListener("input", () => {
    if (rasterOverlay) rasterOverlay.setOpacity(Number(overlayOpacityEl.value));
  });

  btnClearOverlay.addEventListener("click", () => {
    if (rasterOverlay) {
      map.removeLayer(rasterOverlay);
      rasterOverlay = null;
    }
    overlayBox.hidden = true;
  });

  function focusEvent(ev) {
    stopAnimation();
    const targetYear = Math.max(1787, Math.min(2025, ev.start_year));
    setYear(targetYear, false);
    if (ev.location) {
      const { lat, lon, label } = ev.location;
      if (eventMarker) map.removeLayer(eventMarker);
      eventMarker = L.circleMarker([lat, lon], {
        radius: 10,
        color: "#13202c",
        weight: 2.5,
        fillColor: "#b54526",
        fillOpacity: 0.9,
      })
        .addTo(map)
        .bindPopup(`<strong>${ev.title}</strong><br/><small>${ev.date_display} · ${label}</small>`)
        .openPopup();
      map.flyTo([lat, lon], 13, { duration: 0.8 });
    }
    inspectFeature(
      {
        name: ev.title,
        start_year: ev.date_display,
        notes: ev.summary,
        source_ids: ev.source_ids,
      },
      "Timeline Milestone"
    );
    document.getElementById("atlas").scrollIntoView({ behavior: "smooth" });
  }

  // Initial state: 1912 Great Annexation peak (visually compelling default)
  setYear(1912, false);

  return { setYear, focusEvent, projectArchivalMap };
}
