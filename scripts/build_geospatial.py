#!/usr/bin/env python3
"""Normalize raw Toronto historical GIS archives into web-ready EPSG:4326 GeoJSON.

Reads archives downloaded by `scripts/fetch_sources.py` from `data/raw/`,
reprojects all geometries to WGS84 (EPSG:4326) with 6-decimal precision,
repairs invalid polygons via `shapely.make_valid`, attaches standardized temporal
and source provenance metadata, and emits:
  - `data/boundaries/*.geojson` + `data/boundaries/boundary_eras_index.json`
  - `data/physical/*.geojson`
"""

from __future__ import annotations

import json
import re
import tarfile
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pyproj
import shapefile
from shapely.geometry import mapping, shape
from shapely.ops import transform, unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
BOUNDARIES_DIR = ROOT / "data" / "boundaries"
PHYSICAL_DIR = ROOT / "data" / "physical"

WGS84 = pyproj.CRS("EPSG:4326")
NOW_ISO = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def round_coords(obj: Any, ndigits: int = 6) -> Any:
    if isinstance(obj, float):
        return round(obj, ndigits)
    if isinstance(obj, list):
        return [round_coords(x, ndigits) for x in obj]
    if isinstance(obj, tuple):
        return [round_coords(x, ndigits) for x in obj]
    return obj


def transform_geom(geom: Any, transformer: pyproj.Transformer | None) -> Any:
    if transformer is None:
        return geom
    import shapely
    return shapely.transform(geom, lambda coords: list(zip(*transformer.transform(coords[:, 0], coords[:, 1]))))


def iter_valid_shape_records(sf: shapefile.Reader):
    """Iterate shapefile records safely, skipping corrupted/empty geometries."""
    for idx in range(len(sf)):
        try:
            shp = sf.shape(idx)
            rec = sf.record(idx)
        except shapefile.ShapefileException:
            continue
        if shp.shapeType == shapefile.NULL or not getattr(shp, "points", None):
            continue
        yield idx, shp, rec


