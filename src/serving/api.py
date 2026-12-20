"""FastAPI serving layer: 10+ queryable endpoints, role-based auth, audit, ML inference (F-10, F-12, F-16)."""
from __future__ import annotations

import json
import pickle
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.common.config import (
    API_KEYS_FILE, AUDIT_LOG, BRONZE_DIR, EVIDENCE_DIR, GOLD_DIR, REFERENCE_DIR, RUN_ID,
    in_indonesia, utcnow_iso,
)
from src.common.lineage import get_run
from src.common.logging_utils import get_logger
from src.common.metrics import api_error, inference, prometheus_text, write_snapshot
from src.common.quality import validate_dataframe
from src.common.storage import append_jsonl, read_jsonl, read_latest, write_snapshot as persist_snapshot
from src.ingestion.opensky_collector import fetch_opensky_track
from src.ml.prepare_features import FEATURES, dataset_version
from src.ml.tracking import get_runs

log = get_logger("serving.api")
app = FastAPI(title="SkyPulse Flight Data Platform API", version="2.0.0",
              description="Serving marts, data quality, lineage and ML inference for TBP DABD")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["x-api-key", "Content-Type"],
)

MODEL_PATH = Path(__file__).resolve().parents[1] / "ml" / "models" / "flight_delay_model_v2.pkl"
MODEL: Any = None
MODEL_FEATURES: list[str] = FEATURES
MODEL_VERSION = "v2_random_forest"
REGISTRY = GOLD_DIR / "model_registry.json"
PREDICTIONS = GOLD_DIR / "predictions.jsonl"
ANOMALY_REPORT = GOLD_DIR / "opensky_anomaly_report.json"


def _load_model() -> None:
    global MODEL, MODEL_FEATURES, MODEL_VERSION
    if REGISTRY.exists():
        registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
        MODEL_VERSION = str(registry.get("champion", MODEL_VERSION))
        path = MODEL_PATH.parent / f"flight_delay_model_{MODEL_VERSION}.pkl"
    else:
        path = MODEL_PATH
    if not path.exists():
        return
    with path.open("rb") as fh:
        payload = pickle.load(fh)
    if isinstance(payload, dict) and "model" in payload:
        MODEL = payload["model"]
        MODEL_FEATURES = payload.get("features", FEATURES)
        MODEL_VERSION = payload.get("model_version", MODEL_VERSION)
    else:
        MODEL = payload
        MODEL_FEATURES = FEATURES


_load_model()


def _credentials() -> dict[str, str]:
    creds: dict[str, str] = {}
    for line in API_KEYS_FILE.read_text(encoding="utf-8").splitlines() if API_KEYS_FILE.exists() else []:
        if "=" in line and not line.strip().startswith("#"):
            key, value = line.strip().split("=", 1)
            if key.startswith("FDP_API_KEY_"):
                creds[key.replace("FDP_API_KEY_", "").lower()] = value.strip().strip('"')
    import os
    for role in ("admin", "operator", "viewer"):
        env_value = os.getenv(f"FDP_API_KEY_{role.upper()}")
        if env_value:
            creds[role] = env_value
    return creds


ROLE_RANK = {"viewer": 0, "operator": 1, "admin": 2}


def _audit(endpoint: str, role: str | None, status: int, request: Request | None = None) -> None:
    append_jsonl(AUDIT_LOG, {
        "timestamp": utcnow_iso(), "endpoint": endpoint, "role": role, "status_code": status,
        "client": request.client.host if request and request.client else None,
        "run_id": RUN_ID,
    })


def require_role(needed: str = "viewer"):
    def dependency(request: Request) -> str:
        key = request.headers.get("x-api-key", "")
        creds = _credentials()
        role = next((name for name, value in creds.items() if value and value == key), None)
        if role is None:
            api_error(request.url.path, 401)
            _audit(request.url.path, None, 401, request)
            raise HTTPException(status_code=401, detail="Missing or invalid API key")
        if ROLE_RANK.get(role, -1) < ROLE_RANK[needed]:
            api_error(request.url.path, 403)
            _audit(request.url.path, role, 403, request)
            raise HTTPException(status_code=403, detail=f"Role '{role}' cannot perform this action")
        _audit(request.url.path, role, 200, request)
        return role
    return dependency


