"""Alertmanager webhook receiver: records trigger/resolve events for alert evidence (F-15)."""
from __future__ import annotations

import html
import json
import os
import time
import urllib.error
import urllib.request
from typing import Any

from fastapi import FastAPI, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from src.common.config import EVIDENCE_DIR, utcnow_iso
from src.common.logging_utils import get_logger
from src.common.metrics import prometheus_text
from src.common.storage import append_jsonl, read_jsonl

log = get_logger("monitoring.webhook")
app = FastAPI(title="SkyPulse Alert Webhook Receiver", version="1.0.0")
HISTORY = EVIDENCE_DIR / "alerts" / "alert_history.jsonl"
TELEGRAM_API = "https://api.telegram.org"


def telegram_enabled() -> bool:
    return bool(os.getenv("TELEGRAM_BOT_TOKEN") and os.getenv("TELEGRAM_CHAT_ID"))


def format_telegram(record: dict[str, Any], annotations: dict[str, Any]) -> str:
    firing = record["firing"]
    icon = "🔥" if firing and record["severity"] == "critical" else "⚠️" if firing else "✅"
    state = "FIRING" if firing else "RESOLVED"
    esc = lambda v: html.escape(str(v if v is not None else "-"))  # noqa: E731
    lines = [
        f"{icon} <b>[{state}] {esc(record['alertname'])}</b>",
        f"Severity: <b>{esc(record['severity'])}</b> | Owner: {esc(record['owner'])}",
        f"Ringkasan: {esc(record['summary'])}",
    ]
    if annotations.get("threshold"):
        lines.append(f"Threshold: <code>{esc(annotations['threshold'])}</code>")
    lines.append(f"Mulai: {esc(record['starts_at'])}")
    if not firing:
        lines.append(f"Selesai: {esc(record['ends_at'])}")
    lines.append(f"Runbook: {esc(record['runbook'])}")
    return "\n".join(lines)


def send_telegram(text: str, retries: int = 3, backoff_sec: float = 1.0) -> dict[str, Any]:
    """Send a message through the Telegram Bot API with retry on transient errors."""
    token, chat_id = os.getenv("TELEGRAM_BOT_TOKEN"), os.getenv("TELEGRAM_CHAT_ID")
    if not (token and chat_id):
        return {"telegram": "disabled"}
    body = json.dumps({"chat_id": chat_id, "text": text, "parse_mode": "HTML",
                       "disable_web_page_preview": True}).encode("utf-8")
    req = urllib.request.Request(f"{TELEGRAM_API}/bot{token}/sendMessage", data=body,
                                 headers={"Content-Type": "application/json"})
    last_error = "unknown"
    for attempt in range(1, max(1, retries) + 1):
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                status = "delivered" if resp.status == 200 else f"http_{resp.status}"
                return {"telegram": status, "telegram_attempts": attempt}
        except urllib.error.HTTPError as exc:
            if exc.code < 500 and exc.code != 429:
                return {"telegram": f"http_{exc.code}", "telegram_attempts": attempt}
            last_error = f"http_{exc.code}"
        except Exception as exc:  # transient network failure, DNS, URLError, timeout
            last_error = type(exc).__name__
        if attempt < retries:
            time.sleep(backoff_sec * attempt)
    return {"telegram": "failed", "telegram_error": last_error, "telegram_attempts": retries}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "HEALTHY"}


@app.get("/metrics")
def metrics() -> Response:
    return Response(content=prometheus_text(), media_type="text/plain; version=0.0.4; charset=utf-8")


class AlertItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    status: str = "firing"
    labels: dict[str, Any] = Field(default_factory=dict)
    annotations: dict[str, Any] = Field(default_factory=dict)
    startsAt: str | None = None
    endsAt: str | None = None


class AlertmanagerPayload(BaseModel):
    model_config = ConfigDict(
        extra="allow",
        json_schema_extra={
            "example": {
                "alerts": [
                    {
                        "status": "firing",
                        "labels": {
                            "alertname": "BatchJobFailed",
                            "severity": "critical",
                            "owner": "data-engineering",
                        },
                        "annotations": {
                            "summary": "Simulasi alert gagal",
                            "threshold": "> 0 failed rows in 10m",
                            "runbook": "docs/RUNBOOK.md#a-batch-job-failed",
                        },
                        "startsAt": "2026-12-23T06:00:00Z",
                        "endsAt": None,
                    }
                ]
            }
        },
    )

    alerts: list[AlertItem] = Field(default_factory=list)


@app.post("/alerts")
def receive_alert(payload: AlertmanagerPayload) -> JSONResponse:
    telegram_status = "disabled"
    for alert in payload.alerts:
        record = {
            "received_at": utcnow_iso(),
            "status": alert.status,
            "alertname": alert.labels.get("alertname"),
            "severity": alert.labels.get("severity"),
            "owner": alert.labels.get("owner"),
            "summary": alert.annotations.get("summary"),
            "runbook": alert.annotations.get("runbook"),
            "starts_at": alert.startsAt,
            "ends_at": alert.endsAt,
            "firing": str(alert.status) == "firing",
        }
        record.update(send_telegram(format_telegram(record, alert.annotations)))
        telegram_status = record["telegram"]
        append_jsonl(HISTORY, record)
        log.info("alert received", extra={"status": str(record["status"]).upper(),
                                           "job": record["alertname"], "error": record["summary"]})
    return JSONResponse({"received": len(payload.alerts),
                         "telegram": telegram_status})


@app.post("/alerts/telegram-test")
def telegram_test() -> dict[str, Any]:
    """Send a test message to verify the Telegram channel configuration."""
    return send_telegram("✅ <b>SkyPulse</b>: tes notifikasi Telegram berhasil.")


@app.get("/alerts/history")
def alert_history(limit: int = 100) -> dict[str, Any]:
    rows = read_jsonl(HISTORY)
    return {"count": min(limit, len(rows)), "alerts": rows[-limit:]}
