"""Hourly OpenSky state snapshot archive for Indonesia airspace."""
from __future__ import annotations

import argparse
import hashlib
import time
from datetime import datetime, timezone

from src.common.config import BRONZE_DIR, OPENSKY_BBOX, RUN_ID, in_indonesia, utcnow_iso
from src.common.lineage import record_lineage
from src.common.logging_utils import get_logger
from src.common.metrics import measure_job
from src.common.storage import append_jsonl
from src.ingestion.opensky_collector import fetch_opensky_states, parse_state_vector

log = get_logger("batch.opensky_snapshots")
RAW_PATH = BRONZE_DIR / "opensky_states_hourly.jsonl"


def collect_snapshot(target_time: int | None = None) -> dict:
    now = int(time.time())
    target = target_time if target_time is not None else now - 30
    if target > now or now - target >= 3600:
        raise ValueError("Waktu snapshot harus berada dalam satu jam terakhir")
    payload = fetch_opensky_states(OPENSKY_BBOX, time_seconds=target, require_auth=True)
    if payload is None:
        raise RuntimeError("OpenSky tidak memberikan snapshot; arsip tidak ditulis")
    server_time = int(payload.get("time") or target)
    snapshot_id = datetime.fromtimestamp(server_time, timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    records = []
    for vector in payload.get("states") or []:
        if len(vector) <= 6 or vector[5] is None or vector[6] is None:
            continue
        if not in_indonesia(vector[6], vector[5]):
            continue
        event = parse_state_vector(vector, server_time)
        event["event_id"] = hashlib.sha256(
            f"{snapshot_id}|{event['icao24']}|{event['event_id']}".encode()
        ).hexdigest()[:20]
        event.update({
            "snapshot_id": snapshot_id,
            "snapshot_time": datetime.fromtimestamp(server_time, timezone.utc).isoformat(),
            "ingest_time": utcnow_iso(),
            "source": "OpenSky REST /states/all historical snapshot",
            "producer_run_id": RUN_ID,
        })
        records.append(event)
    with measure_job("ingest_opensky_state_snapshot") as meta:
        append_jsonl(RAW_PATH, records)
        meta["rows"] = len(records)
    record_lineage(RUN_ID, "opensky_hourly_state_snapshot", ["OpenSky REST /states/all"],
                   ["bronze.opensky_states_hourly"],
                   {"snapshot_id": snapshot_id, "rows": len(records), "bbox": OPENSKY_BBOX})
    log.info("OpenSky hourly state snapshot archived", extra={
        "job": "opensky_hourly_state_snapshot", "snapshot_id": snapshot_id,
        "rows": len(records), "status": "SUCCESS"})
    return {"snapshot_id": snapshot_id, "snapshot_time": server_time,
            "rows": len(records), "bronze_path": str(RAW_PATH)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Hourly Indonesia OpenSky state snapshots")
    parser.add_argument("--interval", type=int, default=3600)
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    while True:
        try:
            collect_snapshot()
        except Exception as exc:
            log.error("OpenSky snapshot failed", extra={
                "job": "opensky_hourly_state_snapshot", "status": "FAILED", "error": str(exc)})
        if args.once:
            break
        now = time.time()
        sleep_for = max(30, args.interval - (int(now) % args.interval))
        time.sleep(sleep_for)


if __name__ == "__main__":
    main()
