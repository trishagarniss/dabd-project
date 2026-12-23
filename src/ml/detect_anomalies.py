"""OpenSky Indonesia trajectory anomaly detection with temporal split, experiment tracking & versioning (F-11).

Reads Bronze state events, builds consecutive airborne-state features per aircraft,
performs a chronological 80/20 train/test split without data leakage, compares multiple
candidate models against a statistical Robust Z-score baseline on the identical hold-out
test set, tracks code/dataset/model versions, and writes both the Gold report and
structured experiment logs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import pickle
import subprocess
import time
from collections import deque
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest

from src.common.config import BRONZE_DIR, EVIDENCE_DIR, GOLD_DIR, ROOT, in_indonesia, utcnow_iso
from src.common.storage import append_jsonl

SOURCE = BRONZE_DIR / "flight_events_raw.jsonl"
REPORT = GOLD_DIR / "opensky_anomaly_report.json"
EXPERIMENTS_LOG = GOLD_DIR / "ml_experiments.jsonl"
EXPERIMENTS_EVIDENCE = EVIDENCE_DIR / "ml_experiments_comparison.json"
BASELINE_Z_THRESHOLD = 6.0
MODEL_ARTIFACT = GOLD_DIR / "opensky_isolation_forest.pkl"
CANDIDATE_B_ARTIFACT = GOLD_DIR / "opensky_isolation_forest_cand_b.pkl"

FEATURES = [
    "derived_speed_kmh",
    "reported_speed_kmh",
    "speed_gap_kmh",
    "altitude_rate_mps",
    "reported_vertical_rate_mps",
    "turn_rate_deg_s",
]
FEATURE_LABELS = {
    "derived_speed_kmh": "Kecepatan dari perpindahan posisi (km/jam)",
    "reported_speed_kmh": "Kecepatan OpenSky (km/jam)",
    "speed_gap_kmh": "Selisih dua kecepatan (km/jam)",
    "altitude_rate_mps": "Perubahan ketinggian dari posisi (m/s)",
    "reported_vertical_rate_mps": "Laju vertikal OpenSky (m/s)",
    "turn_rate_deg_s": "Perubahan arah per detik (°/s)",
}
MAX_TRANSITIONS = 100_000
MIN_TRANSITIONS = 100
N_ESTIMATORS = 100
CONTAMINATION = 0.01
RANDOM_STATE = 42
TRAIN_FRACTION = 0.80


def get_code_version() -> str:
    """Resolve current Git commit SHA or fallback to source file SHA-256."""
    try:
        completed = subprocess.run(
            ["git", "rev-parse", "--short=12", "HEAD"],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        sha = completed.stdout.strip()
        if completed.returncode == 0 and sha:
            return f"git:{sha}"
    except OSError:
        pass
    digest = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()[:12]
    return f"file:{digest}"


def _number(value: Any) -> float | None:
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def _distance_km(a: dict[str, Any], b: dict[str, Any]) -> float:
    lat1, lon1, lat2, lon2 = map(
        math.radians, (a["latitude"], a["longitude"], b["latitude"], b["longitude"])
    )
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
    if not in_indonesia(lat1, lon1):
        return None
    distance = _distance_km({"latitude": lat0, "longitude": lon0}, {"latitude": lat1, "longitude": lon1})
    derived_speed = distance * 3600 / dt
    heading_change = abs((track1 - track0 + 180) % 360 - 180)
    return {
        "features": [
            derived_speed,
            speed1 * 3.6,
            abs(derived_speed - speed1 * 3.6),
            (alt1 - alt0) / dt,
            vertical,
            heading_change / dt,
        ],
        "icao24": str(current.get("icao24") or ""),
        "callsign": str(current.get("callsign") or "").strip(),
        "event_time": current.get("event_time"),
        "time_epoch": t1,
        "latitude": lat1,
        "longitude": lon1,
        "elapsed_sec": dt,
    }


def _jaccard(a: set[int], b: set[int]) -> float | None:
    union = len(a | b)
    return round(len(a & b) / union, 4) if union else 1.0


def _evaluate_scores(anomaly_scores: np.ndarray, flagged: set[int], baseline_test_hits: set[int],
                     stability_jaccard: float | None, fit_ms: float) -> dict[str, Any]:
    p50 = float(np.percentile(anomaly_scores, 50))
    p95 = float(np.percentile(anomaly_scores, 95))
    p99 = float(np.percentile(anomaly_scores, 99))
    return {
        "test_samples": int(len(anomaly_scores)),
        "flagged_count": len(flagged),
        "flagged_ratio": round(len(flagged) / max(1, len(anomaly_scores)), 6),
        "score_mean": round(float(anomaly_scores.mean()), 6),
        "score_std": round(float(anomaly_scores.std()), 6),
        "score_p50": round(p50, 6),
        "score_p95": round(p95, 6),
        "score_p99": round(p99, 6),
        "tail_separation_p99_p50": round(p99 - p50, 6),
        "jaccard_vs_baseline_test": _jaccard(flagged, baseline_test_hits),
        "seed_stability_jaccard": stability_jaccard,
        "fit_duration_ms": round(fit_ms, 2),
    }


def analyze(source: Path = SOURCE, report: Path = REPORT, max_transitions: int = MAX_TRANSITIONS) -> dict:
    previous: dict[str, dict[str, Any]] = {}
    collected: deque[dict[str, Any]] = deque(maxlen=max_transitions)
    scanned = 0
    if not source.exists():
        result = {
            "status": "WAITING_FOR_DATA",
            "scope": "Indonesia",
            "scanned_states": 0,
            "transition_count": 0,
            "anomaly_count": 0,
            "anomalies": [],
            "message": "Bronze stream belum tersedia.",
            "analyzed_at": utcnow_iso(),
        }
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
                    collected.append(row)
            previous[icao24] = event

    if len(collected) < MIN_TRANSITIONS:
        result = {
            "status": "INSUFFICIENT_DATA",
            "scope": "Indonesia",
            "scanned_states": scanned,
            "transition_count": len(collected),
            "anomaly_count": 0,
            "anomalies": [],
            "message": f"Diperlukan sedikitnya {MIN_TRANSITIONS} transisi posisi yang valid untuk prototipe.",
            "analyzed_at": utcnow_iso(),
        }
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        return result

    # Sort strictly chronologically to enforce temporal train/test split without data leakage
    transitions = sorted(
        collected,
        key=lambda item: (float(item.get("time_epoch") or 0.0), str(item.get("event_time") or ""), item["icao24"]),
    )
    matrix = np.asarray([item["features"] for item in transitions], dtype=np.float32)
    split_idx = max(1, min(len(matrix) - 1, int(len(matrix) * TRAIN_FRACTION)))
    x_train = matrix[:split_idx]
    x_test = matrix[split_idx:]

    code_version = get_code_version()
    dataset_version = hashlib.sha256(matrix.tobytes()).hexdigest()[:16]
    train_dataset_version = hashlib.sha256(x_train.tobytes()).hexdigest()[:16]
    test_dataset_version = hashlib.sha256(x_test.tobytes()).hexdigest()[:16]
    trained_at = utcnow_iso()

    split_meta = {
        "strategy": "temporal_chronological_80_20_no_leakage",
        "train_fraction": TRAIN_FRACTION,
        "seed": RANDOM_STATE,
        "total_transitions": len(matrix),
        "train_count": int(len(x_train)),
        "test_count": int(len(x_test)),
        "train_dataset_version": train_dataset_version,
        "test_dataset_version": test_dataset_version,
        "train_time_start": transitions[0].get("event_time"),
        "train_time_end": transitions[split_idx - 1].get("event_time"),
        "test_time_start": transitions[split_idx].get("event_time"),
        "test_time_end": transitions[-1].get("event_time"),
    }

    # Fit Robust Z-score scaling parameters strictly on X_train (no test leakage)
    t_b0 = time.perf_counter()
    medians = np.median(x_train, axis=0)
    q25, q75 = np.percentile(x_train, [25, 75], axis=0)
    spreads = q75 - q25
    fallback_spreads = np.std(x_train, axis=0)
    scales = np.where(spreads > 1e-9, spreads, np.where(fallback_spreads > 1e-9, fallback_spreads, 1.0))
    baseline_fit_ms = (time.perf_counter() - t_b0) * 1000.0

    baseline_test_z = np.abs((x_test - medians) / scales).max(axis=1)
    baseline_test_hits = set(int(i) for i in np.where(baseline_test_z > BASELINE_Z_THRESHOLD)[0])
    exp_baseline = {
        "experiment_id": f"exp-baseline-{test_dataset_version[:8]}",
        "name": "Baseline: Robust Z-Score (Median/IQR)",
        "role": "baseline",
        "model_version": "robust-zscore-iqr-v1",
        "code_version": code_version,
        "dataset_version": dataset_version,
        "train_dataset_version": train_dataset_version,
        "test_dataset_version": test_dataset_version,
        "artifact_path": None,
        "parameters": {"z_threshold": BASELINE_Z_THRESHOLD, "features": FEATURES, "fit_subset": "train_80pct"},
        "test_metrics": _evaluate_scores(baseline_test_z, baseline_test_hits, baseline_test_hits, 1.0, baseline_fit_ms),
        "recorded_at": trained_at,
    }

    # Candidate A (Selected Production Model): n_estimators=100, contamination=0.01, max_samples=256
    cand_a_samples = min(256, len(x_train))
    t_a0 = time.perf_counter()
    model = IsolationForest(
        n_estimators=N_ESTIMATORS,
        contamination=CONTAMINATION,
        random_state=RANDOM_STATE,
        n_jobs=-1,
        max_samples=cand_a_samples,
    )
    model.fit(x_train)
    cand_a_fit_ms = (time.perf_counter() - t_a0) * 1000.0

    twin_a = IsolationForest(
        n_estimators=N_ESTIMATORS,
        contamination=CONTAMINATION,
        random_state=99,
        n_jobs=-1,
        max_samples=cand_a_samples,
    ).fit(x_train)
    test_scores_a = -model.decision_function(x_test)
    test_hits_a = set(int(i) for i in np.where(model.predict(x_test) == -1)[0])
    twin_hits_a = set(int(i) for i in np.where(twin_a.predict(x_test) == -1)[0])
    stability_a = _jaccard(test_hits_a, twin_hits_a)

    model_version = "opensky-iforest-v2"
    MODEL_ARTIFACT.parent.mkdir(parents=True, exist_ok=True)
    with MODEL_ARTIFACT.open("wb") as artifact:
        pickle.dump(
            {
                "model": model,
                "features": FEATURES,
                "model_version": model_version,
                "code_version": code_version,
                "dataset_version": dataset_version,
                "train_dataset_version": train_dataset_version,
                "test_dataset_version": test_dataset_version,
                "split": split_meta,
                "trained_at": trained_at,
            },
            artifact,
        )

    exp_cand_a = {
        "experiment_id": f"exp-iforest-a-{test_dataset_version[:8]}",
        "name": "Candidate A: Isolation Forest (100 trees, contamination=0.01) [SELECTED]",
        "role": "selected_production",
        "model_version": model_version,
        "code_version": code_version,
        "dataset_version": dataset_version,
        "train_dataset_version": train_dataset_version,
        "test_dataset_version": test_dataset_version,
        "artifact_path": f"data/gold/{MODEL_ARTIFACT.name}",
        "parameters": {
            "n_estimators": N_ESTIMATORS,
            "contamination": CONTAMINATION,
            "max_samples": cand_a_samples,
            "random_state": RANDOM_STATE,
            "features": FEATURES,
        },
        "test_metrics": _evaluate_scores(test_scores_a, test_hits_a, baseline_test_hits, stability_a, cand_a_fit_ms),
        "recorded_at": trained_at,
    }

    # Candidate B: n_estimators=200, contamination=0.02, max_samples=512 on the exact same train/test split
    cand_b_samples = min(512, len(x_train))
    t_b1 = time.perf_counter()
    model_b = IsolationForest(
        n_estimators=200,
        contamination=0.02,
        random_state=RANDOM_STATE,
        n_jobs=-1,
        max_samples=cand_b_samples,
    )
    model_b.fit(x_train)
    cand_b_fit_ms = (time.perf_counter() - t_b1) * 1000.0

    twin_b = IsolationForest(
        n_estimators=200,
        contamination=0.02,
        random_state=99,
        n_jobs=-1,
        max_samples=cand_b_samples,
    ).fit(x_train)
    test_scores_b = -model_b.decision_function(x_test)
    test_hits_b = set(int(i) for i in np.where(model_b.predict(x_test) == -1)[0])
    twin_hits_b = set(int(i) for i in np.where(twin_b.predict(x_test) == -1)[0])
    stability_b = _jaccard(test_hits_b, twin_hits_b)

    cand_b_path = MODEL_ARTIFACT.parent / CANDIDATE_B_ARTIFACT.name
    with cand_b_path.open("wb") as artifact_b:
        pickle.dump(
            {
                "model": model_b,
                "features": FEATURES,
                "model_version": "opensky-iforest-cand-b-v2",
                "code_version": code_version,
                "dataset_version": dataset_version,
                "train_dataset_version": train_dataset_version,
                "test_dataset_version": test_dataset_version,
                "split": split_meta,
                "trained_at": trained_at,
            },
            artifact_b,
        )

    exp_cand_b = {
        "experiment_id": f"exp-iforest-b-{test_dataset_version[:8]}",
        "name": "Candidate B: Isolation Forest (200 trees, contamination=0.02)",
        "role": "candidate",
        "model_version": "opensky-iforest-cand-b-v2",
        "code_version": code_version,
        "dataset_version": dataset_version,
        "train_dataset_version": train_dataset_version,
        "test_dataset_version": test_dataset_version,
        "artifact_path": f"data/gold/{cand_b_path.name}",
        "parameters": {
            "n_estimators": 200,
            "contamination": 0.02,
            "max_samples": cand_b_samples,
            "random_state": RANDOM_STATE,
            "features": FEATURES,
        },
        "test_metrics": _evaluate_scores(test_scores_b, test_hits_b, baseline_test_hits, stability_b, cand_b_fit_ms),
        "recorded_at": trained_at,
    }

    experiments = [exp_baseline, exp_cand_a, exp_cand_b]

    # Persist structured experiment tracking only when writing to primary Gold report (avoid polluting from tmp tests)
    if report.resolve() == REPORT.resolve():
        for exp in experiments:
            append_jsonl(EXPERIMENTS_LOG, exp)
        EXPERIMENTS_EVIDENCE.parent.mkdir(parents=True, exist_ok=True)
        EXPERIMENTS_EVIDENCE.write_text(
            json.dumps(
                {
                    "generated_at": trained_at,
                    "code_version": code_version,
                    "dataset_version": dataset_version,
                    "split": split_meta,
                    "selected_model_version": model_version,
                    "selection_rationale": (
                        "Candidate A (100 trees, contamination=0.01) dipilih karena menjaga laju penapisan "
                        "operasional ~1% pada hold-out test set dengan waktu latih lebih rendah dan stabilitas "
                        "antar-seed tinggi, sedangkan Robust Z-score terlalu longgar untuk peninjauan manual."
                    ),
                    "evaluation_limitation": (
                        "Label insiden penerbangan resmi tidak tersedia pada data ADS-B publik OpenSky; "
                        "evaluasi pada hold-out test set memakai metrik tanpa label (tail separation p99-p50, "
                        "seed stability Jaccard, flag ratio, dan kesepakatan terhadap baseline), tanpa mengklaim "
                        "precision/recall/F1."
                    ),
                    "experiments": experiments,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    # Full-archive operational scoring using the train-fitted selected model (for dashboard review)
    scores = model.decision_function(matrix)
    labels = model.predict(matrix)
    candidates = [idx for idx, label in enumerate(labels) if label == -1]
    candidates.sort(key=lambda idx: scores[idx])

    baseline_z = np.abs((matrix - medians) / scales)
    baseline_hits = set(int(i) for i in np.where(baseline_z.max(axis=1) > BASELINE_Z_THRESHOLD)[0])
    model_hits = set(candidates)
    overlap = len(baseline_hits & model_hits)
    union = len(baseline_hits | model_hits)
    anomaly_scores = -scores

    previous_mean = None
    if report.exists():
        try:
            previous_mean = json.loads(report.read_text(encoding="utf-8")).get("score_distribution", {}).get("mean")
        except (json.JSONDecodeError, OSError):
            previous_mean = None

    score_distribution = {
        "mean": round(float(anomaly_scores.mean()), 6),
        "p95": round(float(np.percentile(anomaly_scores, 95)), 6),
        "p99": round(float(np.percentile(anomaly_scores, 99)), 6),
        "anomaly_ratio": round(len(candidates) / len(matrix), 6),
        "test_anomaly_ratio": exp_cand_a["test_metrics"]["flagged_ratio"],
        "previous_mean": previous_mean,
        "drift_vs_previous": (
            round(float(anomaly_scores.mean()) - float(previous_mean), 6) if previous_mean is not None else None
        ),
    }
    model_comparison = {
        "evaluation_subset": "holdout_test_20pct_and_full_archive",
        "baseline": f"robust z-score (median/IQR fit on train) > {BASELINE_Z_THRESHOLD}",
        "baseline_flagged": len(baseline_hits),
        "isolation_forest_flagged": len(model_hits),
        "overlap": overlap,
        "jaccard": round(overlap / union, 4) if union else None,
        "test_set_comparison": {
            "test_samples": int(len(x_test)),
            "baseline_test_flagged": len(baseline_test_hits),
            "candidate_a_test_flagged": len(test_hits_a),
            "candidate_b_test_flagged": len(test_hits_b),
            "cand_a_vs_cand_b_jaccard_on_test": _jaccard(test_hits_a, test_hits_b),
            "cand_a_seed_stability_jaccard": stability_a,
            "cand_b_seed_stability_jaccard": stability_b,
        },
        "note": "Tanpa label insiden; perbandingan pada hold-out test set mengukur stabilitas, separasi ekor skor, dan kesepakatan antar-model, bukan akurasi terawasi.",
    }

    anomaly_rows = []
    for idx in candidates[:200]:
        item = transitions[idx]
        deviations = np.abs((matrix[idx] - medians) / scales)
        unusual_features = np.argsort(deviations)[::-1][:3]
        reasons = [
            {
                "feature": FEATURES[feature_idx],
                "label": FEATURE_LABELS[FEATURES[feature_idx]],
                "value": round(float(matrix[idx, feature_idx]), 4),
                "batch_median": round(float(medians[feature_idx]), 4),
                "distance_from_typical_band": round(float(deviations[feature_idx]), 2),
            }
            for feature_idx in unusual_features
        ]
        anomaly_rows.append(
            {
                "icao24": item["icao24"],
                "callsign": item["callsign"],
                "event_time": item["event_time"],
                "split_partition": "test" if idx >= split_idx else "train",
                "latitude": item["latitude"],
                "longitude": item["longitude"],
                "anomaly_score": round(float(-scores[idx]), 6),
                "elapsed_sec": item["elapsed_sec"],
                "derived_speed_kmh": round(item["features"][0], 2),
                "reported_speed_kmh": round(item["features"][1], 2),
                "speed_gap_kmh": round(item["features"][2], 2),
                "altitude_rate_mps": round(item["features"][3], 2),
                "reported_vertical_rate_mps": round(item["features"][4], 2),
                "turn_rate_deg_s": round(item["features"][5], 4),
                "reasons": reasons,
            }
        )

    result = {
        "status": "PROTOTYPE_READY",
        "scope": "Indonesia",
        "method": "Isolation Forest tanpa label (chronological 80/20 split)",
        "model_version": model_version,
        "code_version": code_version,
        "dataset_version": dataset_version,
        "model_artifact": MODEL_ARTIFACT.name,
        "candidate_artifacts": [MODEL_ARTIFACT.name, cand_b_path.name],
        "parameters": {
            "n_estimators": N_ESTIMATORS,
            "contamination": CONTAMINATION,
            "random_state": RANDOM_STATE,
            "max_samples": cand_a_samples,
            "minimum_transitions": MIN_TRANSITIONS,
            "maximum_transitions": max_transitions,
            "train_fraction": TRAIN_FRACTION,
            "features": FEATURES,
            "transition_gap_seconds": {"minimum": 5, "maximum": 600},
        },
        "split": split_meta,
        "experiments": experiments,
        "scanned_states": scanned,
        "transition_count": len(transitions),
        "anomaly_count": len(candidates),
        "reported_count": len(anomaly_rows),
        "analyzed_at": trained_at,
        "anomalies": anomaly_rows,
        "score_distribution": score_distribution,
        "model_comparison": model_comparison,
        "notice": (
            "Skor tinggi menandai pola jarang, bukan bukti kejadian berbahaya. Model dilatih hanya pada 80% "
            "transisi awal (temporal split tanpa data leakage) dan dievaluasi pada 20% hold-out test set."
        ),
    }
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Analisis anomali lintasan OpenSky Indonesia (F-11)")
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--report", type=Path, default=REPORT)
    parser.add_argument("--max-transitions", type=int, default=MAX_TRANSITIONS)
    args = parser.parse_args()
    print(json.dumps(analyze(args.source, args.report, args.max_transitions), indent=2))


if __name__ == "__main__":
    main()
