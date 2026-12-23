"""
Raw -> Silver -> Gold transformation with configurable merge policy, retry and backfill (F-03, F-06, F-07).
All rows originate from real OurAirports / OpenSky sources; no synthetic records are generated.
"""
from __future__ import annotations

import argparse
import json

import numpy as np
import pandas as pd

from src.common.config import (
    BRONZE_DIR, GOLD_DIR, RUN_ID, SILVER_DIR, in_indonesia, utcnow_iso,
)
from src.common.lineage import record_lineage
from src.common.logging_utils import get_logger
from src.common.metrics import count_event, measure_job, set_quality
from src.common.quality import enforce, validate_dataframe, validate_quality_gate
from src.common.storage import read_latest, snapshot_info, write_snapshot

log = get_logger("batch.transform")

AIRPORTS_RAW = BRONZE_DIR / "airports_raw"
BRONZE_FLIGHTS_JSONL = BRONZE_DIR / "flight_events_raw.jsonl"

SILVER_AIRPORTS = SILVER_DIR / "airports_clean"
SILVER_FLIGHTS = SILVER_DIR / "flight_states_clean"

GOLD_AIRPORTS = GOLD_DIR / "airport_dimension"
GOLD_ACTIVE = GOLD_DIR / "active_flights_mart"
GOLD_DENSITY = GOLD_DIR / "airspace_density_mart"


def _airports_silver(policy: str = "merge") -> tuple[pd.DataFrame, dict]:
    raw = read_latest(AIRPORTS_RAW)
    if raw.empty:
        raise FileNotFoundError("Run src.batch.ingest_airports first")
    df = raw.rename(columns={
        "ident": "icao_code", "iso_country": "country", "latitude_deg": "latitude",
        "longitude_deg": "longitude", "elevation_ft": "elevation_ft",
    }).copy()
    for column in ["icao_code", "iata_code", "name", "latitude", "longitude"]:
        if column in df.columns:
            df = df[df[column].notna()]
    df = df[~df["iata_code"].astype(str).str.strip().eq("")]
    df = df.drop_duplicates(subset=["icao_code"], keep="last")
    numeric = ["latitude", "longitude", "elevation_ft"]
    for column in numeric:
        if column in df.columns:
            df[column] = pd.to_numeric(df[column], errors="coerce")
    df["updated_at"] = df.get("ingest_time", utcnow_iso())
    report = validate_dataframe(df, "airports")
    set_quality("airports", report["pass_ratio"])
    write_snapshot(df, SILVER_AIRPORTS, keys=["icao_code"], description="Normalised airport master",
                   policy=policy)
    return df, report


def _in_window(frame: pd.DataFrame, start: str | None, end: str | None) -> pd.DataFrame:
    """Restrict rows to a [start, end] event_time window (backfill range, inclusive)."""
    if frame.empty or "event_time" not in frame.columns or not (start or end):
        return frame
    times = pd.to_datetime(frame["event_time"], utc=True, errors="coerce")
    mask = pd.Series(True, index=frame.index)
    if start:
        mask &= times >= pd.Timestamp(start, tz="UTC")
    if end:
        end_ts = (pd.Timestamp(end, tz="UTC") + pd.Timedelta(days=1) - pd.Timedelta(microseconds=1)
                  if len(end) <= 10 else pd.Timestamp(end, tz="UTC"))
        mask &= times <= end_ts
    return frame[mask]


def _load_flights_window(backfill_start: str | None, backfill_end: str | None) -> pd.DataFrame:
    """Load validated flight events; when a backfill range is requested, include matching Bronze archive rows."""
    silver_df = read_latest(SILVER_FLIGHTS)
    if not (backfill_start or backfill_end) or not BRONZE_FLIGHTS_JSONL.exists():
        return _in_window(silver_df, backfill_start, backfill_end)

    start_ts = pd.Timestamp(backfill_start, tz="UTC") if backfill_start else None
    end_ts = None
    if backfill_end:
        end_ts = (pd.Timestamp(backfill_end, tz="UTC") + pd.Timedelta(days=1) - pd.Timedelta(microseconds=1)
                  if len(backfill_end) <= 10 else pd.Timestamp(backfill_end, tz="UTC"))

    bronze_rows: list[dict] = []
    with BRONZE_FLIGHTS_JSONL.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            raw_time = event.get("event_time")
            if not raw_time:
                continue
            ev_ts = pd.to_datetime(raw_time, utc=True, errors="coerce")
            if pd.isna(ev_ts):
                continue
            if start_ts is not None and ev_ts < start_ts:
                continue
            if end_ts is not None and ev_ts > end_ts:
                continue
            ok, _ = validate_quality_gate(event)
            if not ok or not in_indonesia(event.get("latitude"), event.get("longitude")):
                continue
            bronze_rows.append(event)

    frames = [f for f in (silver_df, pd.DataFrame(bronze_rows)) if not f.empty]
    if not frames:
        return pd.DataFrame()
    combined = pd.concat(frames, ignore_index=True)
    if "event_id" in combined.columns:
        combined = combined.drop_duplicates(subset=["event_id"], keep="last")
    return _in_window(combined, backfill_start, backfill_end).reset_index(drop=True)


