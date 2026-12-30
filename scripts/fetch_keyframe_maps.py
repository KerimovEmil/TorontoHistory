#!/usr/bin/env python3
"""Fetch verified public-domain historical maps of Toronto and build `data/maps/catalog.json`.

Downloads canonical archival scans from Wikimedia Commons (originating from
Library and Archives Canada, Toronto Public Library, and City of Toronto Archives),
saves raw originals into gitignored `data/raw/maps/`, generates crisp web-optimized
`.webp` keyframe previews (<= 2000px long edge, < 2 MB) in `data/maps/keyframes/`,
and writes full cartographic provenance & approximate WGS84 bounding boxes to
`data/maps/catalog.json`.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_MAPS_DIR = ROOT / "data" / "raw" / "maps"
KEYFRAMES_DIR = ROOT / "data" / "maps" / "keyframes"
CATALOG_PATH = ROOT / "data" / "maps" / "catalog.json"

HEADERS = {"User-Agent": "TorontoHistory-DataPipeline/0.1 (https://github.com/KerimovEmil/TorontoHistory)"}
Image.MAX_IMAGE_PIXELS = 250_000_000

MAP_SPECS: list[dict[str, Any]] = [
    {
        "id": "1792-bouchette-toronto-harbour",
        "year": 1792,
        "title": "Plan of Toronto Harbour (Pre-Founding Natural Peninsula & Bay)",
        "cartographer": "Joseph Bouchette",
        "archive_source": "Library and Archives Canada / Toronto Public Library",
        "call_number": "TPL Baldwin Collection / LAC NMC",
        "commons_file": "File:Plan of Toronto Harbour, Joseph Bouchette, 1792.jpg",
        "approx_bbox_wgs84": [-79.44, 43.60, -79.31, 43.67],
        "georeferenced_tile_url": None,
        "notes": "Captures the natural sandbar peninsula (before the 1858 Eastern Gap breach), Ashbridges Bay marsh, and Toronto Bay prior to Simcoe's founding of York.",
        "source_ids": ["lac-cartographic-collection", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1793-aitken-plan-of-york-harbour",
        "year": 1793,
        "title": "Plan of York Harbour Surveyed by Order of Lieut.-Gov. Simcoe",
        "cartographer": "Alexander Aitken",
        "archive_source": "Library and Archives Canada / Toronto Public Library",
        "call_number": "LAC NMC 0016419",
        "commons_file": "File:Plan of York harbour surveyed by order of Lieut. Govr. Simcoe by A. Aitken.jpg",
        "approx_bbox_wgs84": [-79.44, 43.60, -79.32, 43.67],
        "georeferenced_tile_url": None,
        "notes": "Founding survey showing the original 10-block Town of York grid, Garrison (Fort York), and natural shoreline.",
        "source_ids": ["lac-cartographic-collection", "tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1818-phillpotts-plan-of-york",
        "year": 1818,
        "title": "Plan of York (Post-War of 1812 Town, Fort York & Garrison Creek)",
        "cartographer": "George Phillpotts (Royal Engineers)",
        "archive_source": "City of Toronto Archives / Toronto Public Library",
        "call_number": "TPL MT-109",
        "commons_file": "File:1818Phillpotts.mt-109x.jpg",
        "approx_bbox_wgs84": [-79.42, 43.63, -79.35, 43.66],
        "georeferenced_tile_url": None,
        "notes": "Detailed Royal Engineers survey showing post-1813 rebuilt Fort York, Garrison Creek, and the New Town westward grid.",
        "source_ids": ["tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1834-chewett-city-of-toronto-and-liberties",
        "year": 1834,
        "title": "City of Toronto and Liberties (Incorporation Plan)",
        "cartographer": "James Grant Chewett",
        "archive_source": "Toronto Public Library (Baldwin Collection)",
        "call_number": "TPL 912.71354 C32",
        "commons_file": "File:City of Toronto and Liberties, 1834.jpg",
        "approx_bbox_wgs84": [-79.44, 43.62, -79.34, 43.68],
        "georeferenced_tile_url": None,
        "notes": "Documents Toronto's exact 1834 incorporation boundaries, the five original wards, and the surrounding Liberties.",
        "source_ids": ["tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1842-cane-topographical-plan",
        "year": 1842,
        "title": "Topographical Plan of the City and Liberties of Toronto",
        "cartographer": "James Cane",
        "archive_source": "Toronto Public Library / City of Toronto Archives",
        "call_number": "TPL Baldwin Collection 1842",
        "commons_file": "File:Toronto Cane map 1842.jpg",
        "approx_bbox_wgs84": [-79.43, 43.62, -79.34, 43.68],
        "georeferenced_tile_url": "https://www.arcgis.com/home/item.html?id=d38469bfb363441d98b21f239adfd0a3",
        "notes": "Building-footprint-level topographical survey of early Victorian Toronto prior to railway arrival and Esplanade landfill.",
        "source_ids": ["tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1851-dennis-topographical-plan",
        "year": 1851,
        "title": "Topographical Plan of the City of Toronto from Actual Survey",
        "cartographer": "J. Stoughton Dennis, Provincial Land Surveyor",
        "archive_source": "Toronto Public Library / Library and Archives Canada",
        "call_number": "TPL / LAC 1851",
        "commons_file": "File:Topographical plan of the city of Toronto, in the province of Canada, from actual survey, by J Stoughton Dennis, Provincial land surveyor. (29652746254).jpg",
        "approx_bbox_wgs84": [-79.44, 43.62, -79.34, 43.68],
        "georeferenced_tile_url": None,
        "notes": "Shows rapid post-1847 urban growth on the eve of railway construction and harbourfront reclamation.",
        "source_ids": ["tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1858-boulton-toronto",
        "year": 1858,
        "title": "Plan of the City of Toronto (1858)",
        "cartographer": "W.S. & H.C. Boulton",
        "archive_source": "Toronto Public Library / City of Toronto Archives",
        "call_number": "TPL Boulton Atlas 1858",
        "commons_file": "File:Toronto in 1858.jpg",
        "approx_bbox_wgs84": [-79.44, 43.62, -79.34, 43.68],
        "georeferenced_tile_url": "https://www.arcgis.com/home/item.html?id=d38469bfb363441d98b21f239adfd0a3",
        "notes": "Illustrates the newly built Esplanade railway corridor and the 1858 shoreline right as the Toronto Peninsula became the Toronto Islands.",
        "source_ids": ["tpl-digital-archive-maps", "cot-open-shoreline-evolution", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1886-don-river-straightening-plan",
        "year": 1886,
        "title": "Don River Straightening / Don Improvement Plan (1886)",
        "cartographer": "City of Toronto Engineer's Department",
        "archive_source": "City of Toronto Archives",
        "call_number": "City of Toronto Archives 1886",
        "commons_file": "File:Don River Straightening Plan, 1886.jpg",
        "approx_bbox_wgs84": [-79.37, 43.64, -79.33, 43.67],
        "georeferenced_tile_url": None,
        "notes": "Engineering plan for channelizing the meandering Lower Don River—a decision being reversed over 130 years later by the 2017–2025 Port Lands Flood Protection naturalization.",
        "source_ids": ["cot-archives-history", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1894-toronto-railways-and-harbour",
        "year": 1894,
        "title": "Map of Toronto Railways and Harbourfront (1894)",
        "cartographer": "Historical Municipal / Railway Survey",
        "archive_source": "Toronto Public Library / Wikimedia Commons",
        "call_number": None,
        "commons_file": "File:Map of toronto railways, 1894.jpg",
        "approx_bbox_wgs84": [-79.48, 43.61, -79.30, 43.70],
        "georeferenced_tile_url": None,
        "notes": "Captures late-19th-century industrial rail corridors, Belt Line Railway, and post-1883–1889 annexed city borders.",
        "source_ids": ["tpl-digital-archive-maps", "wikimedia-commons-toronto-maps"],
    },
    {
        "id": "1912-toronto-streetcar-map",
        "year": 1912,
        "title": "Toronto Streetcar & Municipal Network Map (1912)",
        "cartographer": "Toronto Railway Company / Municipal Publication",
        "archive_source": "City of Toronto Archives / Wikimedia Commons",
        "call_number": None,
        "commons_file": "File:Toronto streetcar map -1912.jpg",
        "approx_bbox_wgs84": [-79.50, 43.61, -79.28, 43.73],
        "georeferenced_tile_url": None,
        "notes": "Snapshot of Toronto at the culmination of its Great Annexation wave (North Toronto, West Toronto, East Toronto) connected by electric streetcar lines.",
        "source_ids": ["cot-archives-history", "borealis-fortin-2022-streetcars", "wikimedia-commons-toronto-maps"],
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def resolve_commons_url(client: httpx.Client, file_title: str) -> tuple[str, str]:
    """Return (direct_image_url, description_page_url) via Wikimedia Commons API."""
    resp = client.get(
        "https://commons.wikimedia.org/w/api.php",
        params={
            "action": "query",
            "titles": file_title,
            "prop": "imageinfo",
            "iiprop": "url|size|mime",
            "iiurlwidth": 2000,
            "format": "json",
        },
        timeout=30.0,
    )
    resp.raise_for_status()
    pages = resp.json()["query"]["pages"]
    page = next(iter(pages.values()))
    ii = page["imageinfo"][0]
    # Prefer thumburl at 2000px if original is massive, else full url
    dl_url = ii.get("thumburl") or ii["url"]
    return dl_url, ii["descriptionurl"]


def main() -> None:
    RAW_MAPS_DIR.mkdir(parents=True, exist_ok=True)
    KEYFRAMES_DIR.mkdir(parents=True, exist_ok=True)

    catalog_entries: list[dict[str, Any]] = []
    print("=== Fetching Public-Domain Keyframe Maps of Toronto ===")
    with httpx.Client(headers=HEADERS, follow_redirects=True) as client:
        for spec in MAP_SPECS:
            mid = spec["id"]
            dl_url, desc_url = resolve_commons_url(client, spec["commons_file"])
            raw_path = RAW_MAPS_DIR / f"{mid}.jpg"
            webp_path = KEYFRAMES_DIR / f"{mid}.webp"

            if not raw_path.exists() or raw_path.stat().st_size == 0:
                print(f"  [fetch] {mid} <- {dl_url}")
                with client.stream("GET", dl_url, timeout=60.0) as r:
                    r.raise_for_status()
                    with raw_path.open("wb") as f:
                        for chunk in r.iter_bytes(65536):
                            f.write(chunk)
            else:
                print(f"  [cache] {mid}")

            with Image.open(raw_path) as im:
                im = im.convert("RGB")
                im.thumbnail((2000, 2000), Image.Resampling.LANCZOS)
                im.save(webp_path, format="WEBP", quality=82, method=4)
                dims = [im.width, im.height]

            size_bytes = webp_path.stat().st_size
            print(f"    -> {webp_path.relative_to(ROOT)} ({dims[0]}x{dims[1]}, {size_bytes/1024:.1f} KB)")

            catalog_entries.append(
                {
                    "id": mid,
                    "year": spec["year"],
                    "title": spec["title"],
                    "cartographer": spec["cartographer"],
                    "archive_source": spec["archive_source"],
                    "call_number": spec["call_number"],
                    "license": "Public Domain",
                    "commercial_use_allowed": True,
                    "approx_bbox_wgs84": spec["approx_bbox_wgs84"],
                    "high_res_source_url": desc_url,
                    "georeferenced_tile_url": spec["georeferenced_tile_url"],
                    "local_preview_path": str(webp_path.relative_to(ROOT)),
                    "local_preview_sha256": sha256_file(webp_path),
                    "local_preview_bytes": size_bytes,
                    "image_dimensions": dims,
                    "notes": spec["notes"],
                    "source_ids": spec["source_ids"],
                }
            )

    catalog = {"schema_version": "1.0", "maps": catalog_entries}
    CATALOG_PATH.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Catalog written to {CATALOG_PATH.relative_to(ROOT)} ({len(catalog_entries)} maps).")


if __name__ == "__main__":
    main()