def clean_geometry(geom_dict: dict[str, Any], transformer: pyproj.Transformer | None = None) -> dict[str, Any] | None:
    import shapely

    geom = shape(geom_dict)
    if geom.is_empty:
        return None
    if transformer is not None:
        geom = transform_geom(geom, transformer)
    geom = shapely.set_precision(geom, 1e-6)
    if not geom.is_valid:
        geom = make_valid(geom)
    if geom.is_empty:
        return None
    # Strip GeometryCollections down to matching dominant geometry if needed
    if geom.geom_type == "GeometryCollection":
        polys = [g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
        lines = [g for g in geom.geoms if g.geom_type in ("LineString", "MultiLineString")]
        if polys:
            geom = unary_union(polys)
        elif lines:
            geom = unary_union(lines)
        else:
            return None
    m = mapping(geom)
    m["coordinates"] = round_coords(m["coordinates"], 6)
    # Final post-round validity check
    if not shape(m).is_valid:
        fixed = make_valid(shape(m))
        if fixed.geom_type == "GeometryCollection":
            parts = [g for g in fixed.geoms if g.geom_type in ("Polygon", "MultiPolygon", "LineString", "MultiLineString")]
            fixed = unary_union(parts) if parts else fixed
        m = mapping(fixed)
    return m


def get_transformer(shp_path: Path, sf: shapefile.Reader) -> pyproj.Transformer | None:
    prj = shp_path.with_suffix(".prj")
    if prj.exists():
        wkt = prj.read_text(errors="ignore").strip()
        if wkt:
            try:
                src_crs = pyproj.CRS.from_wkt(wkt)
                if src_crs.is_geographic and src_crs.to_epsg() == 4326:
                    return None
                return pyproj.Transformer.from_crs(src_crs, WGS84, always_xy=True)
            except Exception:
                pass
    # Fallback heuristic from bounding box
    xmin, ymin, xmax, ymax = sf.bbox
    if -180 <= xmin <= 180 and -90 <= ymin <= 90 and -180 <= xmax <= 180 and -90 <= ymax <= 90:
        return None
    # Standard Toronto UTM Zone 17N (NAD83)
    return pyproj.Transformer.from_crs("EPSG:26917", WGS84, always_xy=True)


def extract_recursive(archive_path: Path, dest_dir: Path) -> None:
    dest_dir.mkdir(parents=True, exist_ok=True)
    if archive_path.suffix.lower() == ".zip":
        with zipfile.ZipFile(archive_path) as zf:
            zf.extractall(dest_dir)
    elif archive_path.suffix.lower() == ".tar":
        with tarfile.open(archive_path) as tf:
            tf.extractall(dest_dir, filter="data")
    # Handle nested zips inside tars (e.g. streetcars)
    for nested in list(dest_dir.rglob("*.zip")):
        nested_dir = nested.with_suffix("")
        if not nested_dir.exists():
            nested_dir.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(nested) as zf:
                zf.extractall(nested_dir)


def write_fc(
    out_path: Path,
    dataset_id: str,
    title: str,
    description: str,
    license_str: str,
    commercial_use_allowed: bool,
    source_ids: list[str],
    features: list[dict[str, Any]],
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fc = {
        "type": "FeatureCollection",
        "metadata": {
            "dataset_id": dataset_id,
            "title": title,
            "description": description,
            "crs": "EPSG:4326",
            "license": license_str,
            "commercial_use_allowed": commercial_use_allowed,
            "source_ids": source_ids,
            "generated_at": NOW_ISO,
            "feature_count": len(features),
        },
        "features": features,
    }
    out_path.write_text(json.dumps(fc, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    print(f"  [wrote] {out_path.relative_to(ROOT)} ({len(features)} features, {size_kb:.1f} KB)")


def parse_year(val: Any) -> int | None:
    if val is None:
        return None
    m = re.search(r"(1[6-9]\d{2}|20\d{2})", str(val))
    return int(m.group(1)) if m else None


def build_indigenous_treaties() -> None:
    """Reference spatial footprints of Treaty 13 (1787/1805), Williams Treaties (1923), and key Indigenous sites."""
    features = [
        {
            "type": "Feature",
            "properties": {
                "name": "Treaty 13 — Toronto Purchase (1787 / 1805)",
                "feature_class": "treaty_footprint",
                "treaty_number": "Treaty 13",
                "nations": "Mississaugas of the Credit First Nation",
                "start_year": 1787,
                "end_year": 2010,
                "start_date": "1787-09-23",
                "end_date": "1805-08-01",
                "precision": "approximate_historical",
                "notes": "Original 1787 agreement was found invalid; re-executed August 1, 1805 covering ~250,808 acres from Etobicoke Creek to Ashbridges Bay/Scarborough line and north ~28 miles. Disputed Toronto Islands & area settled in 2010 (CAD $145M). Footprint clipped to Toronto region context.",
                "source_ids": ["cirnac-treaty-13-toronto-purchase"],
            },
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-79.5450, 43.5850],
                    [-79.3100, 43.6630],
                    [-79.3750, 43.8450],
                    [-79.6250, 43.8000],
                    [-79.5450, 43.5850],
                ]],
            },
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Williams Treaties — Eastern Toronto / Rouge Tract (1923)",
                "feature_class": "treaty_footprint",
                "treaty_number": "Williams Treaties (1923)",
                "nations": "Chippewas of Beausoleil, Georgina Island, Rama; Mississaugas of Alderville, Curve Lake, Hiawatha, Scugog Island",
                "start_year": 1923,
                "end_year": 2018,
                "start_date": "1923-10-31",
                "end_date": "2018-11-17",
                "precision": "approximate_historical",
                "notes": "Covers eastern Scarborough and lands east of the 1805 Toronto Purchase line toward the Rouge River and Lake Simcoe watershed; Specific Claim settled in 2018.",
                "source_ids": ["cirnac-williams-treaties-1923"],
            },
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-79.3100, 43.6630],
                    [-79.1150, 43.7900],
                    [-79.1650, 43.8550],
                    [-79.3750, 43.8450],
                    [-79.3100, 43.6630],
                ]],
            },
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Toronto Carrying Place Trail (Humber River Portage Corridor)",
                "feature_class": "indigenous_portage_route",
                "start_year": -1000,
                "end_year": 1793,
                "start_date": None,
                "end_date": None,
                "precision": "approximate_historical",
                "notes": "Major Indigenous trade and travel route connecting Lake Ontario via the Humber River to Lake Simcoe and Georgian Bay, used for millennia by Wendat, Haudenosaunee, and Anishinaabe peoples.",
                "source_ids": ["cirnac-treaty-13-toronto-purchase", "the-canadian-encyclopedia-toronto"],
            },
            "geometry": {
                "type": "LineString",
                "coordinates": [
                    [-79.4715, 43.6318],
                    [-79.4900, 43.6550],
                    [-79.5120, 43.6880],
                    [-79.5400, 43.7250],
                    [-79.5680, 43.7600],
                ],
            },
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Teiaiagon (Seneca / Haudenosaunee Village Site, Humber River)",
                "feature_class": "indigenous_settlement",
                "start_year": 1660,
                "end_year": 1687,
                "start_date": None,
                "end_date": None,
                "precision": "approximate_historical",
                "notes": "Major 17th-century Seneca village overlooking the Humber River near modern Baby Point, controlling the southern terminus of the Toronto Carrying Place Trail.",
                "source_ids": ["the-canadian-encyclopedia-toronto"],
            },
            "geometry": {"type": "Point", "coordinates": [-79.4944, 43.6572]},
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Ganatsekwyagon (Seneca Village Site, Rouge River)",
                "feature_class": "indigenous_settlement",
                "start_year": 1660,
                "end_year": 1687,
                "start_date": None,
                "end_date": None,
                "precision": "approximate_historical",
                "notes": "17th-century Seneca village at the mouth of the Rouge River anchoring the eastern branch of the Carrying Place Trail.",
                "source_ids": ["the-canadian-encyclopedia-toronto", "cirnac-williams-treaties-1923"],
            },
            "geometry": {"type": "Point", "coordinates": [-79.1310, 43.8020]},
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Fort Rouillé (Fort Toronto) Site",
                "feature_class": "french_trading_post",
                "start_year": 1750,
                "end_year": 1759,
                "start_date": "1750",
                "end_date": "1759-07",
                "precision": "survey_exact",
                "notes": "French trading fort built on the Lake Ontario shore (modern Exhibition Place grounds) to intercept fur trade along the Humber portage; burned by retreating French garrison in July 1759.",
                "source_ids": ["the-canadian-encyclopedia-toronto", "cot-archives-history"],
            },
            "geometry": {"type": "Point", "coordinates": [-79.4234, 43.6316]},
        },
    ]
    write_fc(
        BOUNDARIES_DIR / "indigenous_treaties.geojson",
        dataset_id="indigenous_treaties",
        title="Indigenous Landmarks, Portage Routes & Historical Treaties (Pre-1793–1923)",
        description="Reference footprints of Treaty 13 (Toronto Purchase), Williams Treaties, and documented Indigenous settlements and portage routes in the Toronto region.",
        license_str="Public Historical Facts / Open Government Licence – Canada",
        commercial_use_allowed=True,
        source_ids=["cirnac-treaty-13-toronto-purchase", "cirnac-williams-treaties-1923", "the-canadian-encyclopedia-toronto"],
        features=features,
    )


