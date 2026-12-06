"""
OpenSky Network API Collector & Stream Producer
Menarik data state vector dari OpenSky API dan memformatnya dengan event_id, event_time, & ingest_time.
Sesuai requirement F-04 & F-05:
- event_id unik (hash icao24 + time_position)
- event_time vs ingest_time
"""

import os
import time
import json
import hashlib
import requests
from datetime import datetime, timezone

# URL API OpenSky (endpoint publik untuk live states)
OPENSKY_URL = "https://opensky-network.org/api/states/all"
OPENSKY_TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
OPENSKY_TRACKS_URL = "https://opensky-network.org/api/tracks/all"
OPENSKY_FLIGHTS_URL = "https://opensky-network.org/api/flights"

_TOKEN_CACHE: dict[str, object] = {"access_token": None, "expires_at": 0.0}


def _credentials() -> tuple[str, str]:
    cid = os.getenv("OPENSKY_CLIENT_ID", "").strip()
    csec = os.getenv("OPENSKY_CLIENT_SECRET", "").strip()
    return cid, csec


def _get_access_token(force_refresh: bool = False) -> str | None:
    cid, csec = _credentials()
    if not cid or not csec:
        return None
    now = time.time()
    cached = _TOKEN_CACHE.get("access_token")
    expires_at = float(_TOKEN_CACHE.get("expires_at") or 0)
    if not force_refresh and cached and now < expires_at - 30:
        return str(cached)
    try:
        resp = requests.post(
            OPENSKY_TOKEN_URL,
            data={"grant_type": "client_credentials", "client_id": cid, "client_secret": csec},
            timeout=20,
        )
        resp.raise_for_status()
        payload = resp.json()
        token = payload.get("access_token")
        if not token:
            return None
        _TOKEN_CACHE["access_token"] = token
        _TOKEN_CACHE["expires_at"] = now + float(payload.get("expires_in", 1800))
        return str(token)
    except Exception as exc:
        print(f"[WARN] Gagal mengambil token OpenSky OAuth2: {exc}")
        return None


def _auth_headers(force_refresh: bool = False) -> dict[str, str]:
    headers = {"User-Agent": "SkyPulseAcademic/1.0"}
    token = _get_access_token(force_refresh=force_refresh)
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers

def fetch_opensky_states(bounding_box=None, time_seconds: int | None = None,
                         require_auth: bool = False):
    """
    Fetch state vectors dari OpenSky.
    Optional bounding_box: [lamin, lomin, lamax, lomax]
    Contoh area Indonesia & sekitarnya: [-11.0, 95.0, 6.0, 141.0]
    """
    params = {}
    if time_seconds is not None:
        params["time"] = int(time_seconds)
    if bounding_box:
        params = {
            "lamin": bounding_box[0],
            "lomin": bounding_box[1],
            "lamax": bounding_box[2],
            "lomax": bounding_box[3]
        }
    
    for attempt in range(2):
        headers = _auth_headers(force_refresh=attempt == 1)
        if require_auth and "Authorization" not in headers:
            raise RuntimeError("Historical OpenSky states memerlukan OAuth2 client credentials")
        try:
            response = requests.get(OPENSKY_URL, params=params, headers=headers, timeout=20)
            if response.status_code == 401 and attempt == 0 and "Authorization" in headers:
                continue
            response.raise_for_status()
            return response.json()
        except Exception as e:
            if attempt == 1:
                print(f"[ERROR] Gagal fetch dari OpenSky API: {e}")
                return None
    return None


def fetch_opensky_track(icao24: str, time_seconds: int = 0):
    """Fetch flight track for a specific aircraft. Returns None on failure."""
    if not icao24:
        return None
    params = {"icao24": str(icao24).strip().lower(), "time": int(time_seconds)}
    for attempt in range(2):
        headers = _auth_headers(force_refresh=attempt == 1)
        try:
            response = requests.get(OPENSKY_TRACKS_URL, params=params, headers=headers, timeout=20)
            if response.status_code == 401 and attempt == 0 and "Authorization" in headers:
                continue
            if response.status_code == 404:
                return None
            response.raise_for_status()
            return response.json()
        except Exception as e:
            if attempt == 1:
                print(f"[WARN] Gagal fetch track OpenSky untuk {icao24}: {e}")
                return None
    return None


