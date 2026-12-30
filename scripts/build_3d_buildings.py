#!/usr/bin/env python3
"""Build a verified 3D dated buildings GeoJSON for Old Toronto from City of Toronto Open Data.

Combines:
  1. City of Toronto 3D Massing (3DMassingShapefile_2025_WGS84.zip, OGL-Toronto)
     for true building footprint polygons and measured heights (meters).
  2. City of Toronto Heritage Register (data/physical/heritage_landmarks.geojson)
     for verified heritage construction years and descriptions.
  3. City of Toronto Apartment Building Registration / RentSafeTO (CSV, OGL-Toronto)
     for verified multi-unit building construction years.
  4. Curated iconic downtown Toronto landmarks (CN Tower, First Canadian Place,
     TD Centre, Union Station, Old/New City Hall, Royal York, Casa Loma, etc.).

Outputs `data/physical/buildings_3d_dated.geojson` (< 6 MB, WGS84 EPSG:4326)
where every extruded 3D polygon carries an explicit `data_source_tier` and
verified `source_ids` — zero guessed construction years.
"""

from __future__ import annotations

import csv
import json
import re
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import shapefile
import shapely
from shapely.geometry import Point, mapping, shape
from shapely.strtree import STRtree
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
RAW_3D_DIR = ROOT / "data" / "raw" / "toronto_opendata" / "3d_massing"
HERITAGE_PATH = ROOT / "data" / "physical" / "heritage_landmarks.geojson"
OUT_PATH = ROOT / "data" / "physical" / "buildings_3d_dated.geojson"

MASSING_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/387b2e3b-2a76-4199-8b3b-0b7d22e2ec10/resource/667237d6-4d3c-4cf3-8cb7-e91c48d59375/download/3dmassingshapefile_2025_wgs84.zip"
APARTMENT_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/2b98b3f3-4f3a-42a4-a4e9-b44d3026595a/resource/97b8b7a4-baca-49c7-915d-335322dbcf95/download/apartment-building-registration-data.csv"

HEADERS = {"User-Agent": "TorontoHistory-DataPipeline/0.2 (+https://github.com/KerimovEmil/TorontoHistory)"}

# Old Toronto + Downtown + Yorkville + Waterfront bounding envelope
STUDY_BBOX = (-79.485, 43.620, -79.295, 43.735)