def build_town_of_york() -> None:
    """Reconstructed Town of York survey stages (1793 10-block plan and 1797 New Town expansion)."""
    features = [
        {
            "type": "Feature",
            "properties": {
                "name": "Town of York — Original 10-Block Plan (Aitken Survey, 1793)",
                "stage": "original_10_blocks",
                "start_year": 1793,
                "end_year": 1797,
                "start_date": "1793-08-27",
                "end_date": "1797-01-01",
                "precision": "digitized_historical_map",
                "notes": "Bounded by George St (west), Duke/Adelaide St E (north), Berkeley St (east), and Palace/Front St E (south). Laid out by Deputy Surveyor Alexander Aitken under Lt.-Gov. John Graves Simcoe.",
                "source_ids": ["firth-town-of-york-champlain-society", "tpl-digital-archive-maps"],
            },
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-79.3712, 43.6494],
                    [-79.3642, 43.6512],
                    [-79.3654, 43.6534],
                    [-79.3724, 43.6516],
                    [-79.3712, 43.6494],
                ]],
            },
        },
        {
            "type": "Feature",
            "properties": {
                "name": "Town of York — New Town Westward Extension (1797–1834)",
                "stage": "new_town_extension",
                "start_year": 1797,
                "end_year": 1834,
                "start_date": "1797",
                "end_date": "1834-03-06",
                "precision": "digitized_historical_map",
                "notes": "Extended the town plot west to Peter Street and north to Lot Street (Queen Street), incorporating the New Town grid prior to 1834 incorporation.",
                "source_ids": ["firth-town-of-york-champlain-society", "tpl-digital-archive-maps"],
            },
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-79.3936, 43.6435],
                    [-79.3642, 43.6512],
                    [-79.3662, 43.6552],
                    [-79.3955, 43.6480],
                    [-79.3936, 43.6435],
                ]],
            },
        },
    ]
    write_fc(
        BOUNDARIES_DIR / "town_of_york_1793_1834.geojson",
        dataset_id="town_of_york_1793_1834",
        title="Town of York Historical Survey Footprints (1793–1834)",
        description="Digitized street-grid envelopes of the 1793 10-block founding plan and 1797 New Town expansion of York prior to incorporation as the City of Toronto in 1834.",
        license_str="Public Domain / Derived from Historical Archival Plans",
        commercial_use_allowed=True,
        source_ids=["firth-town-of-york-champlain-society", "tpl-digital-archive-maps"],
        features=features,
    )


def build_annexations(tmp_root: Path) -> list[dict[str, Any]]:
    arc = RAW_DIR / "borealis" / "annexations_1834_1967" / "AnnexationBounds1967.zip"
    ext = tmp_root / "annexations"
    extract_recursive(arc, ext)
    shp = next(ext.rglob("*.shp"))
    sf = shapefile.Reader(str(shp))
    tr = get_transformer(shp, sf)

    features: list[dict[str, Any]] = []
    for sr in sf.iterShapeRecords():
        rec = sr.record.as_dict()
        geom = clean_geometry(sr.shape.__geo_interface__, tr)
        if not geom:
            continue
        yr = parse_year(rec.get("YrAnxd")) or parse_year(rec.get("DtAnxd"))
        name = str(rec.get("Name") or "Unnamed Annexation").strip()
        dt_str = str(rec.get("DtAnxd") or "").strip() or None
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "name": name,
                    "annexation_number": str(rec.get("AnxNum") or "").strip(),
                    "start_year": yr,
                    "end_year": 1998,
                    "start_date": dt_str,
                    "end_date": "1998-01-01",
                    "precision": "digitized_historical_map",
                    "source_ids": ["borealis-fortin-2023-annexations"],
                },
                "geometry": geom,
            }
        )
    features.sort(key=lambda f: (f["properties"]["start_year"] or 9999, f["properties"]["name"]))
    write_fc(
        BOUNDARIES_DIR / "annexations_1834_1967.geojson",
        dataset_id="annexations_1834_1967",
        title="City of Toronto Historical Annexation Boundaries (1834–1967)",
        description="51 historical annexation polygons showing the territorial expansion of the former City of Toronto from incorporation in 1834 through 1967.",
        license_str="CC-BY-4.0",
        commercial_use_allowed=True,
        source_ids=["borealis-fortin-2023-annexations"],
        features=features,
    )
    return features