class DelayPredictionRequest(BaseModel):
    input_record_id: str = Field(..., min_length=1, example="FL_2024_001")
    distance_km: float = Field(..., ge=0, example=820.5)
    hour_of_day: int = Field(..., ge=0, le=23, example=14)
    day_of_week: int = Field(..., ge=0, le=6, example=2)
    month: int = Field(..., ge=1, le=12, example=1)
    dep_delay_min: float = Field(..., example=5.0)
    taxi_out_min: float = Field(..., ge=0, example=18.0)
    crs_elapsed_min: float = Field(..., ge=1, example=140.0)


class DelayPredictionResponse(BaseModel):
    input_record_id: str
    model_version: str
    predicted_at: str
    predicted_delay_min: float
    score: float
    status: str


class AnomalyInferenceRequest(BaseModel):
    icao24: str = Field(..., min_length=6, max_length=6, pattern=r"^[0-9a-fA-F]{6}$")
    callsign: str | None = Field(default=None, max_length=16)
    latitude: float = Field(..., ge=-11.0, le=6.0)
    longitude: float = Field(..., ge=95.0, le=141.0)
    derived_speed_kmh: float = Field(..., ge=0, le=1600)
    reported_speed_kmh: float = Field(..., ge=0, le=1600)
    speed_gap_kmh: float = Field(..., ge=0, le=1600)
    altitude_rate_mps: float = Field(..., ge=-100, le=100)
    reported_vertical_rate_mps: float = Field(..., ge=-100, le=100)
    turn_rate_deg_s: float = Field(..., ge=0, le=360)


ANOMALY_MODEL_PATH = GOLD_DIR / "opensky_isolation_forest.pkl"
ANOMALY_MODEL: Any = None
ANOMALY_MODEL_META: dict[str, Any] = {}


def _load_anomaly_model() -> None:
    global ANOMALY_MODEL, ANOMALY_MODEL_META
    if not ANOMALY_MODEL_PATH.exists():
        return
    modified = ANOMALY_MODEL_PATH.stat().st_mtime
    if ANOMALY_MODEL is not None and modified <= float(ANOMALY_MODEL_META.get("artifact_mtime", 0)):
        return
    try:
        with ANOMALY_MODEL_PATH.open("rb") as artifact:
            payload = pickle.load(artifact)
        ANOMALY_MODEL = payload.get("model")
        ANOMALY_MODEL_META = {k: payload.get(k) for k in ("model_version", "dataset_version", "trained_at")}
        ANOMALY_MODEL_META["artifact_mtime"] = modified
    except (OSError, pickle.PickleError, AttributeError, EOFError):
        ANOMALY_MODEL = None


_load_anomaly_model()


@app.get("/api/v1/health", tags=["System"])
def health_check() -> dict[str, Any]:
    _load_anomaly_model()
    return {
        "status": "HEALTHY", "timestamp": utcnow_iso(), "run_id": RUN_ID,
        "model_loaded": ANOMALY_MODEL is not None,
        "model_version": ANOMALY_MODEL_META.get("model_version"),
        "dataset_version": ANOMALY_MODEL_META.get("dataset_version"),
    }


