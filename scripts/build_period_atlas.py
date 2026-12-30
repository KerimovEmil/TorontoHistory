#!/usr/bin/env python3
"""Build data/physical/period_atlas_context.json for the reusable Period Atlas cartography.

Generates:
  1. Regional Lake Ontario water polygon hugging Toronto's actual southern shoreline
     (derived from City of Toronto Open Data regional boundary, simplified cleanly for 60fps canvas rendering).
  2. Historically dated arterial trails, roads, railways, highways, and TTC subway corridors
     so infrastructure emerges in its authentic historical era.
  3. Dynamic period cartographic labels that appear and rename across centuries
     (e.g., Teiaiagon -> Town of York -> City of Toronto; Toronto Peninsula -> Toronto Islands).
"""

from __future__ import annotations

import json
from pathlib import Path
from shapely.geometry import Polygon, mapping, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
CITY_PATH = ROOT / "data" / "boundaries" / "city_boundary_1998_present.geojson"
OUT_PATH = ROOT / "data" / "physical" / "period_atlas_context.json"


def round_coords(obj, precision=5):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(x), precision) for x in obj]
        return [round_coords(x, precision) for x in obj]
    return obj


def build_lake_ontario_polygon() -> dict:
    """Create a smooth Lake Ontario water polygon hugging Toronto's real coastline."""
    city_fc = json.loads(CITY_PATH.read_text(encoding="utf-8"))
    toronto_land = unary_union([shape(f["geometry"]) for f in city_fc["features"]]).simplify(0.00045, preserve_topology=True)

    # Regional landmass north of Lake Ontario (Oakville/Mississauga to west, Pickering/Ajax/Oshawa to east)
    # Approximate regional shoreline outside Toronto proper so water extends smoothly across the entire viewport
    west_land = Polygon([
        (-80.60, 43.10),
        (-79.82, 43.28),
        (-79.72, 43.39),
        (-79.66, 43.45),
        (-79.61, 43.51),
        (-79.58, 43.55),
        (-79.545, 43.583),  # Etobicoke Creek mouth
        (-79.545, 44.40),
        (-80.60, 44.40),
    ])

    north_land = Polygon([
        (-79.65, 43.76),
        (-79.11, 43.82),
        (-79.11, 44.40),
        (-79.65, 44.40),
    ])

    east_land = Polygon([
        (-79.118, 43.794),  # Rouge River mouth
        (-79.08, 43.810),
        (-79.03, 43.818),
        (-78.95, 43.835),
        (-78.85, 43.860),
        (-78.00, 43.950),
        (-78.00, 44.40),
        (-79.118, 44.40),
    ])

    regional_land = unary_union([toronto_land, west_land, north_land, east_land]).buffer(0)
    water_envelope = Polygon([
        (-80.60, 42.80),
        (-78.00, 42.80),
        (-78.00, 44.00),
        (-80.60, 44.00),
    ])

    lake_geom = water_envelope.difference(regional_land).simplify(0.00045, preserve_topology=True)
    # Keep only the main Lake Ontario polygon(s) with meaningful area
    if lake_geom.geom_type == "MultiPolygon":
        geoms = [p for p in lake_geom.geoms if p.area > 0.0002]
        lake_geom = max(geoms, key=lambda p: p.area) if len(geoms) == 1 else unary_union(geoms)

    geom_dict = mapping(lake_geom)
    geom_dict["coordinates"] = round_coords(geom_dict["coordinates"], 5)
    return {
        "type": "Feature",
        "properties": {
            "name": "Lake Ontario",
            "source_ids": ["cot-open-regional-boundary", "cot-open-shoreline-evolution"],
        },
        "geometry": geom_dict,
    }