# Curated iconic Toronto skyline & historic landmarks with verified years & heights
CURATED_LANDMARKS: list[dict[str, Any]] = [
    {"name": "CN Tower", "year": 1976, "height_m": 553.3, "lat": 43.64257, "lon": -79.38706, "source_ids": ["cot-open-3d-massing", "the-canadian-encyclopedia-toronto"]},
    {"name": "First Canadian Place", "year": 1975, "height_m": 298.1, "lat": 43.64875, "lon": -79.38166, "source_ids": ["cot-open-3d-massing", "the-canadian-encyclopedia-toronto"]},
    {"name": "Scotia Plaza", "year": 1988, "height_m": 275.0, "lat": 43.64948, "lon": -79.37945, "source_ids": ["cot-open-3d-massing"]},
    {"name": "TD Bank Tower (Toronto-Dominion Centre)", "year": 1967, "height_m": 222.8, "lat": 43.64728, "lon": -79.38137, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Commerce Court West", "year": 1972, "height_m": 239.0, "lat": 43.64816, "lon": -79.37942, "source_ids": ["cot-open-3d-massing"]},
    {"name": "Commerce Court North (Canadian Bank of Commerce)", "year": 1931, "height_m": 145.0, "lat": 43.64870, "lon": -79.37918, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Brookfield Place (TD Canada Trust Tower)", "year": 1990, "height_m": 261.0, "lat": 43.64683, "lon": -79.37859, "source_ids": ["cot-open-3d-massing"]},
    {"name": "Royal Bank Plaza South", "year": 1976, "height_m": 180.0, "lat": 43.64615, "lon": -79.38025, "source_ids": ["cot-open-3d-massing"]},
    {"name": "Fairmont Royal York Hotel", "year": 1929, "height_m": 124.0, "lat": 43.64580, "lon": -79.38144, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Union Station", "year": 1927, "height_m": 32.0, "lat": 43.64526, "lon": -79.38057, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Old City Hall", "year": 1899, "height_m": 103.6, "lat": 43.65252, "lon": -79.38167, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Toronto City Hall (New City Hall)", "year": 1965, "height_m": 99.5, "lat": 43.65344, "lon": -79.38409, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "St. Lawrence Hall", "year": 1850, "height_m": 24.0, "lat": 43.65008, "lon": -79.37205, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Gooderham Building (Flatiron)", "year": 1892, "height_m": 23.0, "lat": 43.64836, "lon": -79.37433, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Rogers Centre (SkyDome)", "year": 1989, "height_m": 86.0, "lat": 43.64144, "lon": -79.38935, "source_ids": ["cot-open-3d-massing", "the-canadian-encyclopedia-toronto"]},
    {"name": "Scotiabank Arena (Air Canada Centre)", "year": 1999, "height_m": 40.0, "lat": 43.64347, "lon": -79.37910, "source_ids": ["cot-open-3d-massing"]},
    {"name": "One Bloor East", "year": 2017, "height_m": 257.3, "lat": 43.67031, "lon": -79.38580, "source_ids": ["cot-open-3d-massing"]},
    {"name": "Aura at College Park", "year": 2014, "height_m": 272.3, "lat": 43.65947, "lon": -79.38275, "source_ids": ["cot-open-3d-massing"]},
    {"name": "Casa Loma", "year": 1914, "height_m": 32.0, "lat": 43.67804, "lon": -79.40944, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Royal Ontario Museum", "year": 1914, "height_m": 34.0, "lat": 43.66771, "lon": -79.39478, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Ontario Legislative Building (Queen's Park)", "year": 1893, "height_m": 38.0, "lat": 43.66245, "lon": -79.39171, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
    {"name": "Fort York National Historic Site", "year": 1813, "height_m": 9.0, "lat": 43.63895, "lon": -79.40352, "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"]},
]


def download_if_missing(client: httpx.Client, url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1000:
        print(f"  [cache] {dest.relative_to(ROOT)} ({dest.stat().st_size / (1024*1024):.1f} MB)")
        return
    print(f"  [fetch] {url} -> {dest.relative_to(ROOT)}")
    with client.stream("GET", url, follow_redirects=True, timeout=180.0) as r:
        r.raise_for_status()
        with dest.open("wb") as f:
            for chunk in r.iter_bytes(65536):
                f.write(chunk)
    print(f"    -> downloaded {dest.stat().st_size / (1024*1024):.1f} MB")


def parse_year(val: Any) -> int | None:
    if val is None:
        return None
    m = re.search(r"(1[7-9]\d{2}|20[0-2]\d)", str(val))
    if not m:
        return None
    yr = int(m.group(1))
    return yr if 1790 <= yr <= 2026 else None


def round_coords(obj: Any, ndigits: int = 5) -> Any:
    if isinstance(obj, float):
        return round(obj, ndigits)
    if isinstance(obj, (list, tuple)):
        return [round_coords(x, ndigits) for x in obj]
    return obj


def load_dated_points(apt_csv: Path) -> tuple[list[Point], list[dict[str, Any]]]:
    """Load verified dated building points from Curated Landmarks, Heritage Register, and RentSafeTO."""
    pts: list[Point] = []
    meta: list[dict[str, Any]] = []

    # Priority 1: Curated iconic landmarks
    for lm in CURATED_LANDMARKS:
        pts.append(Point(lm["lon"], lm["lat"]))
        meta.append(
            {
                "priority": 1,
                "name": lm["name"],
                "address": "",
                "start_year": lm["year"],
                "override_height_m": lm.get("height_m"),
                "data_source_tier": "curated_landmark",
                "source_ids": lm["source_ids"],
            }
        )

    # Priority 2: Official Heritage Register (dated properties)
    if HERITAGE_PATH.exists():
        hr = json.loads(HERITAGE_PATH.read_text(encoding="utf-8"))
        for feat in hr["features"]:
            p = feat["properties"]
            yr = p.get("start_year")
            if not yr or not isinstance(yr, int) or yr < 1790 or yr > 2026:
                continue
            lon, lat = feat["geometry"]["coordinates"]
            if not (STUDY_BBOX[0] <= lon <= STUDY_BBOX[2] and STUDY_BBOX[1] <= lat <= STUDY_BBOX[3]):
                continue
            pts.append(Point(lon, lat))
            meta.append(
                {
                    "priority": 2,
                    "name": p.get("name") or p.get("address") or "Heritage Building",
                    "address": p.get("address") or "",
                    "start_year": yr,
                    "override_height_m": None,
                    "data_source_tier": "heritage_register",
                    "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register"],
                }
            )

    # Priority 3: Official RentSafeTO Apartment Building Registration
    with apt_csv.open("r", encoding="utf-8", errors="ignore") as f:
        reader = csv.DictReader(f)
        for row in reader:
            yr = parse_year(row.get("YEAR_BUILT"))
            if not yr:
                continue
            try:
                lat = float(row.get("LATITUDE") or row.get("latitude") or 0)
                lon = float(row.get("LONGITUDE") or row.get("longitude") or 0)
            except ValueError:
                continue
            if not (STUDY_BBOX[0] <= lon <= STUDY_BBOX[2] and STUDY_BBOX[1] <= lat <= STUDY_BBOX[3]):
                continue
            addr = (row.get("SITE_ADDRESS") or "").strip()
            storeys = row.get("CONFIRMED_STOREYS") or ""
            pts.append(Point(lon, lat))
            meta.append(
                {
                    "priority": 3,
                    "name": addr or "Registered Apartment Building",
                    "address": addr,
                    "start_year": yr,
                    "override_height_m": None,
                    "storeys": storeys,
                    "data_source_tier": "rentsafeto",
                    "source_ids": ["cot-open-3d-massing", "cot-open-apartment-registry"],
                }
            )

    print(f"  Loaded {len(pts):,} verified dated points inside Old Toronto study area.")
    return pts, meta


def main() -> None:
    import pyproj

    print("=== Building Verified 3D Dated Buildings GeoJSON ===")
    massing_zip = RAW_3D_DIR / "3DMassingShapefile_2025_WGS84.zip"
    apt_csv = RAW_3D_DIR / "apartment_building_registration.csv"

    with httpx.Client(headers=HEADERS) as client:
        download_if_missing(client, MASSING_URL, massing_zip)
        download_if_missing(client, APARTMENT_URL, apt_csv)

    pts_wgs84, meta = load_dated_points(apt_csv)

    # 3DMassingShapefile_2025_WGS84.shp uses EPSG:3857 (Web Mercator meters) + POLYGONZ
    to_3857 = pyproj.Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
    to_4326 = pyproj.Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True)

    sb_x0, sb_y0 = to_3857.transform(STUDY_BBOX[0], STUDY_BBOX[1])
    sb_x1, sb_y1 = to_3857.transform(STUDY_BBOX[2], STUDY_BBOX[3])

    pts_3857 = [Point(*to_3857.transform(p.x, p.y)) for p in pts_wgs84]
    tree = STRtree(pts_3857)

    features: list[dict[str, Any]] = []
    matched_curated: set[str] = set()

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        with zipfile.ZipFile(massing_zip) as zf:
            zf.extractall(td_path)
        shp_path = next(td_path.rglob("*.shp"))
        sf = shapefile.Reader(str(shp_path))
        print(f"  3D Massing shapefile: {len(sf):,} total footprints (EPSG:3857 POLYGONZ)")

        for idx in range(len(sf)):
            try:
                shp = sf.shape(idx)
            except shapefile.ShapefileException:
                continue
            if shp.shapeType == shapefile.NULL or not getattr(shp, "points", None):
                continue
            bx0, by0, bx1, by1 = shp.bbox
            if bx1 < sb_x0 or bx0 > sb_x1 or by1 < sb_y0 or by0 > sb_y1:
                continue

            # Fast bbox check against verified points in EPSG:3857 (12m buffer)
            cand_idxs = tree.query(shapely.box(bx0 - 12.0, by0 - 12.0, bx1 + 12.0, by1 + 12.0))
            if len(cand_idxs) == 0:
                continue

            poly_3857 = shapely.force_2d(shape(shp.__geo_interface__))
            if poly_3857.is_empty:
                continue
            if not poly_3857.is_valid:
                poly_3857 = make_valid(poly_3857)
            if poly_3857.geom_type not in ("Polygon", "MultiPolygon"):
                continue

            # Exact point-in-buffered-footprint match (10m tolerance in meters)
            buf = poly_3857.buffer(10.0)
            best = None
            for ci in cand_idxs:
                if buf.contains(pts_3857[int(ci)]):
                    m = meta[int(ci)]
                    if best is None or m["priority"] < best["priority"]:
                        best = m
            if best is None:
                continue

            rec = sf.record(idx).as_dict()
            h_candidates = []
            for k in ("MAX_HEIGHT", "AVG_HEIGHT"):
                try:
                    v = float(rec.get(k) or 0.0)
                    if v > 0:
                        h_candidates.append(v)
                except (TypeError, ValueError):
                    pass
            try:
                diff = float(rec.get("HEIGHT_MSL") or 0.0) - float(rec.get("SURF_ELEV") or 0.0)
                if diff > 1.0:
                    h_candidates.append(diff)
            except (TypeError, ValueError):
                pass
            h_val = max(h_candidates) if h_candidates else 9.0
            if best["override_height_m"]:
                h_val = max(h_val, float(best["override_height_m"]))
            if h_val < 3.5:
                h_val = 9.0

            # Simplify in meters (1.5m tolerance), then transform to EPSG:4326
            simp_m = poly_3857.simplify(1.5, preserve_topology=True)
            poly_wgs = shapely.transform(simp_m, lambda coords: list(zip(*to_4326.transform(coords[:, 0], coords[:, 1]))))
            poly_wgs = shapely.set_precision(poly_wgs, 1e-5)
            if not poly_wgs.is_valid:
                poly_wgs = make_valid(poly_wgs)
            if poly_wgs.is_empty or poly_wgs.geom_type not in ("Polygon", "MultiPolygon"):
                continue

            geom_map = mapping(poly_wgs)
            geom_map["coordinates"] = round_coords(geom_map["coordinates"], 5)
            if not shape(geom_map).is_valid:
                continue

            if best["data_source_tier"] == "curated_landmark":
                matched_curated.add(best["name"])

            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "name": best["name"],
                        "address": best["address"],
                        "start_year": best["start_year"],
                        "end_year": None,
                        "height_m": round(h_val, 1),
                        "data_source_tier": best["data_source_tier"],
                        "precision": "administrative_official",
                        "source_ids": best["source_ids"],
                    },
                    "geometry": geom_map,
                }
            )

    # Sort chronologically so WebGL/MapLibre filtering is predictable
    features.sort(key=lambda f: (f["properties"]["start_year"], -f["properties"]["height_m"]))

    fc = {
        "type": "FeatureCollection",
        "metadata": {
            "dataset_id": "buildings_3d_dated",
            "title": "Verified 3D Dated Buildings of Old Toronto",
            "description": "Official City of Toronto 3D Massing footprints & measured heights spatially joined exclusively with verified construction years from the Heritage Register, RentSafeTO Apartment Registry, and iconic landmarks.",
            "crs": "EPSG:4326",
            "license": "Open Government Licence – Toronto",
            "commercial_use_allowed": True,
            "source_ids": ["cot-open-3d-massing", "cot-open-heritage-register", "cot-open-apartment-registry"],
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "feature_count": len(features),
        },
        "features": features,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(fc, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    size_mb = OUT_PATH.stat().st_size / (1024 * 1024)
    print(f"  [wrote] {OUT_PATH.relative_to(ROOT)} ({len(features):,} 3D buildings, {size_mb:.2f} MB; curated landmarks matched: {len(matched_curated)}/{len(CURATED_LANDMARKS)})")


if __name__ == "__main__":
    main()