@app.get("/api/v1/flights/active", tags=["Serving Marts"])
def get_active_flights(limit: int = Query(20, ge=1, le=20000),
                       role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    frame = read_latest(GOLD_DIR / "active_flights_mart")
    if not frame.empty and {"latitude", "longitude"}.issubset(frame.columns):
        frame = frame[
            frame.apply(lambda row: in_indonesia(row["latitude"], row["longitude"]), axis=1)
        ].reset_index(drop=True)
    return {"grain": "one row per icao24", "freshness": _freshness(frame),
            "count": len(frame), "returned": min(limit, len(frame)),
            "data": frame.head(limit).to_dict("records")}


@app.get("/api/v1/flights/snapshots", tags=["Serving Marts"])
def get_flight_snapshots(limit: int = Query(168, ge=1, le=1000),
                         role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    events = read_jsonl(BRONZE_DIR / "opensky_states_hourly.jsonl")
    grouped: dict[str, dict[str, Any]] = {}
    for event in events:
        snapshot_id = str(event.get("snapshot_id") or "")
        if not snapshot_id:
            continue
        summary = grouped.setdefault(snapshot_id, {
            "snapshot_id": snapshot_id, "snapshot_time": event.get("snapshot_time"), "aircraft_count": 0,
        })
        summary["aircraft_count"] += 1
    snapshots = sorted(grouped.values(), key=lambda row: row["snapshot_id"])[-limit:]
    newest_id = snapshots[-1]["snapshot_id"] if snapshots else None
    latest_data = [event for event in events if event.get("snapshot_id") == newest_id]
    return {"grain": "one row per aircraft per hourly snapshot", "snapshot_count": len(grouped),
            "latest_snapshot": snapshots[-1] if snapshots else None,
            "snapshots": snapshots, "latest_data": latest_data}


@app.get("/api/v1/flights/opensky-history", tags=["Serving Marts"])
def get_opensky_history(limit: int = Query(1000, ge=1, le=10000),
                        role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    events = read_jsonl(BRONZE_DIR / "opensky_flights_indonesia.jsonl")
    events = events[-limit:]
    return {"source": "OpenSky REST /flights/arrival + /flights/departure",
            "scope": "major Indonesian airports", "count": len(events), "data": events}


@app.get("/api/v1/flights/{icao24}/track", tags=["Serving Marts"])
def get_flight_track(icao24: str, time: int = Query(0, ge=0),
                     role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    track = fetch_opensky_track(icao24, time_seconds=time)
    if not track:
        return {
            "icao24": icao24.lower(),
            "callsign": None,
            "startTime": None,
            "endTime": None,
            "path": [],
            "source": "OpenSky /tracks/all",
            "available": False,
        }
    path = []
    for point in track.get("path") or []:
        # [time, lat, lon, baro_altitude, true_track, on_ground]
        if not isinstance(point, (list, tuple)) or len(point) < 3:
            continue
        lat, lon = point[1], point[2]
        if lat is None or lon is None or not in_indonesia(lat, lon):
            continue
        path.append({
            "time": point[0] if len(point) > 0 else None,
            "latitude": lat,
            "longitude": lon,
            "baro_altitude": point[3] if len(point) > 3 else None,
            "true_track": point[4] if len(point) > 4 else None,
            "on_ground": point[5] if len(point) > 5 else None,
        })
    return {
        "icao24": str(track.get("icao24") or icao24).lower(),
        "callsign": (track.get("callsign") or "").strip() or None,
        "startTime": track.get("startTime"),
        "endTime": track.get("endTime"),
        "path": path,
        "source": "OpenSky /tracks/all",
        "available": len(path) > 0,
    }


@app.get("/api/v1/airports/{code}", tags=["Serving Marts"])
def get_airport_info(code: str, role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    path = REFERENCE_DIR / "airports_reference.csv"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Airport reference not found")
    frame = pd.read_csv(path)
    match = frame[frame["ident"].astype(str).str.upper() == code.upper()]
    if match.empty and "iata_code" in frame:
        match = frame[frame["iata_code"].astype(str).str.upper() == code.upper()]
    if match.empty:
        raise HTTPException(status_code=404, detail=f"Airport '{code}' not found")
    return match.iloc[0].to_dict()


@app.get("/api/v1/marts/airspace-density", tags=["Serving Marts"])
def get_airspace_density(role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    frame = read_latest(GOLD_DIR / "airspace_density_mart")
    return {"grain": "one row per origin country", "count": len(frame), "data": frame.to_dict("records")}


@app.get("/api/v1/marts/airport-dimension", tags=["Serving Marts"])
def get_airport_dimension(limit: int = Query(20, ge=1, le=500),
                          role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    frame = read_latest(GOLD_DIR / "airport_dimension")
    return {"grain": "one row per icao_code", "count": len(frame),
            "returned": min(limit, len(frame)),
            "data": frame.head(limit).to_dict("records")}


@app.get("/api/v1/flights/by-date", tags=["Serving Marts"])
def get_flights_by_date(date: str = Query(..., description="YYYY-MM-DD"),
                        limit: int = Query(50, ge=1, le=500),
                        role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    try:
        parsed = datetime.strptime(date, "%Y-%m-%d").date()
    except ValueError:
        api_error("/api/v1/flights/by-date", 400)
        raise HTTPException(status_code=400, detail="Invalid date format; expected YYYY-MM-DD")
    frame = read_latest(GOLD_DIR / "flight_delay_features")
    if not frame.empty and "flight_date" in frame:
        frame = frame[frame["flight_date"].astype(str).str.startswith(str(parsed))]
    return {"date": str(parsed), "grain": "one row per flight_record_id",
            "count": len(frame), "returned": min(limit, len(frame)),
            "data": frame.head(limit).to_dict("records")}


@app.get("/api/v1/flights/date-range", tags=["Serving Marts"])
def get_flights_by_date_range(
    start: str = Query(..., description="YYYY-MM-DD inclusive start"),
    end: str = Query(..., description="YYYY-MM-DD inclusive end"),
    limit: int = Query(100, ge=1, le=1000),
    role: str = Depends(require_role("viewer")),
) -> dict[str, Any]:
    """Reconciliation endpoint: same grain as config/serving_queries.sql Q10."""
    try:
        start_date = datetime.strptime(start, "%Y-%m-%d").date()
        end_date = datetime.strptime(end, "%Y-%m-%d").date()
    except ValueError:
        api_error("/api/v1/flights/date-range", 400)
        raise HTTPException(status_code=400, detail="Dates must use YYYY-MM-DD")
    if start_date > end_date:
        api_error("/api/v1/flights/date-range", 400)
        raise HTTPException(status_code=400, detail="start must be <= end")
    frame = read_latest(GOLD_DIR / "flight_delay_features")
    if not frame.empty and "flight_date" in frame:
        dates = pd.to_datetime(frame["flight_date"], errors="coerce").dt.date
        frame = frame[(dates >= start_date) & (dates <= end_date)]
    return {
        "grain": "one row per flight_record_id",
        "start": str(start_date),
        "end": str(end_date),
        "count": len(frame),
        "returned": min(limit, len(frame)),
        "avg_arr_delay_min": round(float(pd.to_numeric(
            frame["arr_delay_min"], errors="coerce").mean()), 2) if not frame.empty else None,
        "data": frame.head(limit).to_dict("records"),
    }


@app.get("/api/v1/quality/report", tags=["Governance"])
def get_quality_report(role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    reports: list[dict[str, Any]] = []

    def add_reports(dataset_key: str, label: str, grouped: dict[str, list[dict[str, Any]]],
                    observed_field: str, known_airports: set[str] | None = None) -> None:
        for group_key, records in sorted(grouped.items())[-6:]:
            report = validate_dataframe(
                pd.DataFrame(records), dataset_key, known_airports=known_airports,
                persist=False, quarantine=False,
            )
            report["dataset"] = label
            report["dataset_key"] = dataset_key
            report["scope"] = "Indonesia"
            report["observed_at"] = max(
                (str(row.get(observed_field) or "") for row in records), default=group_key,
            ) or group_key
            reports.append(report)

    snapshots: dict[str, list[dict[str, Any]]] = {}
    for row in read_jsonl(BRONZE_DIR / "opensky_states_hourly.jsonl"):
        key = str(row.get("snapshot_id") or "")
        if key:
            snapshots.setdefault(key, []).append(row)
    add_reports("opensky_snapshot_indonesia", "Arsip posisi Indonesia", snapshots, "snapshot_time")

    history: dict[str, list[dict[str, Any]]] = {}
    for row in read_jsonl(BRONZE_DIR / "opensky_flights_indonesia.jsonl"):
        key = str(row.get("service_date_utc") or "")
        if key:
            history.setdefault(key, []).append(row)

    known_airports: set[str] | None = None
    airport_file = REFERENCE_DIR / "airports_reference.csv"
    if airport_file.exists():
        airports = pd.read_csv(airport_file, dtype=str).fillna("")
        if {"iso_country", "type", "ident"}.issubset(airports.columns):
            airports = airports[
                airports["iso_country"].str.upper().eq("ID")
                & airports["type"].isin(["large_airport", "medium_airport"])
                & airports["ident"].str.fullmatch(r"[A-Z0-9]{4}")
            ].copy()
            airports["priority"] = airports["type"].map({"large_airport": 0, "medium_airport": 1})
            known_airports = set(airports.sort_values(["priority", "ident"]).head(30)["ident"])
    add_reports("opensky_history_indonesia", "Arsip penerbangan Indonesia", history,
                "service_date_utc", known_airports)

    quality_folder = EVIDENCE_DIR / "quality"
    live_reports = sorted(quality_folder.glob("quality_report_opensky_live_indonesia_*.json")) if quality_folder.exists() else []
    for path in live_reports[-6:]:
        report = json.loads(path.read_text(encoding="utf-8"))
        report["scope"] = "Indonesia"
        report["observed_at"] = report.get("observed_at") or report.get("checked_at") or ""
        reports.append(report)

    reports.sort(key=lambda item: str(item.get("observed_at") or item.get("checked_at") or ""))
    return {"count": len(reports), "scope": "Indonesia", "reports": reports}


@app.get("/api/v1/lineage/runs", tags=["Governance"])
def list_lineage_runs(limit: int = Query(20, ge=1, le=200),
                      role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    from src.common.lineage import LINEAGE_FILE
    from src.common.storage import read_jsonl
    rows = read_jsonl(LINEAGE_FILE)
    indonesia_jobs = {
        "stream_consumer", "opensky_daily_airport_flights", "opensky_hourly_state_snapshot",
    }
    rows = [row for row in rows if row.get("job") in indonesia_jobs]
    selected = rows[-limit:]
    return {"count": len(selected), "scope": "Indonesia",
            "runs": [row["run_id"] for row in selected]}


@app.get("/api/v1/lineage/{run_id}", tags=["Governance"])
def get_lineage(run_id: str, role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    record = get_run(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"No lineage found for run_id '{run_id}'")
    return record


@app.post("/api/v1/ml/predict-delay", response_model=DelayPredictionResponse, tags=["ML Inference"])
def predict_flight_delay(payload: DelayPredictionRequest,
                         role: str = Depends(require_role("operator"))) -> DelayPredictionResponse:
    if MODEL is None:
        inference("MODEL_UNAVAILABLE", MODEL_VERSION)
        raise HTTPException(status_code=503, detail="Model artifact is not loaded")
    row = pd.DataFrame(
        [[float(getattr(payload, feature)) for feature in MODEL_FEATURES]],
        columns=MODEL_FEATURES,
    )
    try:
        prediction = float(MODEL.predict(row)[0])
    except Exception as exc:
        inference("ERROR", MODEL_VERSION)
        write_snapshot("inference_error", {"error": str(exc), "run_id": RUN_ID, "input": payload.model_dump()})
        raise HTTPException(status_code=422, detail=f"Inference rejected: {exc}")

    result = DelayPredictionResponse(
        input_record_id=payload.input_record_id,
        model_version=MODEL_VERSION,
        predicted_at=utcnow_iso(),
        predicted_delay_min=round(max(0.0, prediction), 2),
        score=round(prediction, 4),
        status="SUCCESS",
    )
    record = result.model_dump()
    record["role"] = role
    append_jsonl(PREDICTIONS, record)
    persist_snapshot(__import__("pandas").DataFrame([record]), GOLD_DIR / "predictions",
                     keys=["input_record_id"], description="ML inference predictions")
    inference("SUCCESS", MODEL_VERSION)
    return result


@app.get("/api/v1/ml/experiments", tags=["ML Governance"])
def get_model_experiments(role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    runs = get_runs()
    if not runs:
        folder = Path(__file__).resolve().parents[1] / "ml" / "experiments"
        runs = [json.loads(p.read_text(encoding="utf-8")) for p in folder.glob("experiment_*.json")] if folder.exists() else []
    return {"count": len(runs), "experiments": runs,
            "champion": json.loads(REGISTRY.read_text()).get("champion") if REGISTRY.exists() else None}


@app.get("/api/v1/ml/predictions", tags=["ML Governance"])
def get_predictions(limit: int = Query(50, ge=1, le=500),
                    role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    rows = read_jsonl(PREDICTIONS)
    return {"count": len(rows), "returned": min(limit, len(rows)), "data": rows[-limit:]}


@app.get("/api/v1/ml/anomalies", tags=["ML Governance"])
def get_anomaly_report(role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    """Return the latest scheduled Indonesia trajectory anomaly report."""
    if not ANOMALY_REPORT.exists():
        return {"status": "NOT_RUN", "scope": "Indonesia", "transition_count": 0,
                "anomaly_count": 0, "anomalies": [],
                "message": "Jalankan python -m src.ml.detect_anomalies untuk membuat analisis pertama."}
    try:
        return json.loads(ANOMALY_REPORT.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        raise HTTPException(status_code=503, detail="Laporan prototipe anomali tidak dapat dibaca")


@app.post("/api/v1/ml/anomaly-inference", tags=["ML Inference"])
def infer_trajectory_anomaly(payload: AnomalyInferenceRequest,
                             role: str = Depends(require_role("operator"))) -> dict[str, Any]:
    """Score one Indonesia trajectory transition using the latest trained model artifact."""
    from src.ml.detect_anomalies import FEATURES
    if not in_indonesia(payload.latitude, payload.longitude):
        raise HTTPException(status_code=422, detail="Koordinat berada di luar cakupan Indonesia")
    _load_anomaly_model()
    if ANOMALY_MODEL is None:
        inference("MODEL_UNAVAILABLE", "opensky-iforest-unavailable")
        raise HTTPException(status_code=503, detail="Model anomali belum tersedia; jalankan batch setelah data cukup.")
    values = payload.model_dump()
    vector = [[values[name] for name in FEATURES]]
    try:
        score = float(ANOMALY_MODEL.decision_function(vector)[0])
        prediction = int(ANOMALY_MODEL.predict(vector)[0])
    except Exception as exc:
        inference("ERROR", str(ANOMALY_MODEL_META.get("model_version") or "unknown"))
        raise HTTPException(status_code=422, detail=f"Data transisi tidak dapat dinilai: {exc}")
    version = str(ANOMALY_MODEL_META.get("model_version") or "opensky-iforest-v1")
    inference("SUCCESS", version)
    return {
        "icao24": payload.icao24.lower(), "callsign": payload.callsign,
        "scope": "Indonesia", "model_version": version,
        "dataset_version": ANOMALY_MODEL_META.get("dataset_version"),
        "model_trained_at": ANOMALY_MODEL_META.get("trained_at"),
        "inferred_at": utcnow_iso(), "anomaly": prediction == -1,
        "decision_score": round(score, 6),
        "status": "ANOMALY_CANDIDATE" if prediction == -1 else "WITHIN_TYPICAL_RANGE",
        "notice": "Hasil adalah penanda pola statistik untuk ditinjau, bukan bukti bahaya.",
    }


@app.get("/api/v1/ml/overview", tags=["ML Governance"])
def get_ml_overview(role: str = Depends(require_role("viewer"))) -> dict[str, Any]:
    """Serve the stream's latest live view beside the batch view derived from Bronze."""
    live = read_latest(GOLD_DIR / "active_flights_mart")
    if not live.empty and {"latitude", "longitude"}.issubset(live.columns):
        live = live[live.apply(
            lambda row: in_indonesia(row["latitude"], row["longitude"]), axis=1,
        )].reset_index(drop=True)
    try:
        batch = json.loads(ANOMALY_REPORT.read_text(encoding="utf-8")) if ANOMALY_REPORT.exists() else {
            "status": "NOT_RUN", "scope": "Indonesia", "transition_count": 0,
            "anomaly_count": 0, "anomalies": [],
            "message": "Menunggu batch terjadwal membaca Bronze stream.",
        }
    except (OSError, json.JSONDecodeError):
        raise HTTPException(status_code=503, detail="Laporan batch tidak dapat dibaca")
    return {
        "scope": "Indonesia",
        "live": {"count": len(live), "freshness": _freshness(live)},
        "batch": batch,
    }


@app.get("/api/v1/metrics", response_class=PlainTextResponse, tags=["System"])
def get_metrics() -> PlainTextResponse:
    write_snapshot("scrape", {"run_id": RUN_ID, "at": utcnow_iso()})
    return PlainTextResponse(prometheus_text().decode("utf-8", errors="replace"),
                             media_type="text/plain; version=0.0.4")


def _freshness(frame: Any) -> str | None:
    if frame is None or frame.empty or "last_updated" not in frame.columns:
        return None
    try:
        newest = datetime.fromisoformat(str(frame["last_updated"].max()).replace("Z", "+00:00"))
        return f"{(datetime.now(newest.tzinfo) - newest).total_seconds():.0f}s"
    except Exception:
        return None
