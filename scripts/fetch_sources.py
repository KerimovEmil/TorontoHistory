#!/usr/bin/env python3
"""Reproducible fetcher for primary Toronto historical GIS & Open Data archives.

Downloads verified datasets from:
  1. Borealis (University of Toronto Map & Data Library Dataverse API)
  2. City of Toronto Open Data Portal (CKAN API)

Raw archives are saved into gitignored `data/raw/` and cryptographically logged
in `data/manifests/raw_downloads.json` with SHA-256 digests.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
MANIFEST_PATH = ROOT / "data" / "manifests" / "raw_downloads.json"

HEADERS = {"User-Agent": "TorontoHistory-DataPipeline/0.1 (+https://github.com/KerimovEmil/TorontoHistory)"}

# Borealis DOIs -> filenames to fetch (keeps heavy raster/photo archives selective)
BOREALIS_TARGETS: list[dict[str, Any]] = [
    {
        "key": "annexations_1834_1967",
        "doi": "doi:10.5683/SP3/XN2NRW",
        "source_id": "borealis-fortin-2023-annexations",
        "include_extensions": [".zip"],
    },
    {
        "key": "wards_1834_1914",
        "doi": "doi:10.5683/SP3/J9NXFN",
        "source_id": "borealis-fortin-2022-wards",
        "include_extensions": [".zip", ".tar"],
    },
    {
        "key": "streetcar_routes_1861_1961",
        "doi": "doi:10.5683/SP3/SCB4JJ",
        "source_id": "borealis-fortin-2022-streetcars",
        "include_files": ["toronto_streetcar_routes_to_1961June2022.tar"],
    },
    {
        "key": "hydrography_1802_1886",
        "doi": "doi:10.5683/SP2/IYS0K9",
        "source_id": "borealis-fortin-2020-hydrography",
        "include_extensions": [".zip"],
        "max_mb": 10.0,
    },
    {
        "key": "lost_rivers",
        "doi": "doi:10.5683/SP2/2AHETH",
        "source_id": "borealis-fortin-2022-lost-rivers",
        "include_files": ["BestInterpretedLostRIversMay12_2017.zip"],
    },
]

# City of Toronto Open Data CKAN packages
CKAN_TARGETS: list[dict[str, Any]] = [
    {
        "key": "former_municipality_boundaries",
        "package_id": "former-municipality-boundaries",
        "source_id": "cot-open-former-municipalities",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "4326",
    },
    {
        "key": "regional_municipal_boundary",
        "package_id": "regional-municipal-boundary",
        "source_id": "cot-open-regional-boundary",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "wgs84",
    },
    {
        "key": "heritage_shoreline_evolution",
        "package_id": "heritage-shoreline-evolution",
        "source_id": "cot-open-shoreline-evolution",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "wgs84",
    },
    {
        "key": "heritage_conservation_districts",
        "package_id": "heritage-conservation-districts",
        "source_id": "cot-open-heritage-districts",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "wgs84",
    },
    {
        "key": "heritage_register",
        "package_id": "heritage-register",
        "source_id": "cot-open-heritage-register",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "wgs84",
    },
    {
        "key": "neighbourhoods_modern",
        "package_id": "neighbourhoods",
        "source_id": "cot-open-neighbourhoods",
        "preferred_formats": ["GEOJSON", "SHP"],
        "prefer_name_contains": "4326",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(client: httpx.Client, url: str, dest: Path) -> dict[str, Any]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  [cache] {dest.relative_to(ROOT)} ({dest.stat().st_size:,} bytes)")
    else:
        print(f"  [fetch] {url} -> {dest.relative_to(ROOT)}")
        with client.stream("GET", url, follow_redirects=True, timeout=120.0) as resp:
            resp.raise_for_status()
            with dest.open("wb") as f:
                for chunk in resp.iter_bytes(chunk_size=65536):
                    f.write(chunk)
    return {
        "local_path": str(dest.relative_to(ROOT)),
        "bytes": dest.stat().st_size,
        "sha256": sha256_file(dest),
    }


def fetch_borealis(client: httpx.Client, records: list[dict[str, Any]]) -> None:
    print("=== Fetching Borealis (U of T HGIS) Datasets ===")
    for target in BOREALIS_TARGETS:
        doi = target["doi"]
        meta_url = f"https://borealisdata.ca/api/datasets/:persistentId/?persistentId={doi}"
        resp = client.get(meta_url, timeout=30.0)
        resp.raise_for_status()
        lv = resp.json()["data"]["latestVersion"]
        files = lv.get("files", [])
        out_dir = RAW_DIR / "borealis" / target["key"]

        matched = 0
        for fentry in files:
            df = fentry["dataFile"]
            fname = df["filename"]
            size_mb = df.get("filesize", 0) / (1024 * 1024)
            if fentry.get("restricted"):
                continue
            if "include_files" in target and fname not in target["include_files"]:
                continue
            if "include_extensions" in target and not any(
                fname.lower().endswith(ext) for ext in target["include_extensions"]
            ):
                continue
            if "max_mb" in target and size_mb > target["max_mb"]:
                continue

            fid = df["id"]
            dl_url = f"https://borealisdata.ca/api/access/datafile/{fid}"
            info = download_file(client, dl_url, out_dir / fname)
            records.append(
                {
                    "provider": "borealis",
                    "dataset_key": target["key"],
                    "source_id": target["source_id"],
                    "persistent_id": doi,
                    "filename": fname,
                    "download_url": dl_url,
                    **info,
                }
            )
            matched += 1
        print(f"  -> {target['key']}: {matched} file(s) ready")


def pick_ckan_resource(resources: list[dict[str, Any]], target: dict[str, Any]) -> dict[str, Any]:
    pref_fmts = [f.upper() for f in target["preferred_formats"]]
    hint = target.get("prefer_name_contains", "").lower()

    for fmt in pref_fmts:
        candidates = [r for r in resources if (r.get("format") or "").upper() == fmt and r.get("url")]
        if not candidates:
            continue
        if hint:
            hinted = [r for r in candidates if hint in (r.get("name", "") + r.get("url", "")).lower()]
            if hinted:
                return hinted[0]
        return candidates[0]
    raise RuntimeError(f"No suitable resource found for CKAN package {target['package_id']}")


def fetch_ckan(client: httpx.Client, records: list[dict[str, Any]]) -> None:
    print("\n=== Fetching City of Toronto Open Data (CKAN) Datasets ===")
    for target in CKAN_TARGETS:
        pkg_id = target["package_id"]
        meta_url = f"https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/package_show?id={pkg_id}"
        resp = client.get(meta_url, timeout=30.0)
        resp.raise_for_status()
        pkg = resp.json()["result"]
        res = pick_ckan_resource(pkg["resources"], target)
        dl_url = res["url"]
        ext = Path(dl_url.split("?")[0]).suffix or f".{res['format'].lower()}"
        fname = f"{target['key']}{ext}"
        dest = RAW_DIR / "toronto_opendata" / target["key"] / fname
        info = download_file(client, dl_url, dest)
        records.append(
            {
                "provider": "toronto_opendata_ckan",
                "dataset_key": target["key"],
                "source_id": target["source_id"],
                "package_id": pkg_id,
                "resource_name": res.get("name"),
                "format": res.get("format"),
                "filename": fname,
                "download_url": dl_url,
                **info,
            }
        )


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)

    records: list[dict[str, Any]] = []
    with httpx.Client(headers=HEADERS) as client:
        fetch_borealis(client, records)
        fetch_ckan(client, records)

    manifest = {
        "schema_version": "1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_files": len(records),
        "total_bytes": sum(r["bytes"] for r in records),
        "downloads": records,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\nManifest written to {MANIFEST_PATH.relative_to(ROOT)} ({len(records)} files, {manifest['total_bytes'] / (1024*1024):.2f} MB total).")


if __name__ == "__main__":
    main()
