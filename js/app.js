import { loadCoreDatasets } from "./dataLoader.js";
import { initMapExplorer } from "./mapExplorer.js";
import { initDemographicsCharts, initTimeline } from "./chartsAndTimeline.js";

function initMapsGallery(mapsCatalog, mapController) {
  const grid = document.getElementById("maps-grid");
  const lightbox = document.getElementById("map-lightbox");
  const lbBackdrop = document.getElementById("lightbox-backdrop");
  const lbClose = document.getElementById("lightbox-close");
  const lbYear = document.getElementById("lightbox-year");
  const lbTitle = document.getElementById("lightbox-title");
  const lbCarto = document.getElementById("lightbox-cartographer");
  const lbImg = document.getElementById("lightbox-img");
  const lbNotes = document.getElementById("lightbox-notes");
  const lbOverlayBtn = document.getElementById("lightbox-overlay-btn");
  const lbSourceLink = document.getElementById("lightbox-source-link");

  let activeLightboxMap = null;

  function closeLightbox() {
    lightbox.hidden = true;
    activeLightboxMap = null;
  }

  function openLightbox(entry) {
    activeLightboxMap = entry;
    lbYear.textContent = `${entry.year} · ${entry.archive_source}`;
    lbTitle.textContent = entry.title;
    lbCarto.textContent = `Cartographer: ${entry.cartographer}${entry.call_number ? ` · ${entry.call_number}` : ""}`;
    lbImg.src = entry.local_preview_path;
    lbImg.alt = `${entry.year} ${entry.title}`;
    lbNotes.textContent = entry.notes;
    lbSourceLink.href = entry.high_res_source_url;
    lightbox.hidden = false;
  }

  lbBackdrop.addEventListener("click", closeLightbox);
  lbClose.addEventListener("click", closeLightbox);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
  });
  lbOverlayBtn.addEventListener("click", () => {
    if (!activeLightboxMap) return;
    const chosen = activeLightboxMap;
    closeLightbox();
    mapController.projectArchivalMap(chosen);
  });

  grid.innerHTML = "";
  mapsCatalog.maps.forEach((entry) => {
    const card = document.createElement("article");
    card.className = "map-card";
    card.innerHTML = `
      <button type="button" class="map-thumb-btn" aria-label="Inspect ${entry.year} ${entry.title}">
        <img src="${entry.local_preview_path}" alt="${entry.year} ${entry.title}" loading="lazy" />
      </button>
      <div class="map-card-body">
        <span class="map-card-year">${entry.year} · Public Domain</span>
        <h3>${entry.title}</h3>
        <div class="map-card-cartographer">${entry.cartographer}</div>
        <p class="map-card-notes">${entry.notes}</p>
        <div class="map-card-actions">
          <button type="button" class="btn-secondary btn-inspect">Inspect Plate</button>
          <button type="button" class="btn-primary btn-project">Overlay on Map</button>
        </div>
      </div>
    `;
    card.querySelector(".map-thumb-btn").addEventListener("click", () => openLightbox(entry));
    card.querySelector(".btn-inspect").addEventListener("click", () => openLightbox(entry));
    card.querySelector(".btn-project").addEventListener("click", () => mapController.projectArchivalMap(entry));
    grid.appendChild(card);
  });
}

function initSourcesTable(registry) {
  const countEl = document.getElementById("header-source-count");
  if (countEl) {
    countEl.textContent = `${registry.sources.length} Verified Sources`;
  }

  const tbody = document.getElementById("sources-tbody");
  tbody.innerHTML = "";
  registry.sources.forEach((s) => {
    const tr = document.createElement("tr");
    const isNc = !s.commercial_use_allowed;
    tr.innerHTML = `
      <td class="source-title-cell">
        <strong>${s.title}</strong>
        <small>${s.authors.join(", ")}</small>
      </td>
      <td>${s.source_type.replaceAll("_", " ")}</td>
      <td style="font-family:var(--font-mono);white-space:nowrap;">${s.year}</td>
      <td>
        <span class="license-pill${isNc ? " nc" : ""}">${s.license}</span>
      </td>
      <td>
        <a href="${s.url}" target="_blank" rel="noopener">${s.persistent_id || "View Source"} &nearr;</a>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function initScrollSpy() {
  const links = Array.from(document.querySelectorAll(".nav-link"));
  const sections = links
    .map((l) => document.getElementById(l.dataset.section))
    .filter(Boolean);

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          links.forEach((l) => l.classList.toggle("active", l.dataset.section === entry.target.id));
        }
      });
    },
    { rootMargin: "-30% 0px -60% 0px" }
  );

  sections.forEach((sec) => observer.observe(sec));
}

async function bootstrap() {
  try {
    const datasets = await loadCoreDatasets();
    const mapController = initMapExplorer(datasets);
    initTimeline(datasets.timeline, mapController);
    initDemographicsCharts(datasets.population, datasets.culturalShifts);
    initMapsGallery(datasets.mapsCatalog, mapController);
    initSourcesTable(datasets.registry);
    initScrollSpy();
  } catch (err) {
    console.error("TorontoHistory initialization error:", err);
    const eraDesc = document.getElementById("era-description");
    if (eraDesc) {
      eraDesc.textContent = `Could not load historical datasets (${err.message}). Please serve this site via HTTP/GitHub Pages.`;
    }
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
