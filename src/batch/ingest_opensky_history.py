"""Daily OpenSky historical flights for major Indonesian airports."""
from __future__ import annotations

import argparse
import time
from datetime import date, datetime, timedelta, timezone

import pandas as pd

from src.common.config import BRONZE_DIR, REFERENCE_DIR, RUN_ID, utcnow_iso
from src.common.lineage import record_lineage
from src.common.logging_utils import get_logger
from src.common.metrics import measure_job
from src.common.storage import append_jsonl
from src.ingestion.opensky_collector import fetch_opensky_airport_flights

log = get_logger("batch.opensky_history")
RAW_PATH = BRONZE_DIR / "opensky_flights_indonesia.jsonl"
AIRPORTS_PATH = REFERENCE_DIR / "airports_reference.csv"
MAX_AIRPORTS = 30


def major_indonesian_airports() -> list[dict[str, str]]:
    if not AIRPORTS_PATH.exists():
        raise FileNotFoundError(f"Reference bandara belum ada: {AIRPORTS_PATH}")
    airports = pd.read_csv(AIRPORTS_PATH, dtype=str).fillna("")
    required = {"iso_country", "type", "ident"}
    if not required.issubset(airports.columns):
        raise ValueError(f"Kolom OurAirports harus memuat {sorted(required)}")
    airports = airports[
        airports["iso_country"].str.upper().eq("ID")
        & airports["type"].isin(["large_airport", "medium_airport"])
        & airports["ident"].str.fullmatch(r"[A-Z0-9]{4}")
    ].copy()
    airports["priority"] = airports["type"].map({"large_airport": 0, "medium_airport": 1})
    airports = airports.sort_values(["priority", "ident"]).head(MAX_AIRPORTS)
    return [{"airport": row.ident, "airport_name": getattr(row, "name", ""),
             "airport_type": row.type} for row in airports.itertuples(index=False)]


def collect_day(day: date | None = None, request_delay_sec: float = 0.5) -> dict:
    """Collect prior-day arrivals/departures for at most 30 major airports."""
    target_day = day or (datetime.now(timezone.utc).date() - timedelta(days=1))
    begin = int(datetime.combine(target_day, datetime.min.time(), timezone.utc).timestamp())
    end = begin + 86400
    airports = major_indonesian_airports()
    records: list[dict] = []
    with measure_job("ingest_opensky_historical_flights") as meta:
        for airport in airports:
            for direction in ("arrival", "departure"):
                flights = fetch_opensky_airport_flights(airport["airport"], begin, end, direction)
                for flight in flights:
                    records.append({
                        **flight,
                        "event_id": f"{airport['airport']}:{direction}:{flight.get('icao24')}:{flight.get('firstSeen')}:{flight.get('lastSeen')}",
                        "airport_icao": airport["airport"],
                        "airport_name": airport["airport_name"],
                        "airport_type": airport["airport_type"],
                        "movement": direction,
                        "service_date_utc": target_day.isoformat(),
                        "source": "OpenSky REST /flights/arrival|departure",
                        "ingest_time": utcnow_iso(),
                        "run_id": RUN_ID,
                    })
                if request_delay_sec > 0:
                    time.sleep(request_delay_sec)
        append_jsonl(RAW_PATH, records)
        meta["rows"] = len(records)
    record_lineage(RUN_ID, "opensky_daily_airport_flights",
                   ["OpenSky REST /flights/arrival", "OpenSky REST /flights/departure",
                    str(AIRPORTS_PATH)], ["bronze.opensky_flights_indonesia"],
                   {"day": target_day.isoformat(), "airports": len(airports),
                    "requests": len(airports) * 2, "rows": len(records)})
    log.info("OpenSky daily airport flights archived", extra={
        "job": "opensky_daily_airport_flights", "day": target_day.isoformat(),
        "airports": len(airports), "requests": len(airports) * 2,
        "rows": len(records), "status": "SUCCESS"})
    return {"day": target_day.isoformat(), "airports": len(airports),
            "requests": len(airports) * 2, "rows": len(records), "bronze_path": str(RAW_PATH)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Daily OpenSky historical Indonesia flight batch")
    parser.add_argument("--interval", type=int, default=86400)
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    while True:
        try:
            collect_day()
        except Exception as exc:
            log.error("OpenSky historical flight batch failed", extra={
                "job": "opensky_daily_airport_flights", "status": "FAILED", "error": str(exc)})
        if args.once:
            break
        time.sleep(max(3600, args.interval))


if __name__ == "__main__":
    main()
