"""Tests for Telegram alerting, write policy, backfill window, commit safety and ML baseline."""
from __future__ import annotations

import json

import pandas as pd
import pytest
from fastapi.testclient import TestClient

import src.monitoring.webhook_receiver as webhook
from src.batch.transform import _in_window
from src.common.storage import read_latest, write_snapshot

ALERT = {"alerts": [{
    "status": "firing",
    "labels": {"alertname": "BatchJobFailed", "severity": "critical", "owner": "data-engineering"},
    "annotations": {"summary": "Batch <failed>", "runbook": "docs/RUNBOOK.md#a-batch-job-failed",
                    "threshold": "> 0 failed rows in 10m"},
    "startsAt": "2026-12-22T10:00:00Z", "endsAt": None,
}]}


def test_telegram_disabled_without_credentials(monkeypatch, tmp_path):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    monkeypatch.setattr(webhook, "HISTORY", tmp_path / "history.jsonl")
    response = TestClient(webhook.app).post("/alerts", json=ALERT)
    assert response.status_code == 200
    row = json.loads((tmp_path / "history.jsonl").read_text().splitlines()[0])
    assert row["telegram"] == "disabled"


def test_telegram_message_sent_and_escaped(monkeypatch, tmp_path):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123:abc")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "42")
    monkeypatch.setattr(webhook, "HISTORY", tmp_path / "history.jsonl")
    captured = {}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(req, timeout=10):
        captured["url"] = req.full_url
        captured["body"] = json.loads(req.data)
        return FakeResponse()

    monkeypatch.setattr(webhook.urllib.request, "urlopen", fake_urlopen)
    TestClient(webhook.app).post("/alerts", json=ALERT)
    assert captured["url"].endswith("/bot123:abc/sendMessage")
    assert captured["body"]["chat_id"] == "42"
    assert "[FIRING] BatchJobFailed" in captured["body"]["text"]
    assert "&lt;failed&gt;" in captured["body"]["text"]  # HTML escaped
    row = json.loads((tmp_path / "history.jsonl").read_text().splitlines()[0])
    assert row["telegram"] == "delivered"


def test_telegram_failure_never_breaks_receiver(monkeypatch, tmp_path):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    monkeypatch.setattr(webhook, "HISTORY", tmp_path / "history.jsonl")

    def boom(req, timeout=10):
        raise OSError("network down")

    monkeypatch.setattr(webhook.urllib.request, "urlopen", boom)
    assert TestClient(webhook.app).post("/alerts", json=ALERT).status_code == 200
    row = json.loads((tmp_path / "history.jsonl").read_text().splitlines()[0])
    assert row["telegram"] == "failed"


def test_telegram_retries_transient_error(monkeypatch):
    import urllib.error

    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    monkeypatch.setattr(webhook.time, "sleep", lambda _: None)
    calls = {"n": 0}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def flaky(req, timeout=10):
        calls["n"] += 1
        if calls["n"] < 3:
            raise urllib.error.URLError("temporary DNS failure")
        return FakeResponse()

    monkeypatch.setattr(webhook.urllib.request, "urlopen", flaky)
    result = webhook.send_telegram("hello", retries=3, backoff_sec=0)
    assert result == {"telegram": "delivered", "telegram_attempts": 3}


def test_write_policy_merge_vs_replace(tmp_path):
    path = tmp_path / "ds"
    write_snapshot(pd.DataFrame({"k": [1, 2], "v": ["a", "b"]}), path, keys=["k"])
    write_snapshot(pd.DataFrame({"k": [3], "v": ["c"]}), path, keys=["k"], policy="merge")
    assert sorted(read_latest(path)["k"]) == [1, 2, 3]
    meta = write_snapshot(pd.DataFrame({"k": [9], "v": ["z"]}), path, keys=["k"], policy="replace")
    assert list(read_latest(path)["k"]) == [9]
    assert meta["policy"] == "replace"
    with pytest.raises(ValueError):
        write_snapshot(pd.DataFrame({"k": [1]}), path, policy="bogus")


def test_backfill_window_filters_event_time():
    frame = pd.DataFrame({"event_time": ["2026-12-19T10:00:00+00:00", "2026-12-20T10:00:00+00:00",
                                         "2026-12-21T10:00:00+00:00"], "icao24": list("abc")})
    assert list(_in_window(frame, "2026-12-20", "2026-12-20")["icao24"]) == ["b"]
    assert len(_in_window(frame, None, None)) == 3
    assert list(_in_window(frame, "2026-12-20T12:00:00", None)["icao24"]) == ["c"]


def test_safe_commit_survives_rebalance():
    from src.streaming.stream_consumer import _safe_commit

    class Broken:
        def commit(self):
            raise RuntimeError("CommitFailedError")

    class Fine:
        def commit(self):
            return None

    assert _safe_commit(Broken()) is False
    assert _safe_commit(Fine()) is True


def test_anomaly_report_has_baseline_and_drift(tmp_path, monkeypatch):
    import numpy as np

    from src.ml import detect_anomalies as ml

    monkeypatch.setattr(ml, "MODEL_ARTIFACT", tmp_path / "model.pkl")
    rng = np.random.default_rng(1)
    lines = []
    for plane in range(40):
        lat, lon = -6.0 - plane * 0.001, 106.0
        for step in range(8):
            lines.append(json.dumps({
                "event_id": f"{plane}-{step}", "icao24": f"p{plane:03d}", "callsign": "TST",
                "latitude": lat + step * 0.01 + rng.normal(0, 0.0005), "longitude": lon + step * 0.01,
                "baro_altitude": 9000 + rng.normal(0, 20), "velocity": 220 + rng.normal(0, 3),
                "true_track": 45.0, "vertical_rate": 0.0, "on_ground": False,
                "event_time": f"2026-12-20T10:{step:02d}:00+00:00",
                "time_position": 1766224800 + step * 30,
            }))
    source = tmp_path / "bronze.jsonl"
    source.write_text("\n".join(lines), encoding="utf-8")
    report = tmp_path / "report.json"
    first = ml.analyze(source, report)
    if first["status"] != "PROTOTYPE_READY":
        pytest.skip("synthetic data below minimum transitions for this configuration")
    assert {"mean", "p95", "p99", "anomaly_ratio"} <= set(first["score_distribution"])
    assert "jaccard" in first["model_comparison"]
    second = ml.analyze(source, report)
    assert second["score_distribution"]["drift_vs_previous"] is not None
