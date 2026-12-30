# Data Dictionary (Phase 2 Frontend Reference)

This guide documents the normalized file formats and field contracts in `data/` so Phase 2 visualizations (MapLibre GL JS / Leaflet / D3 / Observable Plot) can consume every file statically on GitHub Pages without a backend.

---

## 1. Geospatial Collections (`data/boundaries/*.geojson` & `data/physical/*.geojson`)

All GeoJSON files conform to [`schemas/boundary_collection.schema.json`](schemas/boundary_collection.schema.json) and RFC 7946 (`EPSG:4326`, lon/lat, 6 decimal places).

### Top-Level `metadata` Object
- `dataset_id` (`string`): Stable identifier for layer loading.
- `crs` (`"EPSG:4326"`): Guaranteed WGS84 geographic coordinates.
- `license` (`string`) & `commercial_use_allowed` (`boolean`): Upstream reuse terms.
- `source_ids` (`string[]`): Foreign keys into `sources/registry.json`.
- `feature_count` (`integer`): Number of features in the collection.

### Standard Feature `properties`
- `name` (`string`): Human-readable feature label (e.g., `"Yorkville"`, `"Ward III"`, `"Toronto Harbour Shoreline — BOULTON 1858"`).
- `start_year` / `end_year` (`integer | null`): Numeric year bounds for timeline scrubbing.
- `precision` (`enum`): One of `survey_exact`, `digitized_historical_map`, `administrative_official`, or `approximate_historical`.
- `source_ids` (`string[]`): Per-feature provenance links.

### Border Animation Entrypoint (`data/boundaries/boundary_eras_index.json`)
Provides 7 ordered historical eras (`pre_1793_indigenous` through `1998_present_amalgamated`) plus `annexation_keyframe_years` (all 29 distinct annexation years from 1834 to 1967) to drive smooth year-by-year map transitions.

---

## 2. Demographics (`data/demographics/`)

- **`boundary_definitions.json`**: Explains the 4 geographic scopes (`town_of_york`, `old_toronto_contemporaneous`, `metro_amalgamated_footprint`, `metro_constituent_municipality`).
- **`population_1793_2021.json` / `.csv`**: Each row binds `year`, `boundary_definition_id`, `municipality`, `population`, `is_estimate`, `census_type`, and `source_ids`. Filter by `boundary_definition_id` before plotting a continuous line chart.
- **`cultural_shifts_1871_2021.json`**: Six benchmark census snapshots (`1871`, `1911`, `1951`, `1971`, `1996`, `2021`) with `highlights[]` (`group`, `share_pct`), `foreign_born_pct`, `visible_minority_pct`, and historical census methodology notes.

---

## 3. Major Events Timeline (`data/timeline/events.json`)

Conforms to [`schemas/timeline_event.schema.json`](schemas/timeline_event.schema.json). Each event includes:
- `id`, `title`, `start_year`, `end_year`, `exact_date`, `date_display`
- `era_id`: Links directly to `boundary_eras_index.json`.
- `category`: One of 7 filterable tracks (`indigenous_and_treaties`, `governance_and_borders`, `demographics_and_culture`, `infrastructure_and_transit`, `shoreline_and_environment`, `economy_and_architecture`, `disasters_and_turning_points`).
- `significance`: `1`–`3` visual emphasis weight.
- `location`: `{ label, lat, lon }` for map pin synchronization.
- `related_boundary_ids`: GeoJSON datasets highlighted when the event is selected.

---

## 4. Historical Maps Catalog (`data/maps/catalog.json`)

Conforms to [`schemas/historical_map.schema.json`](schemas/historical_map.schema.json). Each entry points to:
- `local_preview_path`: Web-optimized `.webp` image in `data/maps/keyframes/` (<= 2000 px, < 1 MB).
- `local_preview_sha256` & `image_dimensions`: Verified integrity digest and `[width, height]`.
- `approx_bbox_wgs84`: `[min_lon, min_lat, max_lon, max_lat]` for initial map overlay framing.
- `high_res_source_url` & `georeferenced_tile_url`: Links to full-resolution archival originals and hosted tile layers.
