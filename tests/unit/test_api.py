"""Serving-layer tests: 10+ endpoints, RBAC, audit, inference (F-10, F-12, F-16)."""
from __future__ import annotations

from fastapi.testclient import TestClient
import pytest

from src.serving.api import app

VIEWER = {"x-api-key": "demo-viewer-key"}
OPERATOR = {"x-api-key": "demo-operator-key"}

GET_ENDPOINTS = [
    "/api/v1/health",
    "/api/v1/flights/active?limit=2",
    "/api/v1/airports/{code}",
    "/api/v1/marts/airspace-density",
    "/api/v1/marts/airport-dimension?limit=2",
    "/api/v1/flights/by-date?date=2026-12-19&limit=2",
    "/api/v1/flights/date-range?start=2026-12-19&end=2026-12-19&limit=2",
    "/api/v1/quality/report",
    "/api/v1/lineage/runs",
    "/api/v1/ml/anomalies",
    "/api/v1/ml/experiments",
    "/api/v1/ml/overview",
    "/api/v1/metrics",
]

ANOMALY_INFERENCE = {
    "icao24": "8a061d",
    "callsign": "CTV780",
    "latitude": -6.2,
    "longitude": 106.8,
    "derived_speed_kmh": 720.0,
    "reported_speed_kmh": 700.0,
    "speed_gap_kmh": 20.0,
    "altitude_rate_mps": 2.5,
    "reported_vertical_rate_mps": 3.0,
    "turn_rate_deg_s": 1.2,
}


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def test_at_least_ten_queryable_endpoints(client):
    assert len(GET_ENDPOINTS) >= 10
    paths = {route.path for route in app.routes}
    for endpoint in GET_ENDPOINTS:
        assert endpoint.split("?")[0] in paths
        request_url = endpoint.replace("{code}", "KPBI")
        response = client.get(request_url, headers=VIEWER)
        assert response.status_code == 200, endpoint


def test_date_range_reconciles_with_single_date(client):
    from src.common.config import BRONZE_DIR
    from src.common.storage import read_jsonl

    events = read_jsonl(BRONZE_DIR / "opensky_flights_indonesia.jsonl")
    latest_date = max(str(e.get("service_date_utc")) for e in events if e.get("service_date_utc"))
    single = client.get(f"/api/v1/flights/by-date?date={latest_date}&limit=500", headers=VIEWER).json()
    ranged = client.get(
        f"/api/v1/flights/date-range?start={latest_date}&end={latest_date}&limit=500",
        headers=VIEWER,
    ).json()
    assert single["count"] > 0
    assert ranged["count"] == single["count"]


def test_missing_api_key_is_401(client):
    assert client.get("/api/v1/flights/active").status_code == 401


def test_invalid_api_key_is_401(client):
    response = client.get("/api/v1/flights/active", headers={"x-api-key": "wrong"})
    assert response.status_code == 401


def test_viewer_cannot_invoke_anomaly_inference(client):
    response = client.post("/api/v1/ml/anomaly-inference", json=ANOMALY_INFERENCE, headers=VIEWER)
    assert response.status_code == 403


def test_operator_can_invoke_anomaly_inference(client):
    response = client.post("/api/v1/ml/anomaly-inference", json=ANOMALY_INFERENCE, headers=OPERATOR)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in {"ANOMALY_CANDIDATE", "WITHIN_TYPICAL_RANGE"}
    assert body["icao24"] == ANOMALY_INFERENCE["icao24"]
    assert body["model_version"]
    assert "decision_score" in body


def test_anomaly_inference_rejects_outside_geofence(client):
    bad = {**ANOMALY_INFERENCE, "latitude": 45.0, "longitude": 10.0}
    response = client.post("/api/v1/ml/anomaly-inference", json=bad, headers=OPERATOR)
    assert response.status_code == 422


def test_flight_track_endpoint_returns_path(client, monkeypatch):
    import src.serving.api as api

    monkeypatch.setattr(api, "fetch_opensky_track", lambda icao24, time_seconds=0: {
        "icao24": icao24,
        "callsign": "GIA866  ",
        "startTime": 1700000000,
        "endTime": 1700000300,
        "path": [
            [1700000000, -6.1, 106.7, 1000, 63, False],
            [1700000300, -6.0, 106.9, 1200, 65, False],
        ],
    })
    response = client.get("/api/v1/flights/8a02d5/track", headers=VIEWER)
    assert response.status_code == 200
    body = response.json()
    assert body["available"] is True
    assert body["callsign"] == "GIA866"
    assert len(body["path"]) == 2
    assert body["path"][0]["latitude"] == -6.1
    assert body["path"][0]["longitude"] == 106.7


def test_flight_track_endpoint_handles_missing_track(client, monkeypatch):
    import src.serving.api as api

    monkeypatch.setattr(api, "fetch_opensky_track", lambda icao24, time_seconds=0: None)
    response = client.get("/api/v1/flights/unknown/track", headers=VIEWER)
    assert response.status_code == 200
    body = response.json()
    assert body["available"] is False
    assert body["path"] == []


def test_openapi_documents_all_endpoints(client):
    spec = client.get("/openapi.json").json()
    assert len(spec["paths"]) >= 12


def test_audit_log_records_requests(client):
    from src.common.config import AUDIT_LOG
    from src.common.storage import read_jsonl

    client.get("/api/v1/flights/active", headers=VIEWER)
    rows = read_jsonl(AUDIT_LOG)
    assert rows
    assert any(r.get("endpoint") == "/api/v1/flights/active" for r in rows[-25:])


def test_invalid_date_input_returns_400(client):
    bad_single = client.get("/api/v1/flights/by-date?date=2026-99-99", headers=VIEWER)
    bad_range = client.get("/api/v1/flights/date-range?start=not-a-date&end=2026-12-20", headers=VIEWER)
    assert bad_single.status_code == 400
    assert bad_range.status_code == 400


def test_ml_experiments_endpoint_exposes_holdout_comparison(client):
    resp = client.get("/api/v1/ml/experiments", headers=VIEWER)
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["count"] >= 3
    comp = payload["latest_comparison"]
    assert comp["split"]["strategy"] == "temporal_chronological_80_20_no_leakage"
    assert len(comp["experiments"]) == 3