def build_wards(tmp_root: Path) -> None:
    ward_dir = RAW_DIR / "borealis" / "wards_1834_1914"
    era_specs = [
        ("wards_1834_1846.zip", 1834, 1846, "1834–1846 Original Wards"),
        ("wards_1847_1859_1882.zip", 1847, 1882, "1847–1882 Mid-19th Century Wards"),
        ("wards_1882_1891.zip", 1882, 1891, "1882–1891 Expanded Wards"),
        ("wards_1891_1908.tar", 1891, 1908, "1891–1908 Numbered Wards"),
    ]
    features: list[dict[str, Any]] = []
    for fname, sy, ey, era_label in era_specs:
        arc = ward_dir / fname
        if not arc.exists():
            continue
        ext = tmp_root / "wards" / arc.stem
        extract_recursive(arc, ext)
        # Pick matching shapefile (wards_1882_1891.zip also bundles wards_1891_1908.shp)
        shps = [p for p in ext.rglob("*.shp") if p.stem == arc.stem] or list(ext.rglob("*.shp"))
        for shp in shps:
            sf = shapefile.Reader(str(shp))
            tr = get_transformer(shp, sf)
            for sr in sf.iterShapeRecords():
                rec = sr.record.as_dict()
                geom = clean_geometry(sr.shape.__geo_interface__, tr)
                if not geom:
                    continue
                wname = str(rec.get("WARDS") or rec.get("NAME") or "Ward").strip()
                features.append(
                    {
                        "type": "Feature",
                        "properties": {
                            "name": wname,
                            "ward_era": era_label,
                            "division": rec.get("DIVISION"),
                            "start_year": sy,
                            "end_year": ey,
                            "start_date": f"{sy}",
                            "end_date": f"{ey}",
                            "precision": "digitized_historical_map",
                            "source_ids": ["borealis-fortin-2022-wards"],
                        },
                        "geometry": geom,
                    }
                )
    write_fc(
        BOUNDARIES_DIR / "wards_1834_1914.geojson",
        dataset_id="wards_1834_1914",
        title="Toronto Historical Ward Boundaries (1834–1914)",
        description="Multi-era municipal ward boundaries across four historical reorganizations between 1834 and 1908.",
        license_str="CC-BY-SA-4.0",
        commercial_use_allowed=True,
        source_ids=["borealis-fortin-2022-wards"],
        features=features,
    )


def build_metro_and_amalgamated(tmp_root: Path) -> None:
    # 1. Former 6 Metro Municipalities
    src_gj = RAW_DIR / "toronto_opendata" / "former_municipality_boundaries" / "former_municipality_boundaries.geojson"
    raw_fc = json.loads(src_gj.read_text(encoding="utf-8"))
    features: list[dict[str, Any]] = []
    for feat in raw_fc["features"]:
        geom = clean_geometry(feat["geometry"])
        if not geom:
            continue
        raw_name = str(feat["properties"].get("AREA_NAME", "")).strip().title()
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "name": raw_name,
                    "former_municipality_code": feat["properties"].get("AREA_SHORT_CODE"),
                    "start_year": 1967,
                    "end_year": 1998,
                    "start_date": "1967-01-01",
                    "end_date": "1998-01-01",
                    "precision": "administrative_official",
                    "notes": "One of the six constituent municipalities of Metropolitan Toronto (1967–1997) amalgamated on January 1, 1998.",
                    "source_ids": ["cot-open-former-municipalities", "ontario-statutes-city-of-toronto-acts"],
                },
                "geometry": geom,
            }
        )
    features.sort(key=lambda f: f["properties"]["name"])
    write_fc(
        BOUNDARIES_DIR / "metro_municipalities_1954_1997.geojson",
        dataset_id="metro_municipalities_1954_1997",
        title="Former Metropolitan Toronto Municipalities (1967–1997)",
        description="Official boundaries of the six former Metropolitan Toronto municipalities (East York, Etobicoke, North York, Scarborough, Old Toronto, and York) prior to January 1, 1998 amalgamation.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-former-municipalities", "ontario-statutes-city-of-toronto-acts"],
        features=features,
    )

    # 2. Amalgamated City of Toronto (1998–present)
    reg_zip = RAW_DIR / "toronto_opendata" / "regional_municipal_boundary" / "regional_municipal_boundary.zip"
    ext = tmp_root / "regional_boundary"
    extract_recursive(reg_zip, ext)
    shp = next(ext.rglob("*.shp"))
    sf = shapefile.Reader(str(shp))
    tr = get_transformer(shp, sf)
    reg_feats = []
    for sr in sf.iterShapeRecords():
        geom = clean_geometry(sr.shape.__geo_interface__, tr)
        if not geom:
            continue
        reg_feats.append(
            {
                "type": "Feature",
                "properties": {
                    "name": "City of Toronto (Amalgamated)",
                    "start_year": 1998,
                    "end_year": None,
                    "start_date": "1998-01-01",
                    "end_date": None,
                    "precision": "administrative_official",
                    "notes": "Unified municipal boundary created by the City of Toronto Act, 1997, effective January 1, 1998.",
                    "source_ids": ["cot-open-regional-boundary", "ontario-statutes-city-of-toronto-acts"],
                },
                "geometry": geom,
            }
        )
    write_fc(
        BOUNDARIES_DIR / "city_boundary_1998_present.geojson",
        dataset_id="city_boundary_1998_present",
        title="City of Toronto Unified Municipal Boundary (1998–Present)",
        description="Official outer municipal boundary of the amalgamated City of Toronto.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-regional-boundary", "ontario-statutes-city-of-toronto-acts"],
        features=reg_feats,
    )

    # 3. Modern 158 Neighbourhoods
    nb_gj = RAW_DIR / "toronto_opendata" / "neighbourhoods_modern" / "neighbourhoods_modern.geojson"
    nb_raw = json.loads(nb_gj.read_text(encoding="utf-8"))
    nb_feats = []
    for feat in nb_raw["features"]:
        geom = clean_geometry(feat["geometry"])
        if not geom:
            continue
        p = feat["properties"]
        nb_feats.append(
            {
                "type": "Feature",
                "properties": {
                    "name": str(p.get("AREA_NAME", "")).strip(),
                    "neighbourhood_code": str(p.get("AREA_LONG_CODE", "")).strip(),
                    "classification": p.get("CLASSIFICATION"),
                    "start_year": 2022,
                    "end_year": None,
                    "precision": "administrative_official",
                    "source_ids": ["cot-open-neighbourhoods"],
                },
                "geometry": geom,
            }
        )
    nb_feats.sort(key=lambda f: f["properties"]["name"])
    write_fc(
        BOUNDARIES_DIR / "neighbourhoods_modern.geojson",
        dataset_id="neighbourhoods_modern",
        title="City of Toronto Neighbourhoods (158-Neighbourhood Model)",
        description="Official 158 social planning neighbourhood boundaries aligned with Statistics Canada census tracts.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-neighbourhoods"],
        features=nb_feats,
    )


