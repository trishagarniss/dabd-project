"""One-shot OpenSky Indonesia trajectory anomaly prototype.

Reads Bronze state events, builds consecutive airborne-state features per aircraft,
fits Isolation Forest without labels, and writes a compact Gold report.
"""
from __future__ import annotations

import argparse
import json
import math
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest

from src.common.config import BRONZE_DIR, GOLD_DIR, in_indonesia, utcnow_iso

SOURCE = BRONZE_DIR / "flight_events_raw.jsonl"
REPORT = GOLD_DIR / "opensky_anomaly_report.json"
FEATURES = ["derived_speed_kmh", "reported_speed_kmh", "speed_gap_kmh",
            "altitude_rate_mps", "reported_vertical_rate_mps", "turn_rate_deg_s"]
MAX_TRANSITIONS = 100_000


def _number(value: Any) -> float | None:
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def _distance_km(a: dict[str, Any], b: dict[str, Any]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a["latitude"], a["longitude"],
                                                 b["latitude"], b["longitude"]))
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371.0088 * 2 * math.atan2(math.sqrt(h), math.sqrt(max(0.0, 1 - h)))


def _transition(previous: dict[str, Any], current: dict[str, Any]) -> dict[str, Any] | None:
    t0 = _number(previous.get("time_position") or previous.get("last_contact"))
    t1 = _number(current.get("time_position") or current.get("last_contact"))
    if t0 is None or t1 is None:
        return None
    dt = t1 - t0
    if dt < 5 or dt > 600:
        return None
    lat0, lon0 = _number(previous.get("latitude")), _number(previous.get("longitude"))
    lat1, lon1 = _number(current.get("latitude")), _number(current.get("longitude"))
    alt0, alt1 = _number(previous.get("baro_altitude")), _number(current.get("baro_altitude"))
    speed0, speed1 = _number(previous.get("velocity")), _number(current.get("velocity"))
    vertical = _number(current.get("vertical_rate"))
    track0, track1 = _number(previous.get("true_track")), _number(current.get("true_track"))
    if None in (lat0, lon0, lat1, lon1, alt0, alt1, speed0, speed1, vertical, track0, track1):
        return None
    prev_pos = {"latitude": lat0, "longitude": lon0}
    curr_pos = {"latitude": lat1, "longitude": lon1}
    if not in_indonesia(lat1, lon1):
        return None
    distance = _distance_km(prev_pos, curr_pos)
    derived_speed = distance * 3600 / dt
    heading_change = abs((track1 - track0 + 180) % 360 - 180)
    return {
        "features": [derived_speed, speed1 * 3.6, abs(derived_speed - speed1 * 3.6),
                     (alt1 - alt0) / dt, vertical,
                     heading_change / dt],
        "icao24": str(current.get("icao24") or ""),
        "callsign": str(current.get("callsign") or "").strip(),
        "event_time": current.get("event_time"),
        "latitude": lat1, "longitude": lon1,
        "elapsed_sec": dt,
    }


def analyze(source: Path = SOURCE, report: Path = REPORT, max_transitions: int = MAX_TRANSITIONS) -> dict:
    previous: dict[str, dict[str, Any]] = {}
    transitions: deque[dict[str, Any]] = deque(maxlen=max_transitions)
    scanned = 0
    if not source.exists():
        result = {"status": "WAITING_FOR_DATA", "scope": "Indonesia", "scanned_states": 0,
                  "transition_count": 0, "anomaly_count": 0, "anomalies": [],
                  "message": "Bronze stream belum tersedia.", "analyzed_at": utcnow_iso()}
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(result, indent=2), encoding="utf-8")
        return result

    with source.open("r", encoding="utf-8") as stream:
        for line in stream:
            try:
                event = json.loads(line)
            except (json.JSONDecodeError, UnicodeDecodeError):
                continue
            scanned += 1
            icao24 = str(event.get("icao24") or "")
            lat, lon = _number(event.get("latitude")), _number(event.get("longitude"))
            if not icao24 or lat is None or lon is None or not in_indonesia(lat, lon):
                continue
            old = previous.get(icao24)
            if old and not old.get("on_ground") and not event.get("on_ground"):
                row = _transition(old, event)
                if row:
                    transitions.append(row)
            previous[icao24] = event

    if len(transitions) < 100:
        result = {"status": "INSUFFICIENT_DATA", "scope": "Indonesia", "scanned_states": scanned,
                  "transition_count": len(transitions), "anomaly_count": 0, "anomalies": [],
                  "message": "Diperlukan sedikitnya 100 transisi posisi yang valid untuk prototipe.",
                  "analyzed_at": utcnow_iso()}
    else:
        matrix = np.asarray([item["features"] for item in transitions], dtype=np.float32)
        model = IsolationForest(n_estimators=100, contamination=0.01, random_state=42,
                                n_jobs=-1, max_samples=min(256, len(matrix)))
        model.fit(matrix)
        scores = model.decision_function(matrix)
        labels = model.predict(matrix)
        candidates = [idx for idx, label in enumerate(labels) if label == -1]
        candidates.sort(key=lambda idx: scores[idx])
        anomaly_rows = []
        for idx in candidates[:200]:
            item = transitions[idx]
            anomaly_rows.append({
                "icao24": item["icao24"], "callsign": item["callsign"],
                "event_time": item["event_time"], "latitude": item["latitude"],
                "longitude": item["longitude"], "anomaly_score": round(float(-scores[idx]), 6),
                "elapsed_sec": item["elapsed_sec"],
                "derived_speed_kmh": round(item["features"][0], 2),
                "reported_speed_kmh": round(item["features"][1], 2),
                "speed_gap_kmh": round(item["features"][2], 2),
                "altitude_rate_mps": round(item["features"][3], 2),
                "reported_vertical_rate_mps": round(item["features"][4], 2),
                "turn_rate_deg_s": round(item["features"][5], 4),
            })
        result = {"status": "PROTOTYPE_READY", "scope": "Indonesia",
                  "method": "Isolation Forest tanpa label; 1% kontaminasi konfigurasi",
                  "scanned_states": scanned, "transition_count": len(transitions),
                  "anomaly_count": len(candidates), "reported_count": len(anomaly_rows),
                  "analyzed_at": utcnow_iso(), "anomalies": anomaly_rows,
                  "notice": "Skor tinggi menandai pola jarang, bukan bukti kejadian berbahaya."}
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Analisis prototipe anomali lintasan OpenSky Indonesia")
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--report", type=Path, default=REPORT)
    parser.add_argument("--max-transitions", type=int, default=MAX_TRANSITIONS)
    args = parser.parse_args()
    print(json.dumps(analyze(args.source, args.report, args.max_transitions), indent=2))


if __name__ == "__main__":
    main()
