"""Configurable data-quality gate with quarantine, pass/fail report and publish block (F-08)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from src.common.config import (
    BRONZE_DIR, CONFIG_DIR, EVIDENCE_DIR, QUALITY_THRESHOLD, SILVER_DIR,
    in_indonesia, utcnow_iso,
)

RULES_FILE = CONFIG_DIR / "quality_rules.json"
REPORT_DIR = EVIDENCE_DIR / "quality"
_RULES_CACHE: dict[str, Any] | None = None


def load_rules(refresh: bool = False) -> dict[str, Any]:
    """Cache the small rules file; the stream gate validates thousands of events."""
    global _RULES_CACHE
    if _RULES_CACHE is None or refresh:
        if RULES_FILE.exists():
            _RULES_CACHE = json.loads(RULES_FILE.read_text(encoding="utf-8"))
        else:
            _RULES_CACHE = {"threshold_pass_ratio": QUALITY_THRESHOLD, "datasets": {}}
    return _RULES_CACHE


def validate_quality_gate(event: dict[str, Any]) -> tuple[bool, list[str]]:
    """Backward-compatible single-event gate used by the stream consumer and unit tests."""
    rules = load_rules().get("datasets", {}).get("flight_event", {})
    reasons: list[str] = []
    for column in rules.get("not_null", []):
        if event.get(column) is None:
            reasons.append(f"Missing {column}")
    for column, (low, high) in rules.get("range", {}).items():
        value = event.get(column)
        if value is not None and not (low <= float(value) <= high):
            reasons.append(f"Out of range {column}={value} expected [{low},{high}]")
    if {"latitude", "longitude"}.issubset(event):
        if not in_indonesia(event.get("latitude"), event.get("longitude")):
            reasons.append("Outside Indonesia geofence")
    return len(reasons) == 0, reasons


def record_stream_quality(accepted: int, rejected: int,
                         failed_examples: list[dict[str, Any]] | None = None) -> dict[str, Any] | None:
    """Maintain one cumulative pass-ratio report per UTC day for the Indonesia stream."""
    added = max(0, int(accepted)) + max(0, int(rejected))
    if not added:
        return None
    now = datetime.now(timezone.utc)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    path = REPORT_DIR / f"quality_report_opensky_live_indonesia_{now:%Y%m%d}.json"
    existing = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {
        "dataset": "Stream live Indonesia", "dataset_key": "opensky_live_indonesia",
        "scope": "Indonesia", "observed_at": now.date().isoformat(),
        "total_records": 0, "passed_records": 0, "failed_records": 0,
        "failed_examples": [],
    }
    existing["total_records"] += added
    existing["passed_records"] += max(0, int(accepted))
    existing["failed_records"] += max(0, int(rejected))
    existing["pass_ratio"] = round(existing["passed_records"] / existing["total_records"], 4)
    existing["threshold"] = load_rules().get("threshold_pass_ratio", QUALITY_THRESHOLD)
    existing["status"] = "PASS" if existing["pass_ratio"] >= existing["threshold"] else "DEGRADED"
    existing["checked_at"] = utcnow_iso()
    if failed_examples:
        existing["failed_examples"] = (existing.get("failed_examples", []) + failed_examples)[-20:]
    existing["warnings"] = []
    existing["cross_dataset_findings"] = []
    path.write_text(json.dumps(existing, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    return existing


def _cross_dataset_check(df: pd.DataFrame, name: str, known_airports: set[str] | None) -> list[str]:
    if name == "bts_ontime" and known_airports:
        bad = df[~df["origin"].isin(known_airports) | ~df["dest"].isin(known_airports)]
        return [f"cross_dataset_unknown_airport rows={len(bad)}"] if not bad.empty else []
    return []


def validate_dataframe(df: pd.DataFrame, dataset: str,
                       known_airports: set[str] | None = None,
                       persist: bool = True, quarantine: bool = True) -> dict[str, Any]:
    """Run not-null, range, uniqueness and cross-dataset rules over a DataFrame."""
    rules = load_rules().get("datasets", {}).get(dataset, {})
    total = len(df)
    failed: dict[int, list[str]] = {}

    def mark(mask: pd.Series, reason: str) -> None:
        for idx in df.index[mask.fillna(False)]:
            failed.setdefault(int(idx), []).append(reason)

    for column in rules.get("not_null", []):
        if column in df.columns:
            mark(df[column].isna(), f"not_null:{column}")
    for column, (low, high) in rules.get("range", {}).items():
        if column in df.columns:
            numeric = pd.to_numeric(df[column], errors="coerce")
            mark((numeric < low) | (numeric > high), f"range:{column}")
    for column in rules.get("unique", []):
        if column in df.columns:
            mark(df.duplicated(subset=[column], keep="first"), f"unique:{column}")

    if dataset in {"opensky_live_indonesia", "opensky_snapshot_indonesia"} and {"latitude", "longitude"}.issubset(df.columns):
        outside = ~df.apply(lambda row: in_indonesia(row["latitude"], row["longitude"]), axis=1)
        mark(outside, "outside_indonesia_geofence")
    if dataset == "opensky_history_indonesia":
        if known_airports is not None and "airport_icao" in df.columns:
            mark(~df["airport_icao"].astype(str).isin(known_airports), "airport_not_in_indonesia_reference")
        if "movement" in df.columns:
            mark(~df["movement"].isin(["arrival", "departure"]), "invalid_movement")

    global_reasons = _cross_dataset_check(df, dataset, known_airports)
    passed = total - len(failed)

    report = {
        "dataset": dataset,
        "checked_at": utcnow_iso(),
        "total_records": total,
        "passed_records": passed,
        "failed_records": len(failed),
        "pass_ratio": round(passed / total, 4) if total else 1.0,
        "threshold": load_rules().get("threshold_pass_ratio", QUALITY_THRESHOLD),
        "failed_examples": [
            {"row_index": idx, "reasons": reasons,
             "record": df.loc[idx].to_dict()} for idx, reasons in list(failed.items())[:20]
        ],
        "cross_dataset_findings": global_reasons,
        "warnings": global_reasons,
        "status": "PASS",
    }
    # Cross-dataset findings are reported as warnings, not hard failures: reference
    # masters drift over time (e.g. airport IATA code renames), so they must be
    # visible in the quality report without blocking otherwise valid rows (F-08).
    report["status"] = "PASS" if report["pass_ratio"] >= report["threshold"] else "DEGRADED"

    if persist:
        REPORT_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        (REPORT_DIR / f"quality_report_{dataset}_{stamp}.json").write_text(
            json.dumps(report, indent=2, ensure_ascii=False, default=str), encoding="utf-8"
        )
        pd.DataFrame([
            {"dataset": dataset, "metric": k, "value": v}
            for k, v in report.items()
            if isinstance(v, (int, float, str))
        ]).to_csv(REPORT_DIR / f"quality_report_{dataset}_{stamp}.csv", index=False)

    if failed and quarantine:
        quarantine = SILVER_DIR / "dlq_events"
        bad_df = df.loc[list(failed.keys())].copy()
        bad_df["dq_reasons"] = [";".join(r) for r in failed.values()]
        bad_df["quarantined_at"] = utcnow_iso()
        bad_df["dataset"] = dataset
        from src.common.storage import write_snapshot
        write_snapshot(bad_df, quarantine, description="Quarantined records from quality gate")
    return report


def enforce(report: dict[str, Any]) -> bool:
    """Return True when the dataset may be published to Gold; otherwise block/degrade."""
    return report["status"] == "PASS"
