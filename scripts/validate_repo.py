#!/usr/bin/env python3
"""Repository-wide data integrity, schema, citation, geometry, and size validator.

Enforces the TorontoHistory accuracy contract:
  1. All JSON/GeoJSON files conform to their JSON Schema in `schemas/`.
  2. 100% Citation Integrity: every `source_id` referenced in any dataset exists
     in `sources/registry.json`.
  3. Geospatial Sanity: all GeoJSON geometries are valid (`shapely.is_valid`),
     non-empty, and fall within the Greater Toronto WGS84 envelope.
  4. Demographic Arithmetic: 1996 6-municipality breakdown sums exactly to the
     1996 Metropolitan Toronto census total (2,385,421).
  5. GitHub Pages Size Budget: every committed file under `data/` (excluding
     gitignored `data/raw/`) is < 10 MB.
  6. Keyframe Map Integrity: every local preview path exists and matches its
     logged SHA-256 digest.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import jsonschema
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parent.parent
SCHEMAS_DIR = ROOT / "schemas"
DATA_DIR = ROOT / "data"
REGISTRY_PATH = ROOT / "sources" / "registry.json"

# Greater Toronto & historical radial rail corridor bounding envelope (WGS84 lon/lat)
GTA_BBOX = (-80.35, 43.25, -78.60, 44.45)
MAX_COMMITTED_FILE_BYTES = 10 * 1024 * 1024  # 10 MB per file


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_source_ids(obj: Any, found: set[str]) -> None:
    if isinstance(obj, dict):
        if "source_ids" in obj and isinstance(obj["source_ids"], list):
            for sid in obj["source_ids"]:
                if isinstance(sid, str):
                    found.add(sid)
        for v in obj.values():
            collect_source_ids(v, found)
    elif isinstance(obj, list):
        for item in obj:
            collect_source_ids(item, found)


def validate_all() -> list[str]:
    errors: list[str] = []

    # 1. Validate source registry
    reg_schema = load_json(SCHEMAS_DIR / "source_registry.schema.json")
    registry = load_json(REGISTRY_PATH)
    try:
        jsonschema.validate(instance=registry, schema=reg_schema)
    except jsonschema.ValidationError as e:
        errors.append(f"sources/registry.json schema error: {e.message}")

    valid_source_ids = {s["id"] for s in registry.get("sources", [])}
    if len(valid_source_ids) != len(registry.get("sources", [])):
        errors.append("sources/registry.json contains duplicate source IDs")

    # 2. Validate GeoJSON collections (boundaries + physical)
    geo_schema = load_json(SCHEMAS_DIR / "boundary_collection.schema.json")
    geo_files = sorted(list((DATA_DIR / "boundaries").glob("*.geojson")) + list((DATA_DIR / "physical").glob("*.geojson")))
    if not geo_files:
        errors.append("No GeoJSON files found under data/boundaries or data/physical")

    for gf in geo_files:
        rel = gf.relative_to(ROOT)
        fc = load_json(gf)
        try:
            jsonschema.validate(instance=fc, schema=geo_schema)
        except jsonschema.ValidationError as e:
            errors.append(f"{rel} schema error: {e.message}")
            continue

        referenced: set[str] = set()
        collect_source_ids(fc, referenced)
        missing = referenced - valid_source_ids
        if missing:
            errors.append(f"{rel} references unknown source_ids: {sorted(missing)}")

        # Check geometry validity and WGS84 GTA bounding envelope
        invalid_geoms = 0
        out_of_bounds = 0
        for feat in fc["features"]:
            g = shape(feat["geometry"])
            if g.is_empty or not g.is_valid:
                invalid_geoms += 1
            minx, miny, maxx, maxy = g.bounds
            if minx < GTA_BBOX[0] or miny < GTA_BBOX[1] or maxx > GTA_BBOX[2] or maxy > GTA_BBOX[3]:
                out_of_bounds += 1
        if invalid_geoms:
            errors.append(f"{rel} has {invalid_geoms} invalid/empty geometries")
        if out_of_bounds:
            errors.append(f"{rel} has {out_of_bounds} features outside GTA WGS84 envelope {GTA_BBOX}")

    # 3. Validate demographics & boundary definitions
    bdefs = load_json(DATA_DIR / "demographics" / "boundary_definitions.json")
    valid_bdef_ids = {d["id"] for d in bdefs.get("definitions", [])}
    pop_schema = load_json(SCHEMAS_DIR / "demographic_record.schema.json")
    pop_data = load_json(DATA_DIR / "demographics" / "population_1793_2021.json")
    try:
        jsonschema.validate(instance=pop_data, schema=pop_schema)
    except jsonschema.ValidationError as e:
        errors.append(f"population_1793_2021.json schema error: {e.message}")

    for rec in pop_data.get("records", []):
        if rec["boundary_definition_id"] not in valid_bdef_ids:
            errors.append(f"population record {rec['year']} uses unknown boundary_definition_id {rec['boundary_definition_id']}")
        for sid in rec["source_ids"]:
            if sid not in valid_source_ids:
                errors.append(f"population record {rec['year']} references unknown source_id {sid}")

    # Arithmetic check: 1996 6-municipality sum == 1996 Metro Toronto total
    sub_1996 = [
        r["population"]
        for r in pop_data["records"]
        if r["year"] == 1996 and r["boundary_definition_id"] == "metro_constituent_municipality"
    ]
    tot_1996 = [
        r["population"]
        for r in pop_data["records"]
        if r["year"] == 1996 and r["boundary_definition_id"] == "metro_amalgamated_footprint"
    ]
    if len(sub_1996) != 6 or len(tot_1996) != 1 or sum(sub_1996) != tot_1996[0]:
        errors.append(f"1996 Metro arithmetic mismatch: sum(6 munis)={sum(sub_1996)} vs total={tot_1996}")

    # Cultural shifts citation check
    cult_data = load_json(DATA_DIR / "demographics" / "cultural_shifts_1871_2021.json")
    cult_refs: set[str] = set()
    collect_source_ids(cult_data, cult_refs)
    if cult_refs - valid_source_ids:
        errors.append(f"cultural_shifts_1871_2021.json references unknown source_ids: {sorted(cult_refs - valid_source_ids)}")

    # 4. Validate timeline events
    tl_schema = load_json(SCHEMAS_DIR / "timeline_event.schema.json")
    tl_data = load_json(DATA_DIR / "timeline" / "events.json")
    try:
        jsonschema.validate(instance=tl_data, schema=tl_schema)
    except jsonschema.ValidationError as e:
        errors.append(f"events.json schema error: {e.message}")

    tl_refs: set[str] = set()
    collect_source_ids(tl_data, tl_refs)
    if tl_refs - valid_source_ids:
        errors.append(f"events.json references unknown source_ids: {sorted(tl_refs - valid_source_ids)}")

    seen_event_ids: set[str] = set()
    for ev in tl_data.get("events", []):
        if ev["id"] in seen_event_ids:
            errors.append(f"Duplicate timeline event id: {ev['id']}")
        seen_event_ids.add(ev["id"])
        if ev.get("end_year") is not None and ev["end_year"] < ev["start_year"]:
            errors.append(f"Timeline event {ev['id']} has end_year < start_year")

    # 4b. Validate Toronto namesakes directory
    ns_schema = load_json(SCHEMAS_DIR / "namesake.schema.json")
    ns_data = load_json(DATA_DIR / "timeline" / "namesakes.json")
    try:
        jsonschema.validate(instance=ns_data, schema=ns_schema)
    except jsonschema.ValidationError as e:
        errors.append(f"namesakes.json schema error: {e.message}")

    ns_refs: set[str] = set()
    collect_source_ids(ns_data, ns_refs)
    if ns_refs - valid_source_ids:
        errors.append(f"namesakes.json references unknown source_ids: {sorted(ns_refs - valid_source_ids)}")

    # 4c. Validate archival vignettes
    vig_path = DATA_DIR / "timeline" / "vignettes.json"
    if not vig_path.exists():
        errors.append("Missing data/timeline/vignettes.json")
    else:
        vig_data = load_json(vig_path)
        vig_refs: set[str] = set()
        collect_source_ids(vig_data, vig_refs)
        if vig_refs - valid_source_ids:
            errors.append(f"vignettes.json references unknown source_ids: {sorted(vig_refs - valid_source_ids)}")
        for v in vig_data.get("vignettes", []):
            if not v.get("source_ids"):
                errors.append(f"vignettes.json entry {v.get('id')} has no source_ids")

    # 4d. Validate Period Atlas cartographic context citations
    atlas_ctx_path = DATA_DIR / "physical" / "period_atlas_context.json"
    if atlas_ctx_path.exists():
        atlas_ctx = load_json(atlas_ctx_path)
        ctx_refs: set[str] = set()
        collect_source_ids(atlas_ctx, ctx_refs)
        if ctx_refs - valid_source_ids:
            errors.append(f"period_atlas_context.json references unknown source_ids: {sorted(ctx_refs - valid_source_ids)}")

    # 5. Validate historical maps catalog & local WebP previews
    map_schema = load_json(SCHEMAS_DIR / "historical_map.schema.json")
    map_data = load_json(DATA_DIR / "maps" / "catalog.json")
    try:
        jsonschema.validate(instance=map_data, schema=map_schema)
    except jsonschema.ValidationError as e:
        errors.append(f"maps/catalog.json schema error: {e.message}")

    map_refs: set[str] = set()
    collect_source_ids(map_data, map_refs)
    if map_refs - valid_source_ids:
        errors.append(f"maps/catalog.json references unknown source_ids: {sorted(map_refs - valid_source_ids)}")

    for m in map_data.get("maps", []):
        lp = m.get("local_preview_path")
        if lp:
            full = ROOT / lp
            if not full.exists():
                errors.append(f"Missing local preview map: {lp}")
            elif m.get("local_preview_sha256") and sha256_file(full) != m["local_preview_sha256"]:
                errors.append(f"SHA-256 mismatch for local preview map: {lp}")

    # 6. Validate GitHub Pages file-size budget for all committed data/ files
    for p in DATA_DIR.rglob("*"):
        if not p.is_file():
            continue
        if "raw" in p.relative_to(DATA_DIR).parts:
            continue
        if p.stat().st_size > MAX_COMMITTED_FILE_BYTES:
            errors.append(f"Committed file exceeds 10 MB budget: {p.relative_to(ROOT)} ({p.stat().st_size:,} bytes)")

    return errors


def main() -> int:
    errors = validate_all()
    if errors:
        print(f"VALIDATION FAILED ({len(errors)} error(s)):")
        for err in errors:
            print(f"  - {err}")
        return 1
    print("ALL VALIDATION CHECKS PASSED: schemas, citations, WGS84 geometries, arithmetic, SHA-256 map digests, and file-size budgets verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