def build_shoreline(tmp_root: Path) -> None:
    arc = RAW_DIR / "toronto_opendata" / "heritage_shoreline_evolution" / "heritage_shoreline_evolution.zip"
    ext = tmp_root / "shoreline"
    extract_recursive(arc, ext)
    line_shp = next(p for p in ext.rglob("*.shp") if "LINE" in p.name.upper())
    sf = shapefile.Reader(str(line_shp))
    tr = get_transformer(line_shp, sf)

    # Group line segments by survey layer into clean MultiLineString features per historical survey year
    grouped: dict[str, list[Any]] = {}
    for sr in sf.iterShapeRecords():
        layer = str(sr.record.as_dict().get("LAYER", "UNKNOWN")).strip()
        geom = shape(sr.shape.__geo_interface__)
        if geom.is_empty:
            continue
        if tr is not None:
            geom = transform(tr.transform, geom)
        grouped.setdefault(layer, []).append(geom)

    features: list[dict[str, Any]] = []
    for layer, geoms in sorted(grouped.items(), key=lambda kv: parse_year(kv[0]) or 9999):
        yr = parse_year(layer)
        merged = unary_union(geoms)
        m = clean_geometry(mapping(merged))
        if not m:
            continue
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "name": f"Toronto Harbour Shoreline — {layer.replace('_', ' ')}",
                    "survey_layer": layer,
                    "start_year": yr,
                    "end_year": yr,
                    "start_date": str(yr) if yr else None,
                    "end_date": str(yr) if yr else None,
                    "segment_count": len(geoms),
                    "precision": "digitized_historical_map",
                    "source_ids": ["cot-open-shoreline-evolution"],
                },
                "geometry": m,
            }
        )
    write_fc(
        PHYSICAL_DIR / "shoreline_evolution.geojson",
        dataset_id="shoreline_evolution",
        title="Toronto Heritage Shoreline Evolution (1818–1910)",
        description="Official City of Toronto historical Lake Ontario shoreline positions digitized from 12 historical surveys (Phillpotts 1818 through Goad 1910), merged by survey year.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-shoreline-evolution"],
        features=features,
    )


