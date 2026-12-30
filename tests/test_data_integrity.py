"""Automated data-integrity test suite for the TorontoHistory archive."""

from __future__ import annotations

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import validate_repo


def test_full_repository_validation_passes() -> None:
    errors = validate_repo.validate_all()
    assert errors == [], f"Repository validation failed:\n" + "\n".join(errors)


def test_annexation_count_and_temporal_span() -> None:
    fc = json.loads((ROOT / "data/boundaries/annexations_1834_1967.geojson").read_text(encoding="utf-8"))
    assert len(fc["features"]) == 51
    years = [f["properties"]["start_year"] for f in fc["features"] if f["properties"]["start_year"]]
    assert min(years) == 1834
    assert max(years) == 1967


def test_non_commercial_datasets_explicitly_flagged() -> None:
    import re

    reg = json.loads((ROOT / "sources/registry.json").read_text(encoding="utf-8"))
    for src in reg["sources"]:
        if re.search(r"(?:^|[-_\s])NC(?:$|[-_\s])", src["license"].upper()):
            assert src["commercial_use_allowed"] is False, f"{src['id']} has NC license but commercial_use_allowed=True"

    lost_rivers = json.loads((ROOT / "data/physical/lost_rivers.geojson").read_text(encoding="utf-8"))
    assert lost_rivers["metadata"]["commercial_use_allowed"] is False


def test_boundary_eras_index_links_existing_files() -> None:
    idx = json.loads((ROOT / "data/boundaries/boundary_eras_index.json").read_text(encoding="utf-8"))
    assert len(idx["eras"]) >= 7
    for era in idx["eras"]:
        for layer_rel in era["layers"]:
            assert (ROOT / layer_rel).exists(), f"Missing layer referenced in boundary_eras_index: {layer_rel}"