def build_historic_corridors() -> list[dict]:
    """Historically dated trails, roads, highways, and TTC subway corridors."""
    return [
        {
            "id": "carrying-place-trail",
            "name": "Toronto Carrying Place Trail",
            "kind": "trail",
            "start_year": -1000,
            "end_year": 1840,
            "coords": [
                [43.6318, -79.4715],
                [43.6485, -79.4885],
                [43.6612, -79.4955],
                [43.6810, -79.5050],
                [43.7025, -79.5190],
                [43.7320, -79.5410],
                [43.7650, -79.5610],
            ],
            "source_ids": ["cirnac-treaty-13-toronto-purchase", "the-canadian-encyclopedia-toronto"],
        },
        {
            "id": "davenport-trail",
            "name": "Davenport Trail / Glacial Shoreline Path",
            "kind": "trail",
            "start_year": -1000,
            "end_year": 2025,
            "coords": [
                [43.6710, -79.4680],
                [43.6745, -79.4390],
                [43.6752, -79.4130],
                [43.6748, -79.3940],
                [43.6728, -79.3870],
            ],
            "source_ids": ["firth-town-of-york-champlain-society", "toronto-street-names-wise-gould"],
        },
        {
            "id": "lot-queen-street",
            "name": "Lot Street (Queen Street)",
            "kind": "road",
            "start_year": 1793,
            "end_year": 2025,
            "coords": [
                [43.6395, -79.4710],
                [43.6435, -79.4310],
                [43.6478, -79.4035],
                [43.6524, -79.3792],
                [43.6580, -79.3540],
                [43.6655, -79.3220],
                [43.6718, -79.2910],
            ],
            "source_ids": ["firth-town-of-york-champlain-society", "toronto-street-names-wise-gould"],
        },
        {
            "id": "dundas-street",
            "name": "Dundas Street (Governor's Road)",
            "kind": "road",
            "start_year": 1793,
            "end_year": 2025,
            "coords": [
                [43.6190, -79.5550],
                [43.6410, -79.5200],
                [43.6575, -79.4900],
                [43.6655, -79.4650],
                [43.6522, -79.4420],
                [43.6530, -79.4050],
                [43.6562, -79.3805],
                [43.6615, -79.3550],
                [43.6690, -79.3240],
            ],
            "source_ids": ["firth-town-of-york-champlain-society", "toronto-street-names-wise-gould"],
        },
        {
            "id": "yonge-street",
            "name": "Yonge Street (Military Spine to Lake Simcoe)",
            "kind": "road",
            "start_year": 1796,
            "end_year": 2025,
            "coords": [
                [43.6410, -79.3745],
                [43.6525, -79.3792],
                [43.6708, -79.3867],
                [43.6880, -79.3935],
                [43.7068, -79.3983],
                [43.7440, -79.4068],
                [43.7615, -79.4111],
                [43.7980, -79.4200],
            ],
            "source_ids": ["firth-town-of-york-champlain-society", "toronto-street-names-wise-gould"],
        },
        {
            "id": "kingston-road",
            "name": "Kingston Road (Danforth / Eastern Post Road)",
            "kind": "road",
            "start_year": 1799,
            "end_year": 2025,
            "coords": [
                [43.6678, -79.3160],
                [43.6835, -79.2800],
                [43.7060, -79.2470],
                [43.7330, -79.2160],
                [43.7680, -79.1720],
                [43.7950, -79.1320],
            ],
            "source_ids": ["dcb-dictionary-canadian-biography", "toronto-street-names-wise-gould"],
        },
        {
            "id": "bloor-danforth",
            "name": "Bloor Street & Danforth Avenue",
            "kind": "road",
            "start_year": 1830,
            "end_year": 2025,
            "coords": [
                [43.6410, -79.5400],
                [43.6495, -79.4950],
                [43.6560, -79.4620],
                [43.6632, -79.4280],
                [43.6708, -79.3867],
                [43.6762, -79.3585],
                [43.6820, -79.3280],
                [43.6905, -79.2870],
                [43.7060, -79.2470],
            ],
            "source_ids": ["dcb-dictionary-canadian-biography", "toronto-street-names-wise-gould"],
        },
        {
            "id": "spadina-avenue",
            "name": "Spadina Avenue (Baldwin 160-ft Grand Boulevard)",
            "kind": "road",
            "start_year": 1820,
            "end_year": 2025,
            "coords": [
                [43.6380, -79.3920],
                [43.6530, -79.3982],
                [43.6672, -79.4038],
                [43.6790, -79.4085],
            ],
            "source_ids": ["dcb-dictionary-canadian-biography", "toronto-street-names-wise-gould"],
        },
        {
            "id": "highway-401",
            "name": "Highway 401 (Toronto Bypass)",
            "kind": "highway",
            "start_year": 1952,
            "end_year": 2025,
            "coords": [
                [43.6620, -79.5900],
                [43.7010, -79.5550],
                [43.7190, -79.5050],
                [43.7380, -79.4400],
                [43.7570, -79.3850],
                [43.7680, -79.3200],
                [43.7790, -79.2550],
                [43.7960, -79.1700],
                [43.8120, -79.1200],
            ],
            "source_ids": ["cot-archives-history", "the-canadian-encyclopedia-toronto"],
        },
        {
            "id": "gardiner-dvp",
            "name": "Gardiner Expressway & Don Valley Parkway",
            "kind": "highway",
            "start_year": 1958,
            "end_year": 2025,
            "coords": [
                [43.6190, -79.5400],
                [43.6345, -79.4550],
                [43.6395, -79.3920],
                [43.6495, -79.3540],
                [43.6880, -79.3560],
                [43.7240, -79.3360],
                [43.7680, -79.3330],
            ],
            "source_ids": ["cot-archives-history", "the-canadian-encyclopedia-toronto"],
        },
        {
            "id": "ttc-yonge-subway",
            "name": "TTC Yonge Subway (Canada's First Subway)",
            "kind": "subway",
            "start_year": 1954,
            "end_year": 2025,
            "coords": [
                [43.6453, -79.3806],
                [43.6525, -79.3792],
                [43.6708, -79.3867],
                [43.7068, -79.3983],
                [43.7440, -79.4068],
                [43.7615, -79.4111],
                [43.7805, -79.4150],
            ],
            "source_ids": ["cot-archives-history", "the-canadian-encyclopedia-toronto"],
        },
        {
            "id": "ttc-bloor-danforth-subway",
            "name": "TTC Bloor-Danforth Subway (Line 2)",
            "kind": "subway",
            "start_year": 1966,
            "end_year": 2025,
            "coords": [
                [43.6375, -79.5360],
                [43.6495, -79.4950],
                [43.6572, -79.4565],
                [43.6662, -79.4110],
                [43.6708, -79.3867],
                [43.6762, -79.3585],
                [43.6880, -79.3005],
                [43.7325, -79.2635],
            ],
            "source_ids": ["cot-archives-history", "the-canadian-encyclopedia-toronto"],
        },
    ]