def fetch_opensky_airport_flights(airport: str, begin: int, end: int, direction: str):
    """Fetch previous-day arrivals/departures for one airport (OAuth2 required)."""
    if direction not in {"arrival", "departure"}:
        raise ValueError("direction harus arrival atau departure")
    if end <= begin or end - begin > 2 * 86400:
        raise ValueError("Rentang waktu harus positif dan maksimal dua hari")
    headers = _auth_headers()
    if "Authorization" not in headers:
        raise RuntimeError("Historical OpenSky flights memerlukan OAuth2 client credentials")
    params = {"airport": str(airport).strip().upper(), "begin": int(begin), "end": int(end)}
    for attempt in range(2):
        if attempt:
            headers = _auth_headers(force_refresh=True)
        try:
            response = requests.get(
                f"{OPENSKY_FLIGHTS_URL}/{direction}", params=params, headers=headers, timeout=30,
            )
            if response.status_code == 401 and attempt == 0:
                continue
            if response.status_code == 404:
                return []
            response.raise_for_status()
            return response.json()
        except Exception as exc:
            if attempt == 1:
                raise RuntimeError(f"Gagal mengambil OpenSky {direction} {airport}: {exc}") from exc
    return []

def parse_state_vector(raw_vector, server_time):
    """
    OpenSky state vector format:
    0: icao24, 1: callsign, 2: origin_country, 3: time_position, 4: last_contact,
    5: longitude, 6: latitude, 7: baro_altitude, 8: on_ground, 9: velocity,
    10: true_track, 11: vertical_rate, 12: sensors, 13: geo_altitude, 14: squawk,
    15: spi, 16: position_source
    """
    icao24 = raw_vector[0]
    time_pos = raw_vector[3] or raw_vector[4] or server_time
    callsign = raw_vector[1].strip() if raw_vector[1] else "UNKNOWN"
    
    # Generate unique event_id (F-04 requirement)
    event_raw_id = f"{icao24}_{time_pos}"
    event_id = hashlib.sha256(event_raw_id.encode('utf-8')).hexdigest()[:16]
    
    ingest_time = datetime.now(timezone.utc).isoformat()
    event_time = datetime.fromtimestamp(time_pos, tz=timezone.utc).isoformat()

    return {
        "event_id": event_id,
        "payload_version": "1.0",
        "icao24": icao24,
        "callsign": callsign,
        "origin_country": raw_vector[2],
        "time_position": raw_vector[3],
        "last_contact": raw_vector[4],
        "longitude": raw_vector[5],
        "latitude": raw_vector[6],
        "baro_altitude": raw_vector[7],
        "on_ground": raw_vector[8],
        "velocity": raw_vector[9],
        "true_track": raw_vector[10],
        "vertical_rate": raw_vector[11],
        "geo_altitude": raw_vector[13],
        "event_time": event_time,
        "ingest_time": ingest_time
    }

if __name__ == "__main__":
    print("[INFO] Menguji koneksi ke OpenSky Network API...")
    # Bounding box Asia Tenggara / Indonesia untuk mengurangi beban data & rate limit
    INDONESIA_BBOX = [-11.0, 95.0, 6.0, 141.0]
    
    data = fetch_opensky_states(bounding_box=INDONESIA_BBOX)
    if data and "states" in data and data["states"]:
        server_time = data.get("time", int(time.time()))
        sample_raw = data["states"][0]
        parsed = parse_state_vector(sample_raw, server_time)
        print(f"[SUCCESS] Berhasil mengambil {len(data['states'])} pesawat di wilayah pantauan!")
        print(f"[SAMPLE EVENT]:\n{json.dumps(parsed, indent=2)}")
    else:
        print("[WARN] Tidak ada data pesawat saat ini atau kena limit.")