def build_hydrography(tmp_root: Path) -> None:
    hydro_dir = RAW_DIR / "borealis" / "hydrography_1802_1886"
    target_zips = ["1802.zip", "1834.zip", "1842.zip", "1851.zip", "1857.zip", "1872.zip", "1878.zip", "1886.zip"]
    features: list[dict[str, Any]] = []
    for zname in target_zips:
        arc = hydro_dir / zname
        if not arc.exists():
            continue
        yr = parse_year(zname)
        ext = tmp_root / "hydro" / arc.stem
        extract_recursive(arc, ext)
        for shp in sorted(ext.rglob("*.shp")):
            sf = shapefile.Reader(str(shp))
            tr = get_transformer(shp, sf)
            kind = "creek_or_stream" if "creek" in shp.stem.lower() else "waterbody_or_marsh"
            geoms = []
            for _, shp_obj, _ in iter_valid_shape_records(sf):
                g = shape(shp_obj.__geo_interface__)
                if g.is_empty:
                    continue
                if tr is not None:
                    g = transform_geom(g, tr)
                if not g.is_valid:
                    g = make_valid(g)
                geoms.append(g)
            if not geoms:
                continue
            merged = unary_union(geoms)
            m = clean_geometry(mapping(merged))
            if not m:
                continue
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "name": f"{shp.stem.replace('_', ' ')} ({kind})",
                        "feature_kind": kind,
                        "start_year": yr,
                        "end_year": yr,
                        "precision": "digitized_historical_map",
                        "source_ids": ["borealis-fortin-2020-hydrography"],
                    },
                    "geometry": m,
                }
            )
    write_fc(
        PHYSICAL_DIR / "hydrography_1802_1886.geojson",
        dataset_id="hydrography_1802_1886",
        title="Historical Hydrography of Toronto (1802–1886)",
        description="19th-century shorelines, marshes, and surface creeks digitized from archival maps between 1802 and 1886.",
        license_str="CC-BY-SA-4.0",
        commercial_use_allowed=True,
        source_ids=["borealis-fortin-2020-hydrography"],
        features=features,
    )


def build_lost_rivers(tmp_root: Path) -> None:
    arc = RAW_DIR / "borealis" / "lost_rivers" / "BestInterpretedLostRIversMay12_2017.zip"
    ext = tmp_root / "lost_rivers"
    extract_recursive(arc, ext)
    shp = next(ext.rglob("*.shp"))
    sf = shapefile.Reader(str(shp))
    tr = get_transformer(shp, sf)
    features: list[dict[str, Any]] = []
    for idx, shp_obj, rec_obj in iter_valid_shape_records(sf):
        rec = rec_obj.as_dict()
        geom = clean_geometry(shp_obj.__geo_interface__, tr)
        if not geom:
            continue
        last_nts = parse_year(rec.get("lastNTS")) or parse_year(rec.get("map1date"))
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "name": f"Lost River Segment #{idx + 1} ({rec.get('sourcelaye') or 'Interpreted'})",
                    "source_layer": str(rec.get("sourcelaye") or "").strip(),
                    "start_year": None,
                    "end_year": last_nts,
                    "map1date": rec.get("map1date"),
                    "last_nts_year": last_nts,
                    "precision": "digitized_historical_map",
                    "source_ids": ["borealis-fortin-2022-lost-rivers"],
                },
                "geometry": geom,
            }
        )
    write_fc(
        PHYSICAL_DIR / "lost_rivers.geojson",
        dataset_id="lost_rivers",
        title="Lost Rivers — Disappearing Rivers & Buried Creeks of Toronto",
        description="Digitized historical surface watercourses buried beneath Toronto's urban street grid. Licensed CC BY-NC-SA 4.0 (non-commercial).",
        license_str="CC-BY-NC-SA-4.0",
        commercial_use_allowed=False,
        source_ids=["borealis-fortin-2022-lost-rivers"],
        features=features,
    )


def build_streetcars(tmp_root: Path) -> None:
    arc = RAW_DIR / "borealis" / "streetcar_routes_1861_1961" / "toronto_streetcar_routes_to_1961June2022.tar"
    ext = tmp_root / "streetcars"
    extract_recursive(arc, ext)
    shps = sorted(ext.rglob("*.shp"))
    features: list[dict[str, Any]] = []
    for shp in shps:
        sf = shapefile.Reader(str(shp))
        tr = get_transformer(shp, sf)
        fields = [f[0] for f in sf.fields[1:]]
        for idx, shp_obj, rec_obj in iter_valid_shape_records(sf):
            rec = rec_obj.as_dict()
            geom = clean_geometry(shp_obj.__geo_interface__, tr)
            if not geom:
                continue
            # Inspect common year/name fields dynamically
            name_val = next(
                (str(rec[k]).strip() for k in fields if any(t in k.lower() for t in ["name", "route", "street", "line"]) and rec.get(k)),
                f"{shp.stem} #{idx + 1}",
            )
            sy = next(
                (parse_year(rec[k]) for k in fields if any(t in k.lower() for t in ["start", "open", "begin", "year", "date", "from"]) and parse_year(rec.get(k))),
                parse_year(shp.stem),
            )
            ey = next(
                (parse_year(rec[k]) for k in fields if any(t in k.lower() for t in ["end", "close", "abandon", "to"]) and parse_year(rec.get(k))),
                None,
            )
            props: dict[str, Any] = {
                "name": name_val,
                "start_year": sy,
                "end_year": ey,
                "precision": "digitized_historical_map",
                "source_ids": ["borealis-fortin-2022-streetcars"],
            }
            for k, v in rec.items():
                if v not in (None, "", 0) and k.lower() not in ("id", "objectid"):
                    props[f"src_{k.lower()}"] = str(v) if not isinstance(v, (int, float, bool)) else v
            features.append({"type": "Feature", "properties": props, "geometry": geom})
    write_fc(
        PHYSICAL_DIR / "streetcar_routes_1861_1961.geojson",
        dataset_id="streetcar_routes_1861_1961",
        title="Toronto Historical Streetcar Routes (1861–1961)",
        description="A century of horsecar and electric streetcar routes illustrating how transit shaped Toronto's historical neighbourhoods.",
        license_str="CC-BY-SA-4.0",
        commercial_use_allowed=True,
        source_ids=["borealis-fortin-2022-streetcars"],
        features=features,
    )


