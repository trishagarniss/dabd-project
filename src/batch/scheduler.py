"""Scheduled Indonesia batch view built from the append-only OpenSky Bronze stream."""
from __future__ import annotations

import os
import time
from datetime import datetime, timezone
import json

from src.common.config import GOLD_DIR, utcnow_iso
from src.common.lineage import record_lineage
from src.common.logging_utils import get_logger
from src.common.metrics import measure_job, set_ml_stats, start_metrics_server, write_snapshot
from src.ml.detect_anomalies import analyze

log = get_logger("batch.scheduler")
INTERVAL_SEC = max(60, int(os.getenv("FDP_BATCH_INTERVAL_SEC", "86400")))


def run_once() -> dict:
    """Recompute the Indonesia anomaly batch view from raw stream history."""
    started = utcnow_iso()
    with measure_job("batch_anomaly") as meta:  # failures feed the BatchJobFailed alert
        report = analyze()
        meta["rows"] = int(report.get("transition_count", 0))
    set_ml_stats(report)
    run_id = f"opensky-batch-{datetime.now(timezone.utc):%Y%m%dT%H%M%S}-{os.getpid()}"
    report["batch_run_id"] = run_id
    report["batch_interval_sec"] = INTERVAL_SEC
    report["batch_started_at"] = started
    report["batch_finished_at"] = utcnow_iso()
    (GOLD_DIR / "opensky_anomaly_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8",
    )
    status = str(report.get("status", "UNKNOWN"))
    payload = {
        "scope": "Indonesia",
        "source": "bronze.flight_events_raw",
        "target": "gold.opensky_anomaly_report",
        "started_at": started,
        "finished_at": utcnow_iso(),
        "batch_interval_sec": INTERVAL_SEC,
        "status": status,
        "scanned_states": report.get("scanned_states", 0),
        "transition_count": report.get("transition_count", 0),
        "anomaly_count": report.get("anomaly_count", 0),
    }
    record_lineage(
        run_id,
        "opensky_indonesia_anomaly_batch",
        ["bronze.flight_events_raw"],
        ["gold.opensky_anomaly_report"],
        {key: payload[key] for key in ("scanned_states", "transition_count", "anomaly_count")},
        status="SUCCESS" if status == "PROTOTYPE_READY" else "DEGRADED",
    )
    write_snapshot("scheduler", payload)
    log.info("Indonesia Bronze batch completed", extra={"job": "scheduler", **payload})
    return payload


def main() -> None:
    start_metrics_server(9001)
    log.info("Indonesia Bronze batch scheduler started", extra={
        "job": "scheduler", "interval_sec": INTERVAL_SEC,
        "source": "bronze.flight_events_raw",
    })
    while True:
        try:
            run_once()
        except Exception as exc:
            log.error("Indonesia Bronze batch failed", extra={
                "job": "scheduler", "status": "FAILED", "error": str(exc),
            })
        time.sleep(INTERVAL_SEC)


if __name__ == "__main__":
    main()
