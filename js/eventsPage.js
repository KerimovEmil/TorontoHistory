import { fetchJSON } from "./dataLoader.js";
import { createPeriodMapController } from "./periodMapEngine.js";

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

const CATEGORY_COLORS = {
  people_and_namesakes: "#9b7428",
  indigenous_and_treaties: "#2e6b4f",
  governance_and_borders: "#13202c",
  demographics_and_culture: "#7b4b7a",
  infrastructure_and_transit: "#1c6b78",
  shoreline_and_environment: "#2c7da0",
  economy_and_architecture: "#b54526",
  disasters_and_turning_points: "#c0392b",
};

const ERA_TITLES = {
  pre_1793_indigenous: "Pre-1793 · Indigenous Homelands, French Forts & Treaties",
  "1793_1834_town_of_york": "1793–1834 · Muddy York, War of 1812 & Early Land Grants",
  "1834_1882_early_city": "1834–1882 · Incorporation, Rebellion, Railways & Victorian City",
  "1883_1914_great_annexations": "1883–1914 · Yorkville Annexation, Great Fire & Streetcar Boom",
  "1915_1953_interwar_consolidation": "1915–1953 · Interwar Landmarks, Harbourfront & Reform",
  "1954_1997_metro_toronto": "1954–1997 · Metro Toronto, Subway & Canada's #1 Metropolis",
  "1998_present_amalgamated": "1998–Present · Amalgamated City & 21st-Century Transformation",
};

const ERA_SHORT = {
  pre_1793_indigenous: "Pre-1793",
  "1793_1834_town_of_york": "1793–1834",
  "1834_1882_early_city": "1834–1882",
  "1883_1914_great_annexations": "1883–1914",
  "1915_1953_interwar_consolidation": "1915–1953",
  "1954_1997_metro_toronto": "1954–1997",
  "1998_present_amalgamated": "1998–Now",
};

// Map each era to its most resonant archival vignette
const ERA_TO_VIGNETTE = {
  pre_1793_indigenous: "vignette-tkaronto",
  "1793_1834_town_of_york": "vignette-muddy-york",
  "1834_1882_early_city": "vignette-muddy-york",
  "1883_1914_great_annexations": "vignette-toronto-the-good",
  "1915_1953_interwar_consolidation": "vignette-toronto-the-good",
  "1954_1997_metro_toronto": "vignette-montreal-to-toronto",
  "1998_present_amalgamated": "vignette-montreal-to-toronto",
};

const RIBBON_MIN_YEAR = 1720;
const RIBBON_MAX_YEAR = 2025;