def _gold(airports: pd.DataFrame, policy: str = "merge", backfill_start: str | None = None,
          backfill_end: str | None = None) -> dict[str, int]:
    airport_cols = ["icao_code", "iata_code", "name", "country", "latitude", "longitude", "elevation_ft"]
    if "updated_at" in airports.columns:
        airport_dim = airports[airport_cols + ["updated_at"]].copy().drop_duplicates(subset=["icao_code"])
    else:
        airport_dim = airports[airport_cols].copy().drop_duplicates(subset=["icao_code"])
        airport_dim["updated_at"] = utcnow_iso()
    write_snapshot(airport_dim, GOLD_AIRPORTS, keys=["icao_code"], description="Airport dimension mart",
                   policy=policy)

    flights = _load_flights_window(backfill_start, backfill_end)
    if not flights.empty:
        latest = flights.sort_values("event_time").drop_duplicates("icao24", keep="last")
        event_updated = latest["event_time"].where(latest["event_time"].notna(), latest.get("ingest_time"))
        active = pd.DataFrame({
            "icao24": latest["icao24"],
            "callsign": latest.get("callsign", "UNKNOWN"),
            "origin_country": latest.get("origin_country", "UNKNOWN"),
            "latitude": latest.get("latitude"),
            "longitude": latest.get("longitude"),
            "altitude_m": latest.get("baro_altitude"),
            "velocity_kmh": pd.to_numeric(latest.get("velocity"), errors="coerce") * 3.6,
            "vertical_rate_ms": latest.get("vertical_rate"),
            "flight_phase": "tracked",
            "predicted_delay_min": np.nan,
            "last_updated": latest.get("ingest_time", event_updated),
            "updated_at": event_updated,
        })
        agg_ts = str(active["updated_at"].dropna().max()) if not active["updated_at"].dropna().empty else utcnow_iso()
        density = active.groupby("origin_country").agg(
            total_active_flights=("icao24", "count"),
            avg_altitude_m=("altitude_m", "mean"),
            avg_velocity_kmh=("velocity_kmh", "mean"),
        ).reset_index()
    else:
        agg_ts = (str(airport_dim["updated_at"].dropna().max())
                  if not airport_dim.empty and "updated_at" in airport_dim.columns
                  else utcnow_iso())
        active = pd.DataFrame(columns=[
            "icao24", "callsign", "origin_country", "latitude", "longitude", "altitude_m",
            "velocity_kmh", "vertical_rate_ms", "flight_phase", "predicted_delay_min",
            "last_updated", "updated_at",
        ])
        density = pd.DataFrame(columns=[
            "origin_country", "total_active_flights", "avg_altitude_m", "avg_velocity_kmh",
        ])

    density["last_aggregated_at"] = agg_ts
    density["updated_at"] = agg_ts
    write_snapshot(active, GOLD_ACTIVE, keys=["icao24"], description="Current active flights mart",
                   policy=policy)
    write_snapshot(density, GOLD_DENSITY, keys=["origin_country"], description="Airspace density mart",
                   policy=policy)
    return {
        "gold.airport_dimension": len(airport_dim),
        "gold.active_flights_mart": len(active),
        "gold.airspace_density_mart": len(density),
    }


def run_transform(policy: str = "merge", backfill_start: str | None = None,
                  backfill_end: str | None = None, retry: int = 0) -> dict:
    """Run the full transformation. Re-running the same backfill range is idempotent."""
    last_error: Exception | None = None
    for attempt in range(retry + 1):
        try:
            with measure_job("transform_batch") as meta:
                airports, airport_report = _airports_silver(policy)
                counts = _gold(airports, policy, backfill_start, backfill_end)
                meta["rows"] = len(airports) + sum(counts.values())
            if not enforce(airport_report):
                log.warning("quality threshold not met - gold publication marked DEGRADED",
                            extra={"status": "DEGRADED", "job": "transform_batch"})
            record_lineage(RUN_ID, "transform_batch",
                           ["bronze.airports_raw", "silver.flight_states_clean"],
                           ["silver.airports_clean"] + list(counts),
                           {"silver.airports_clean": len(airports), **counts},
                           status="DEGRADED" if not enforce(airport_report) else "SUCCESS")
            count_event("gold_published", "batch")
            log.info("transform completed", extra={"job": "transform_batch", "status": "SUCCESS",
                                                   "rows": meta["rows"]})
            return {"counts": counts, "quality": [airport_report], "policy": policy,
                    "backfill": {"start": backfill_start, "end": backfill_end}, "attempt": attempt + 1}
        except Exception as exc:
            last_error = exc
            log.error("transform attempt failed", extra={"job": "transform_batch", "attempt": attempt + 1,
                                                         "status": "FAILED", "error": str(exc)})
    assert last_error is not None
    raise last_error


def main() -> None:
    parser = argparse.ArgumentParser(description="Transform Bronze into Silver and Gold marts")
    parser.add_argument("--policy", default="merge", choices=["merge", "replace"])
    parser.add_argument("--backfill-start", default=None)
    parser.add_argument("--backfill-end", default=None)
    parser.add_argument("--retry", type=int, default=2)
    args = parser.parse_args()
    result = run_transform(args.policy, args.backfill_start, args.backfill_end, args.retry)
    print(json.dumps(result, indent=2, default=str))


if __name__ == "__main__":
    main()
