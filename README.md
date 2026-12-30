# TorontoHistory

An authoritative, strictly cited, machine-readable archive of **Toronto's historical boundaries, physical geography, demographics, cultural shifts, archival cartography, and major events**—spanning pre-colonial Indigenous homelands and treaties through the 1793 Town of York, Old Toronto's 1834–1967 annexations, Metropolitan Toronto (1954–1997), and the 1998 Amalgamation to the present.

This repository is engineered in **two phases**:
- **Phase 1 (Complete):** Primary-source acquisition, WGS84 GeoJSON normalization, boundary-disambiguated census tables, curated timeline milestones, public-domain historical map keyframes, JSON Schemas, and automated CI validation.
- **Phase 2 (Upcoming):** An interactive GitHub Pages web application rendering animated border evolutions, shoreline reclamation overlays, synchronized demographic/cultural charts, and a georeferenced historical map explorer directly from `data/`.

---

## Accuracy & Provenance Guarantee

Every dataset committed to this repository follows a **zero-unsourced-claims contract** enforced automatically by [`scripts/validate_repo.py`](scripts/validate_repo.py) and [`tests/test_data_integrity.py`](tests/test_data_integrity.py):
1. **100% Citation Integrity:** Every GeoJSON feature, population record, cultural snapshot, timeline event, and historical map must reference valid `source_ids` defined in [`sources/registry.json`](sources/registry.json).
2. **Boundary Disambiguation:** Demographic time series explicitly distinguish *Town of York*, *Old City of Toronto (contemporaneous annexed limits)*, *Individual Metro Municipalities*, and *Constant-Geography Modern City of Toronto (630.2 km²)* so incompatible borders are never mixed.
3. **Geospatial Standards:** Every spatial file is normalized to RFC 7946 `EPSG:4326` (WGS84), geometry-validated with Shapely, and kept under 10 MB per file for fast static GitHub Pages delivery.
4. **Explicit Licensing:** Repository code and scripts are licensed under `GPL-3.0` ([`LICENSE`](LICENSE)). Third-party archival and GIS datasets carry explicit upstream licenses and `commercial_use_allowed` flags—see [`SOURCES.md`](SOURCES.md).

---

## Data Catalog

| Domain | Committed Files | Coverage |
| :--- | :--- | :--- |
| **Boundaries** | `data/boundaries/*.geojson` + `boundary_eras_index.json` | Indigenous treaties & sites, 1793/1797 Town of York, 51 Old Toronto annexations (1834–1967), 44 historical wards (1834–1914), 6 former Metro municipalities, amalgamated boundary, 158 modern neighbourhoods |
| **Physical & Transit** | `data/physical/*.geojson` | 12 official shoreline surveys (1818–1910), 1802–1886 hydrography, 322 buried "Lost Rivers" segments, 848 historical streetcar routes (1861–1961), 32 Heritage Conservation Districts, 8,265 dated/Part IV heritage landmarks |
| **Demographics** | `data/demographics/*.json` & `.csv` | Boundary-disambiguated population series (1797–2021) + ethnocultural, immigration & visible minority shifts (1871–2021) |
| **Timeline** | `data/timeline/events.json` | 30+ landmark milestones across 7 thematic tracks with spatial coordinates and primary-source citations |
| **Historical Maps** | `data/maps/catalog.json` + `keyframes/*.webp` | 10 public-domain archival maps (1792 Bouchette through 1912 streetcar network) optimized for web viewing |

---

## Reproducible Pipeline & Validation

Raw upstream archives are downloaded into gitignored `data/raw/` and logged with SHA-256 hashes in [`data/manifests/raw_downloads.json`](data/manifests/raw_downloads.json).

```bash
# Install locked Python environment
uv sync

# Fetch upstream Borealis HGIS, City of Toronto Open Data, and public-domain maps
uv run python scripts/fetch_sources.py
uv run python scripts/fetch_keyframe_maps.py

# Rebuild normalized WGS84 GeoJSONs, demographic tables, and timeline
uv run python scripts/build_geospatial.py
uv run python scripts/build_demographics_timeline.py

# Verify all schemas, citations, geometries, arithmetic, and file-size budgets
uv run python scripts/validate_repo.py
uv run pytest -v
```