def build_period_labels() -> list[dict]:
    """Dynamic period cartographic labels that appear and rename across centuries."""
    return [
        # Water & natural features
        {"text": "LAKE ONTARIO", "lat": 43.588, "lon": -79.365, "min_year": -1000, "max_year": 2025, "style": "water", "source_ids": ["cot-open-shoreline-evolution"]},
        {"text": "Toronto Bay", "lat": 43.631, "lon": -79.376, "min_year": 1750, "max_year": 2025, "style": "water_sm", "source_ids": ["tpl-digital-archive-maps"]},
        {"text": "Humber Bay", "lat": 43.618, "lon": -79.465, "min_year": -1000, "max_year": 2025, "style": "water_sm", "source_ids": ["cot-open-shoreline-evolution"]},
        {"text": "Ashbridges Bay Marsh", "lat": 43.652, "lon": -79.322, "min_year": -1000, "max_year": 1915, "style": "water_sm", "source_ids": ["borealis-fortin-2020-hydrography"]},
        {"text": "Toronto Peninsula", "lat": 43.616, "lon": -79.375, "min_year": -1000, "max_year": 1857, "style": "landmark", "source_ids": ["cot-open-shoreline-evolution"]},
        {"text": "Toronto Islands", "lat": 43.618, "lon": -79.375, "min_year": 1858, "max_year": 2025, "style": "landmark", "source_ids": ["cot-open-shoreline-evolution"]},
        {"text": "Humber River", "lat": 43.675, "lon": -79.512, "min_year": -1000, "max_year": 2025, "style": "river", "source_ids": ["borealis-fortin-2020-hydrography"]},
        {"text": "Don River", "lat": 43.688, "lon": -79.360, "min_year": -1000, "max_year": 2025, "style": "river", "source_ids": ["borealis-fortin-2020-hydrography"]},
        {"text": "Rouge River", "lat": 43.805, "lon": -79.138, "min_year": -1000, "max_year": 2025, "style": "river", "source_ids": ["borealis-fortin-2020-hydrography"]},
        {"text": "Garrison Creek", "lat": 43.651, "lon": -79.418, "min_year": -1000, "max_year": 1890, "style": "river", "source_ids": ["borealis-fortin-2022-lost-rivers"]},

        # Pre-1793 Indigenous & French settlements
        {"text": "Teiaiagon (Seneca)", "lat": 43.654, "lon": -79.494, "min_year": -1000, "max_year": 1792, "style": "city", "source_ids": ["the-canadian-encyclopedia-toronto"]},
        {"text": "Ganatsekwyagon", "lat": 43.798, "lon": -79.126, "min_year": -1000, "max_year": 1792, "style": "village", "source_ids": ["the-canadian-encyclopedia-toronto"]},
        {"text": "Fort Rouillé", "lat": 43.633, "lon": -79.423, "min_year": 1750, "max_year": 1792, "style": "landmark", "source_ids": ["the-canadian-encyclopedia-toronto"]},

        # Evolving core city name
        {"text": "TOWN OF YORK", "lat": 43.651, "lon": -79.368, "min_year": 1793, "max_year": 1833, "style": "city", "source_ids": ["firth-town-of-york-champlain-society"]},
        {"text": "Fort York", "lat": 43.639, "lon": -79.403, "min_year": 1793, "max_year": 1900, "style": "landmark", "source_ids": ["firth-town-of-york-champlain-society"]},
        {"text": "CITY OF TORONTO", "lat": 43.656, "lon": -79.383, "min_year": 1834, "max_year": 2025, "style": "city", "source_ids": ["ontario-statutes-city-of-toronto-acts"]},

        # Villages, suburbs & Metro municipalities
        {"text": "Village of Yorkville", "lat": 43.672, "lon": -79.392, "min_year": 1830, "max_year": 1882, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "Yorkville", "lat": 43.672, "lon": -79.392, "min_year": 1883, "max_year": 2025, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "Rosedale", "lat": 43.681, "lon": -79.376, "min_year": 1850, "max_year": 2025, "style": "village", "source_ids": ["dcb-dictionary-canadian-biography"]},
        {"text": "Parkdale", "lat": 43.640, "lon": -79.439, "min_year": 1875, "max_year": 2025, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "High Park", "lat": 43.647, "lon": -79.464, "min_year": 1873, "max_year": 2025, "style": "landmark", "source_ids": ["dcb-dictionary-canadian-biography"]},
        {"text": "West Toronto Junction", "lat": 43.666, "lon": -79.466, "min_year": 1884, "max_year": 1953, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "North Toronto", "lat": 43.708, "lon": -79.399, "min_year": 1890, "max_year": 1953, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "East Toronto", "lat": 43.688, "lon": -79.299, "min_year": 1888, "max_year": 1953, "style": "village", "source_ids": ["borealis-fortin-2023-annexations"]},
        {"text": "ETOBICOKE", "lat": 43.660, "lon": -79.545, "min_year": 1850, "max_year": 2025, "style": "muni", "source_ids": ["cot-open-former-municipalities"]},
        {"text": "SCARBOROUGH", "lat": 43.755, "lon": -79.235, "min_year": 1850, "max_year": 2025, "style": "muni", "source_ids": ["cot-open-former-municipalities"]},
        {"text": "NORTH YORK", "lat": 43.755, "lon": -79.420, "min_year": 1922, "max_year": 2025, "style": "muni", "source_ids": ["cot-open-former-municipalities"]},
        {"text": "YORK", "lat": 43.692, "lon": -79.475, "min_year": 1954, "max_year": 2025, "style": "muni", "source_ids": ["cot-open-former-municipalities"]},
        {"text": "EAST YORK", "lat": 43.698, "lon": -79.335, "min_year": 1924, "max_year": 2025, "style": "muni", "source_ids": ["cot-open-former-municipalities"]},
    ]


def main() -> None:
    payload = {
        "schema_version": "1.0",
        "description": "Cartographic context (Lake Ontario water polygon, historically dated roads/trails/subways, and dynamic period typography) for the TorontoHistory Period Atlas.",
        "lake_ontario": build_lake_ontario_polygon(),
        "corridors": build_historic_corridors(),
        "labels": build_period_labels(),
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} ({OUT_PATH.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
