"""Shared configuration, paths and runtime context for SkyPulse Data Platform."""
from __future__ import annotations

import os
import uuid
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
BRONZE_DIR = DATA_DIR / "bronze"
SILVER_DIR = DATA_DIR / "silver"
GOLD_DIR = DATA_DIR / "gold"
REFERENCE_DIR = DATA_DIR / "reference"
STATE_DIR = DATA_DIR / "state"
LINEAGE_DIR = DATA_DIR / "lineage"
DATA_GOLD_DIR = GOLD_DIR
EVIDENCE_DIR = ROOT / "evidence"
LOG_DIR = ROOT / "logs"
CONFIG_DIR = ROOT / "config"
ML_DIR = ROOT / "src" / "ml"

for _d in (BRONZE_DIR, SILVER_DIR, GOLD_DIR, REFERENCE_DIR, STATE_DIR,
           LINEAGE_DIR, EVIDENCE_DIR, LOG_DIR):
    _d.mkdir(parents=True, exist_ok=True)

SERVICE_NAME = os.getenv("FDP_SERVICE", "fdp")
RUN_ID = os.getenv("FDP_RUN_ID") or f"run-{datetime.now(timezone.utc):%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:8]}"

KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "localhost:19092").split(",")
TOPIC_RAW = os.getenv("FDP_TOPIC_RAW", "flight-raw-stream")
TOPIC_DLQ = os.getenv("FDP_TOPIC_DLQ", "flight-stream-dlq")
CONSUMER_GROUP = os.getenv("FDP_CONSUMER_GROUP", "fdp-silver-consumer-v2")

ALLOWED_LATENESS_SEC = int(os.getenv("FDP_ALLOWED_LATENESS_SEC", "300"))
QUALITY_THRESHOLD = float(os.getenv("FDP_QUALITY_THRESHOLD", "0.95"))
MAX_SNAPSHOT_VERSIONS = max(1, int(os.getenv("FDP_MAX_SNAPSHOT_VERSIONS", "5")))
POLL_INTERVAL_SEC = int(os.getenv("FDP_POLL_INTERVAL_SEC", "15"))
def _parse_bbox(value: str) -> list[float] | None:
    value = value.strip()
    if value.lower() in {"", "global", "none", "world"}:
        return None
    parts = [float(part) for part in value.split(",")]
    if len(parts) != 4:
        raise ValueError("FDP_OPENSKY_BBOX must be 'global' or lamin,lomin,lamax,lomax")
    return parts


# Default: Indonesia. Set FDP_OPENSKY_BBOX=global for worldwide coverage.
OPENSKY_BBOX = _parse_bbox(os.getenv("FDP_OPENSKY_BBOX", "-11.0,95.0,6.0,141.0"))
INDONESIA_GEOJSON = Path(__file__).resolve().parents[2] / "config" / "indonesia.geojson"
_INDONESIA_GEOMETRY = None


def in_indonesia(latitude: object, longitude: object) -> bool:
    """Return whether coordinates are inside Indonesia's land polygon."""
    global _INDONESIA_GEOMETRY
    try:
        from shapely.geometry import Point, shape
    except ImportError as exc:
        raise RuntimeError("Geofence Indonesia memerlukan paket shapely") from exc
    if _INDONESIA_GEOMETRY is None:
        with INDONESIA_GEOJSON.open(encoding="utf-8") as source:
            _INDONESIA_GEOMETRY = shape(json.load(source)["features"][0]["geometry"])
    try:
        point = Point(float(longitude), float(latitude))
        return _INDONESIA_GEOMETRY.covers(point)
    except (TypeError, ValueError):
        return False


OPENSKY_CLIENT_ID = os.getenv("OPENSKY_CLIENT_ID", "").strip()
OPENSKY_CLIENT_SECRET = os.getenv("OPENSKY_CLIENT_SECRET", "").strip()

API_KEYS_FILE = ROOT / ".env"
AUDIT_LOG = LOG_DIR / "audit.jsonl"
STRUCTURED_LOG = LOG_DIR / "structured.jsonl"
DEDUP_DB = STATE_DIR / "dedup.sqlite3"

OURAIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
BTS_URL = (
    "https://transtats.bts.gov/PREZIP/"
    "On_Time_Reporting_Carrier_On_Time_Performance_1987_present_2024_1.zip"
)
BTS_EXPECTED_SHA256 = "fe089b45523f9d4ac0ccd0e176a543d274e914ee5ae5bd384dbaafc7dc06ebfd"

# Jika bbox None (mode global), semua koordinat dianggap berada dalam cakupan.
def in_coverage_bbox(latitude: object, longitude: object) -> bool:
    if OPENSKY_BBOX is None:
        return True
    try:
        lat, lon = float(latitude), float(longitude)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return False
    lamin, lomin, lamax, lomax = OPENSKY_BBOX
    return lamin <= lat <= lamax and lomin <= lon <= lomax


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