async function initEventsPage() {
  const [timelineData, namesakesData, vignettesData, registry] = await Promise.all([
    fetchJSON("data/timeline/events.json"),
    fetchJSON("data/timeline/namesakes.json"),
    fetchJSON("data/timeline/vignettes.json"),
    fetchJSON("sources/registry.json"),
  ]);

  const sourceMap = new Map(registry.sources.map((s) => [s.id, s]));
  const vignettes = vignettesData.vignettes || [];
  const vignetteMap = new Map(vignettes.map((v) => [v.id, v]));

  document.getElementById("metric-event-count").innerHTML = `${timelineData.events.length} <span class="metric-unit">cited</span>`;
  document.getElementById("metric-namesake-count").innerHTML = `${namesakesData.namesakes.length} <span class="metric-unit">profiles</span>`;
  document.getElementById("metric-vignette-count").innerHTML = `${vignettes.length} <span class="metric-unit">stories</span>`;

  const filterBar = document.getElementById("events-filter-bar");
  const chapterBar = document.getElementById("chapter-jump-bar");
  const ribbonTrack = document.getElementById("density-ribbon-track");
  const ribbonPreview = document.getElementById("density-ribbon-preview");
  const storyExhibition = document.getElementById("story-exhibition");
  const storyChronicle = document.getElementById("story-chronicle");
  const container = document.getElementById("events-container");
  const searchInput = document.getElementById("events-search");

  const btnStory = document.getElementById("btn-view-story");
  const btnTimeline = document.getElementById("btn-view-timeline");
  const btnGrid = document.getElementById("btn-view-grid");

  // Sticky stage elements
  const stageYear = document.getElementById("story-active-year");
  const stageEra = document.getElementById("story-active-era");
  const stageTitle = document.getElementById("story-active-title");
  const stageLoc = document.getElementById("story-active-loc");
  const link2D = document.getElementById("story-link-2d");
  const link3D = document.getElementById("story-link-3d");

  // Vignette elements
  const vigYearTag = document.getElementById("vignette-year-tag");
  const vigTitle = document.getElementById("vignette-title");
  const vigBody = document.getElementById("vignette-body");
  const vigSources = document.getElementById("vignette-sources");
  const vigNextBtn = document.getElementById("vignette-next-btn");

  let activeCat = "all";
  let viewMode = "story";
  let searchQuery = "";
  let filteredEvents = [];
  let activeEventId = null;
  let currentVignetteIndex = 0;
  let manualVignetteOverride = false;
  let observer = null;

  // Initialize Leaflet mini-map with reusable Modern / Period Map Engine
  let miniMap = null;
  let periodMap = null;
  let backgroundDotsLayer = null;
  let activeMarker = null;

  const btnBasemapModern = document.getElementById("story-basemap-modern");
  const btnBasemapPeriod = document.getElementById("story-basemap-period");
  const btnBasemapAerial = document.getElementById("story-basemap-aerial");
  const plateToggleWrap = document.getElementById("story-plate-toggle-wrap");
  const plateToggle = document.getElementById("story-plate-toggle");
  const periodStatusBar = document.getElementById("story-period-status");

  if (typeof L !== "undefined" && document.getElementById("story-mini-map")) {
    miniMap = L.map("story-mini-map", {
      center: [43.6532, -79.3832],
      zoom: 12,
      scrollWheelZoom: false,
      zoomControl: true,
      attributionControl: true,
    });

    periodMap = createPeriodMapController(miniMap, {
      initialMode: "modern",
      initialYear: 1793,
      includeBoundaryVectors: true,
      includeArchivalPlate: true,
      plateOpacity: 0.44,
      onStateChange(info) {
        if (periodStatusBar) {
          periodStatusBar.textContent = info.periodLabel;
          periodStatusBar.classList.toggle("is-period", info.mode !== "modern");
        }
        if (plateToggleWrap) {
          plateToggleWrap.hidden = !(info.mode === "period" && info.hasArchivalPlate);
        }
      },
    });

    const storyBasemapBtns = [btnBasemapModern, btnBasemapPeriod, btnBasemapAerial];
    storyBasemapBtns.forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        const next = btn.dataset.basemap;
        storyBasemapBtns.forEach((b) => b?.classList.toggle("active", b.dataset.basemap === next));
        periodMap.setMode(next);
      });
    });

    plateToggle?.addEventListener("change", () => {
      periodMap.setPlateVisible(plateToggle.checked);
    });

    backgroundDotsLayer = L.layerGroup().addTo(miniMap);
  }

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

  function renderVignette(vignette) {
    if (!vignette) return;
    const idx = vignettes.findIndex((v) => v.id === vignette.id);
    if (idx >= 0) currentVignetteIndex = idx;
    vigYearTag.textContent = vignette.year_label;
    vigTitle.textContent = vignette.title;
    vigBody.textContent = vignette.body;
    vigSources.innerHTML = `Sources: ${formatSourceLinks(vignette.source_ids)}`;
  }

  vigNextBtn.addEventListener("click", () => {
    if (!vignettes.length) return;
    manualVignetteOverride = true;
    currentVignetteIndex = (currentVignetteIndex + 1) % vignettes.length;
    renderVignette(vignettes[currentVignetteIndex]);
  });

  function setActiveEvent(ev, { fly = true } = {}) {
    if (!ev || ev.id === activeEventId) return;
    activeEventId = ev.id;

    // Update active state on chronicle cards & ribbon dots
    storyChronicle.querySelectorAll(".story-event-card").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.eventId === ev.id);
    });
    ribbonTrack.querySelectorAll(".ribbon-dot").forEach((dot) => {
      dot.classList.toggle("is-active", dot.dataset.eventId === ev.id);
    });
    chapterBar.querySelectorAll(".chapter-pill").forEach((pill) => {
      pill.classList.toggle("is-active", pill.dataset.eraId === ev.era_id);
    });

    // Update sticky stage metadata
    stageYear.textContent = ev.date_display;
    stageEra.textContent = ERA_SHORT[ev.era_id] || ev.era_id;
    stageTitle.textContent = ev.title;
    stageLoc.textContent = ev.location?.label || "Toronto, Ontario";
    link2D.href = mapDeepLink(ev.location, ev.start_year);
    link3D.href = `explore3d.html?year=${Math.max(1793, Math.min(2025, ev.start_year))}`;

    // Sync Period Map Engine to this milestone's year
    if (periodMap) {
      periodMap.setYear(ev.start_year);
    }

    // Sync vignette by era unless user manually cycled it recently
    if (!manualVignetteOverride) {
      const targetVigId = ERA_TO_VIGNETTE[ev.era_id];
      const v = vignetteMap.get(targetVigId);
      if (v) renderVignette(v);
    }

    // Update Leaflet mini-map
    if (miniMap && ev.location) {
      const coords = [ev.location.lat, ev.location.lon];
      if (activeMarker) {
        activeMarker.setLatLng(coords);
      } else {
        activeMarker = L.circleMarker(coords, {
          radius: 9,
          color: "#ffffff",
          weight: 2.5,
          fillColor: "#b54526",
          fillOpacity: 0.96,
        }).addTo(miniMap);
      }
      activeMarker.bindTooltip(`${ev.date_display}: ${ev.title}`, {
        direction: "top",
        offset: [0, -8],
      });

      if (fly) {
        miniMap.flyTo(coords, 13, { duration: 0.65, easeLinearity: 0.35 });
      } else {
        miniMap.setView(coords, 13);
      }
    }
  }

  function refreshMiniMapBackgroundDots(events) {
    if (!miniMap || !backgroundDotsLayer) return;
    backgroundDotsLayer.clearLayers();
    events.forEach((ev) => {
      if (!ev.location) return;
      const dot = L.circleMarker([ev.location.lat, ev.location.lon], {
        radius: 4.5,
        color: "#13202c",
        weight: 1,
        fillColor: CATEGORY_COLORS[ev.category] || "#1c6b78",
        fillOpacity: 0.55,
      });
      dot.bindTooltip(`${ev.date_display} — ${ev.title}`, { direction: "top" });
      dot.on("click", () => {
        manualVignetteOverride = false;
        scrollToEvent(ev.id);
      });
      dot.addTo(backgroundDotsLayer);
    });
  }

  let isProgrammaticScroll = false;
  let scrollUnlockTimer = null;

  function scrollToEvent(eventId) {
    const targetEv = filteredEvents.find((e) => e.id === eventId);
    if (!targetEv) return;

    if (viewMode === "story") {
      isProgrammaticScroll = true;
      clearTimeout(scrollUnlockTimer);
      setActiveEvent(targetEv, { fly: true });
      const card = storyChronicle.querySelector(`.story-event-card[data-event-id="${eventId}"]`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      scrollUnlockTimer = setTimeout(() => {
        isProgrammaticScroll = false;
      }, 900);
    } else {
      const card = container.querySelector(`[data-event-id="${eventId}"]`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        card.classList.add("is-flash");
        setTimeout(() => card.classList.remove("is-flash"), 1400);
      }
    }
  }

  function renderDensityRibbon(events) {
    ribbonTrack.innerHTML = "";
    if (!events.length) {
      ribbonPreview.textContent = "No milestones match the active filter.";
      return;
    }

    // Group events into 6-year horizontal buckets to stagger vertical offsets cleanly
    const bucketCounts = new Map();
    const frag = document.createDocumentFragment();

    events.forEach((ev) => {
      const clampedYear = Math.max(RIBBON_MIN_YEAR, Math.min(RIBBON_MAX_YEAR, ev.start_year));
      const pct = ((clampedYear - RIBBON_MIN_YEAR) / (RIBBON_MAX_YEAR - RIBBON_MIN_YEAR)) * 100;
      const bucket = Math.floor(clampedYear / 6);
      const count = bucketCounts.get(bucket) || 0;
      bucketCounts.set(bucket, count + 1);

      // Distribute vertically across 3 neat rows inside the track
      const rowOffsets = [50, 24, 76, 37, 63];
      const topPct = rowOffsets[count % rowOffsets.length];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ribbon-dot${ev.id === activeEventId ? " is-active" : ""}`;
      btn.dataset.eventId = ev.id;
      btn.style.left = `${Math.max(1.2, Math.min(98.8, pct))}%`;
      btn.style.top = `${topPct}%`;
      btn.style.backgroundColor = CATEGORY_COLORS[ev.category] || "#b54526";
      btn.setAttribute("aria-label", `${ev.date_display}: ${ev.title}`);
      btn.title = `${ev.date_display} — ${ev.title}`;

      btn.addEventListener("mouseenter", () => {
        ribbonPreview.innerHTML = `<strong>${ev.date_display}</strong> · ${ev.title}`;
      });
      btn.addEventListener("focus", () => {
        ribbonPreview.innerHTML = `<strong>${ev.date_display}</strong> · ${ev.title}`;
      });
      btn.addEventListener("click", () => {
        manualVignetteOverride = false;
        scrollToEvent(ev.id);
      });

      frag.appendChild(btn);
    });

    ribbonTrack.appendChild(frag);
    ribbonPreview.textContent = `Showing ${events.length} milestones across ${RIBBON_MIN_YEAR}–${RIBBON_MAX_YEAR} · Click any dot to jump`;
  }

  function renderChapterBar(grouped) {
    chapterBar.innerHTML = "";
    for (const [eraId, items] of grouped.entries()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chapter-pill";
      btn.dataset.eraId = eraId;
      btn.innerHTML = `<span>${ERA_SHORT[eraId] || eraId}</span> <small>${items.length}</small>`;
      btn.addEventListener("click", () => {
        manualVignetteOverride = false;
        const target =
          viewMode === "story"
            ? storyChronicle.querySelector(`.story-chapter-group[data-era-id="${eraId}"]`)
            : container.querySelector(`.timeline-era-group[data-era-id="${eraId}"]`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (viewMode === "story" && items[0]) {
          setActiveEvent(items[0], { fly: true });
        }
      });
      chapterBar.appendChild(btn);
    }
  }

  function setupScrollObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (viewMode !== "story") return;

    const cards = storyChronicle.querySelectorAll(".story-event-card");
    if (!cards.length) return;

    observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScroll) return;
        // Pick the intersecting card closest to the upper-middle reading band
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => Math.abs(a.boundingClientRect.top - 220) - Math.abs(b.boundingClientRect.top - 220));
        if (visible.length) {
          const id = visible[0].target.dataset.eventId;
          const ev = filteredEvents.find((item) => item.id === id);
          if (ev) {
            manualVignetteOverride = false;
            setActiveEvent(ev, { fly: true });
          }
        }
      },
      {
        rootMargin: "-22% 0px -52% 0px",
        threshold: 0.15,
      }
    );

    cards.forEach((c) => observer.observe(c));
  }

  function renderEvents() {
    const q = searchQuery.trim().toLowerCase();
    filteredEvents = timelineData.events.filter((ev) => {
      if (activeCat !== "all" && ev.category !== activeCat) return false;
      if (!q) return true;
      const hay = `${ev.title} ${ev.summary} ${ev.date_display} ${ev.location?.label || ""}`.toLowerCase();
      return hay.includes(q);
    });

    renderDensityRibbon(filteredEvents);

    const grouped = new Map();
    for (const ev of filteredEvents) {
      const era = ev.era_id || "other";
      if (!grouped.has(era)) grouped.set(era, []);
      grouped.get(era).push(ev);
    }
    renderChapterBar(grouped);

    if (!filteredEvents.length) {
      storyExhibition.hidden = true;
      container.hidden = false;
      container.className = "";
      container.innerHTML = `<div class="chart-card" style="text-align:center;color:var(--text-muted);">No milestones match "${searchQuery}". Try clearing your search or category filter.</div>`;
      return;
    }

    if (viewMode === "story") {
      storyExhibition.hidden = false;
      container.hidden = true;

      let html = "";
      for (const [eraId, items] of grouped.entries()) {
        const eraHeading = ERA_TITLES[eraId] || eraId;
        html += `
          <div class="story-chapter-group" data-era-id="${eraId}">
            <div class="timeline-era-banner">${eraHeading}</div>
            <div class="story-chapter-list">
              ${items
                .map(
                  (ev) => `
                <article class="story-event-card" data-event-id="${ev.id}" data-era-id="${ev.era_id}" tabindex="0">
                  <div class="event-card-top">
                    <span class="event-date">${ev.date_display}</span>
                    <span class="event-cat" style="color:${CATEGORY_COLORS[ev.category] || "var(--accent-teal)"}">${CATEGORY_LABELS[ev.category] || ev.category}</span>
                  </div>
                  <h3>${ev.title}</h3>
                  <p>${ev.summary}</p>
                  <div class="story-card-meta">
                    ${ev.location ? `<span class="timeline-loc-tag">📍 ${ev.location.label}</span>` : ""}
                  </div>
                  <div class="timeline-node-footer">
                    <div class="timeline-node-actions">
                      <button type="button" class="event-loc-btn focus-map-btn" data-event-id="${ev.id}">Focus on Map</button>
                      <a href="${mapDeepLink(ev.location, ev.start_year)}" class="event-loc-btn">2D Borders &rarr;</a>
                      <a href="explore3d.html?year=${Math.max(1793, Math.min(2025, ev.start_year))}" class="event-loc-btn">3D View &rarr;</a>
                    </div>
                    <div class="timeline-node-sources">${formatSourceLinks(ev.source_ids)}</div>
                  </div>
                </article>`
                )
                .join("")}
            </div>
          </div>`;
      }
      storyChronicle.innerHTML = html;

      // Wire card clicks & Focus on Map buttons
      storyChronicle.querySelectorAll(".story-event-card").forEach((card) => {
        card.addEventListener("click", (e) => {
          if (e.target.closest("a")) return;
          const ev = filteredEvents.find((item) => item.id === card.dataset.eventId);
          if (ev) {
            manualVignetteOverride = false;
            setActiveEvent(ev, { fly: true });
          }
        });
      });

      refreshMiniMapBackgroundDots(filteredEvents);
      if (miniMap) {
        setTimeout(() => miniMap.invalidateSize(), 60);
      }

      // Activate first event in filtered set
      activeEventId = null;
      manualVignetteOverride = false;
      setActiveEvent(filteredEvents[0], { fly: false });
      setupScrollObserver();
      return;
    }

    // Alternative modes: Timeline Spine or Card Grid
    storyExhibition.hidden = true;
    container.hidden = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    if (viewMode === "grid") {
      container.className = "timeline-grid";
      container.innerHTML = filteredEvents
        .map(
          (ev) => `
        <article class="event-card" data-event-id="${ev.id}">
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

    // Chronological Vertical Timeline Spine
    container.className = "timeline-spine-wrap";
    let html = "";
    for (const [eraId, items] of grouped.entries()) {
      const eraHeading = ERA_TITLES[eraId] || eraId;
      html += `
        <div class="timeline-era-group" data-era-id="${eraId}">
          <div class="timeline-era-banner">${eraHeading}</div>
          <div class="timeline-spine">
            ${items
              .map(
                (ev) => `
              <article class="timeline-node" data-event-id="${ev.id}">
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

  // View mode switcher
  const viewButtons = [btnStory, btnTimeline, btnGrid];
  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      viewMode = btn.dataset.view;
      viewButtons.forEach((b) => b.classList.toggle("active", b.dataset.view === viewMode));
      renderEvents();
    });
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderEvents();
  });

  if (vignettes.length) {
    renderVignette(vignettes[0]);
  }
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