def build_heritage(tmp_root: Path) -> None:
    # 1. Heritage Conservation Districts (32 polygons)
    hcd_arc = RAW_DIR / "toronto_opendata" / "heritage_conservation_districts" / "heritage_conservation_districts.zip"
    ext_hcd = tmp_root / "hcd"
    extract_recursive(hcd_arc, ext_hcd)
    shp_hcd = next(ext_hcd.rglob("*.shp"))
    sf_hcd = shapefile.Reader(str(shp_hcd))
    tr_hcd = get_transformer(shp_hcd, sf_hcd)
    hcd_feats = []
    for sr in sf_hcd.iterShapeRecords():
        rec = sr.record.as_dict()
        geom = clean_geometry(sr.shape.__geo_interface__, tr_hcd)
        if not geom:
            continue
        des_date = rec.get("HCD_DESDAT")
        sy = des_date.year if hasattr(des_date, "year") else parse_year(des_date)
        hcd_feats.append(
            {
                "type": "Feature",
                "properties": {
                    "name": str(rec.get("HCD_NAME") or "Heritage District").strip(),
                    "status": str(rec.get("HCD_TYPE") or "").strip(),
                    "former_municipality": str(rec.get("HCD_FORMUN") or "").strip(),
                    "bylaw": str(rec.get("HCD_BYLAWN") or "").strip(),
                    "start_year": sy,
                    "end_year": None,
                    "precision": "administrative_official",
                    "source_ids": ["cot-open-heritage-districts"],
                },
                "geometry": geom,
            }
        )
    write_fc(
        PHYSICAL_DIR / "heritage_conservation_districts.geojson",
        dataset_id="heritage_conservation_districts",
        title="Toronto Heritage Conservation Districts (Part V)",
        description="Official Part V Heritage Conservation District polygons designated under the Ontario Heritage Act.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-heritage-districts"],
        features=hcd_feats,
    )

    # 2. Dated Part IV Designated Heritage Landmarks from Heritage Register (keeps file compact & high-signal)
    hr_arc = RAW_DIR / "toronto_opendata" / "heritage_register" / "heritage_register.zip"
    ext_hr = tmp_root / "heritage_register"
    extract_recursive(hr_arc, ext_hr)
    shp_hr = next(ext_hr.rglob("*.shp"))
    sf_hr = shapefile.Reader(str(shp_hr))
    tr_hr = get_transformer(shp_hr, sf_hr)
    hr_feats = []
    for sr in sf_hr.iterShapeRecords():
        rec = sr.record.as_dict()
        status = str(rec.get("STATUS") or "").strip()
        constr = parse_year(rec.get("CONSTRUCTI"))
        # Keep individually designated Part IV landmarks OR properties with a verified construction year
        if "Part IV" not in status and constr is None:
            continue
        geom = clean_geometry(sr.shape.__geo_interface__, tr_hr)
        if not geom:
            continue
        addr = " ".join(str(rec.get("ADDRESS") or "").split())
        desc = str(rec.get("DESCRIPTIO") or "").strip()
        label = desc.split(";")[0][:120].strip() if desc else addr or "Heritage Property"
        hr_feats.append(
            {
                "type": "Feature",
                "properties": {
                    "name": label,
                    "address": addr,
                    "status": status,
                    "building_type": str(rec.get("BUILDING_T") or "").strip(),
                    "architect": str(rec.get("ARCHITECT_") or "").strip() or None,
                    "former_municipality": str(rec.get("FORMER_MUN") or "").strip(),
                    "start_year": constr,
                    "end_year": parse_year(rec.get("YEAR_DEMOL")),
                    "precision": "administrative_official",
                    "source_ids": ["cot-open-heritage-register"],
                },
                "geometry": geom,
            }
        )
    write_fc(
        PHYSICAL_DIR / "heritage_landmarks.geojson",
        dataset_id="heritage_landmarks",
        title="Toronto Designated & Dated Heritage Register Landmarks",
        description="Individually designated Part IV properties and dated heritage structures extracted from the official City of Toronto Heritage Register.",
        license_str="Open Government Licence – Toronto",
        commercial_use_allowed=True,
        source_ids=["cot-open-heritage-register"],
        features=hr_feats,
    )


