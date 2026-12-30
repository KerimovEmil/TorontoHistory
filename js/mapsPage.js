import { fetchJSON } from "./dataLoader.js";

async function initMapsPage() {
  const mapsCatalog = await fetchJSON("data/maps/catalog.json");

  const grid = document.getElementById("maps-grid");
  const lightbox = document.getElementById("map-lightbox");
  const lbBackdrop = document.getElementById("lightbox-backdrop");
  const lbClose = document.getElementById("lightbox-close");
  const lbYear = document.getElementById("lightbox-year");
  const lbTitle = document.getElementById("lightbox-title");
  const lbCarto = document.getElementById("lightbox-cartographer");
  const lbImg = document.getElementById("lightbox-img");
  const lbNotes = document.getElementById("lightbox-notes");
  const lbOverlayLink = document.getElementById("lightbox-overlay-link");
  const lbSourceLink = document.getElementById("lightbox-source-link");

  function closeLightbox() {
    lightbox.hidden = true;
  }

  function openLightbox(entry) {
    lbYear.textContent = `${entry.year} · ${entry.archive_source}`;
    lbTitle.textContent = entry.title;
    lbCarto.textContent = `Cartographer: ${entry.cartographer}${entry.call_number ? ` · ${entry.call_number}` : ""}`;
    lbImg.src = entry.local_preview_path;
    lbImg.alt = `${entry.year} ${entry.title}`;
    lbNotes.textContent = entry.notes;
    lbOverlayLink.href = `index.html?overlay=${encodeURIComponent(entry.id)}`;
    lbSourceLink.href = entry.high_res_source_url;
    lightbox.hidden = false;
  }

  lbBackdrop.addEventListener("click", closeLightbox);
  lbClose.addEventListener("click", closeLightbox);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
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
          <a href="index.html?overlay=${encodeURIComponent(entry.id)}" class="btn-primary" style="text-decoration:none;justify-content:center;">Overlay on Map</a>
        </div>
      </div>
    `;
    card.querySelector(".map-thumb-btn").addEventListener("click", () => openLightbox(entry));
    card.querySelector(".btn-inspect").addEventListener("click", () => openLightbox(entry));
    grid.appendChild(card);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initMapsPage().catch((err) => console.error("Maps page error:", err));
});