def build_boundary_eras_index(annex_feats: list[dict[str, Any]]) -> None:
    """Master chronological index linking boundary animation keyframes to GeoJSON layers."""
    annex_years = sorted({f["properties"]["start_year"] for f in annex_feats if f["properties"]["start_year"]})
    eras = [
        {
            "era_id": "pre_1793_indigenous",
            "label": "Pre-1793: Indigenous Homelands, Portage Trails & Treaties",
            "start_year": -1000,
            "end_year": 1793,
            "layers": ["data/boundaries/indigenous_treaties.geojson"],
            "description": "Huron-Wendat, Haudenosaunee, and Mississaugas of the Credit presence along the Toronto Carrying Place Trail; 1750 Fort Rouillé; 1787/1805 Treaty 13 Toronto Purchase.",
            "source_ids": ["cirnac-treaty-13-toronto-purchase", "cirnac-williams-treaties-1923", "the-canadian-encyclopedia-toronto"],
        },
        {
            "era_id": "1793_1834_town_of_york",
            "label": "1793–1834: Town of York (Capital of Upper Canada)",
            "start_year": 1793,
            "end_year": 1834,
            "layers": ["data/boundaries/town_of_york_1793_1834.geojson", "data/physical/shoreline_evolution.geojson"],
            "description": "Aitken 10-block founding plan (1793) and 1797 westward New Town extension along the natural Lake Ontario shoreline.",
            "source_ids": ["firth-town-of-york-champlain-society", "tpl-digital-archive-maps", "cot-open-shoreline-evolution"],
        },
        {
            "era_id": "1834_1882_early_city",
            "label": "1834–1882: Incorporation of Toronto & Early Wards",
            "start_year": 1834,
            "end_year": 1882,
            "layers": ["data/boundaries/annexations_1834_1967.geojson", "data/boundaries/wards_1834_1914.geojson"],
            "filter_max_year": 1882,
            "description": "City of Toronto incorporated March 6, 1834 (City & Liberties) bounded roughly by Bathurst, Bloor/Queen, Parliament/Don River, and Lake Ontario.",
            "source_ids": ["borealis-fortin-2023-annexations", "borealis-fortin-2022-wards", "ontario-statutes-city-of-toronto-acts"],
        },
        {
            "era_id": "1883_1914_great_annexations",
            "label": "1883–1914: The Great Annexation & Streetcar Boom",
            "start_year": 1883,
            "end_year": 1914,
            "layers": [
                "data/boundaries/annexations_1834_1967.geojson",
                "data/boundaries/wards_1834_1914.geojson",
                "data/physical/streetcar_routes_1861_1961.geojson",
            ],
            "filter_max_year": 1914,
            "description": "Rapid annexation of Yorkville (1883), Brockton (1884), Parkdale (1889), Rosedale (1905), East Toronto (1908), West Toronto Junction (1909), Earlscourt (1910), North Toronto & Moore Park (1912).",
            "source_ids": ["borealis-fortin-2023-annexations", "borealis-fortin-2022-streetcars"],
        },
        {
            "era_id": "1915_1953_interwar_consolidation",
            "label": "1915–1953: Interwar Growth & Harbourfront Reclamation",
            "start_year": 1915,
            "end_year": 1953,
            "layers": ["data/boundaries/annexations_1834_1967.geojson", "data/physical/shoreline_evolution.geojson"],
            "filter_max_year": 1953,
            "description": "Minor border adjustments to the City of Toronto while surrounding York County townships (North York, Etobicoke, Scarborough, York, East York) suburbanize rapidly.",
            "source_ids": ["borealis-fortin-2023-annexations", "cot-open-shoreline-evolution"],
        },
        {
            "era_id": "1954_1997_metro_toronto",
            "label": "1954–1997: Municipality of Metropolitan Toronto",
            "start_year": 1954,
            "end_year": 1997,
            "layers": ["data/boundaries/metro_municipalities_1954_1997.geojson", "data/boundaries/annexations_1834_1967.geojson"],
            "description": "Two-tier Metro Toronto federation established Jan 1, 1954 (originally 13 municipalities), consolidated in 1967 into 6 municipalities (Old Toronto annexing Forest Hill & Swansea, plus York, East York, North York, Etobicoke, and Scarborough).",
            "source_ids": ["cot-open-former-municipalities", "ontario-statutes-city-of-toronto-acts"],
        },
        {
            "era_id": "1998_present_amalgamated",
            "label": "1998–Present: Amalgamated City of Toronto (Megacity)",
            "start_year": 1998,
            "end_year": None,
            "layers": ["data/boundaries/city_boundary_1998_present.geojson", "data/boundaries/neighbourhoods_modern.geojson"],
            "description": "Dissolution of Metro Toronto and merger of the six lower-tier municipalities into a single-tier City of Toronto on January 1, 1998.",
            "source_ids": ["cot-open-regional-boundary", "cot-open-neighbourhoods", "ontario-statutes-city-of-toronto-acts"],
        },
    ]
    out = {
        "schema_version": "1.0",
        "generated_at": NOW_ISO,
        "annexation_keyframe_years": annex_years,
        "eras": eras,
    }
    out_path = BOUNDARIES_DIR / "boundary_eras_index.json"
    out_path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"  [wrote] {out_path.relative_to(ROOT)} ({len(eras)} eras, {len(annex_years)} annexation keyframe years)")


def main() -> None:
    print("=== Building Normalized WGS84 Geospatial Datasets ===")
    with tempfile.TemporaryDirectory() as td:
        tmp_root = Path(td)
        build_indigenous_treaties()
        build_town_of_york()
        annex_feats = build_annexations(tmp_root)
        build_wards(tmp_root)
        build_metro_and_amalgamated(tmp_root)
        build_boundary_eras_index(annex_feats)
        build_shoreline(tmp_root)
        build_hydrography(tmp_root)
        build_lost_rivers(tmp_root)
        build_streetcars(tmp_root)
        build_heritage(tmp_root)
    print("All geospatial datasets built cleanly.")


if __name__ == "__main__":
    main()
