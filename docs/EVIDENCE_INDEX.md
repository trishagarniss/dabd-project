# Indeks Bukti F-01 – F-20

Semua path relatif terhadap `dabd-project/`. Status "TERBUKTI" berarti file/output
tersedia dan sudah dijalankan pada 2026-11-21; lihat `docs/DEMO_SCRIPT.md` untuk cara mengulang.

| ID | Status | Bukti utama |
|---|---|---|
| F-01 | TERBUKTI | `docker-compose.yml` (11 service terdefinisi, 10 berjalan; `node-exporter` opsional lewat profile `host-metrics`; network, resource limit, restart), `Dockerfile`, `config/init_db.sql`, `evidence/docker_compose_validate.txt` |
| F-02 | TERBUKTI | `src/batch/scheduler.py`, OpenSky snapshot/history jobs, `evidence/jobs/`, `data/bronze/` |
| F-03 | TERBUKTI | `src/batch/transform.py` (`--policy`, `--backfill-*`, `--retry`), `src/common/storage.py` (upsert `version=*`), `docs/RUNBOOK.md#replay--backfill` |
| F-04 | TERBUKTI | `src/streaming/stream_producer.py`, `data/bronze/flight_events_raw.jsonl` (event OpenSky asli), `evidence/metrics/job_*.jsonl` |
| F-05 | TERBUKTI | `src/streaming/stream_consumer.py` (`is_late`, dedup SQLite), `data/state/dedup.sqlite3`, `evidence/replay_first_run.json`, `evidence/replay_second_run_idempotent.json` |
| F-06 | TERBUKTI | `data/bronze/`, `data/silver/`, `data/gold/`, `data/lineage/catalog.json`, `docs/adr/ADR-003.md` |
| F-07 | TERBUKTI | `src/common/storage.py`, `data/gold/*.parquet`, `data/gold/*.snapshot.json`, `config/init_db.sql` |
| F-08 | TERBUKTI | `config/quality_rules.json`, `src/common/quality.py`, `evidence/quality/quality_report_*.json`, `data/silver/dlq_events.parquet` |
| F-09 | TERBUKTI | `data/lineage/catalog.json`, `data/lineage/lineage.jsonl`, `data/lineage/runs/*.json`, `src/common/lineage.py`, `GET /api/v1/lineage/runs` |
| F-10 | TERBUKTI | `config/serving_queries.sql` (10 query), `src/serving/api.py` (15 endpoint), `tests/unit/test_api.py` |
| F-11 | DIIMPLEMENTASIKAN, EVALUASI TERBATAS | `src/ml/detect_anomalies.py`, `data/gold/opensky_anomaly_report.json`, `data/gold/opensky_isolation_forest.pkl`; evaluasi berlabel menunggu label insiden tervalidasi |
| F-12 | DIIMPLEMENTASIKAN | `POST /api/v1/ml/anomaly-inference` dengan RBAC operator, validasi input/cakupan, skor dan metadata versi model/dataset |
| F-13 | TERBUKTI | `web-dashboard/src/App.jsx` (Tailwind + ikon lucide, header/main/footer, 4 KPI, 3 filter, refresh 15s, insight strip, tab ML, peta Leaflet live ADS-B dengan semua ikon pesawat aktif (batas API 20.000) berputar mengikuti `true_track_deg`; 9.025 pada uji cakupan global, dirender via canvas agar ribuan marker tidak membeku), `web-dashboard/dist/`, `evidence/reconciliation.json` (2 rentang), `config/serving_queries.sql#Q10` |
| F-14 | TERBUKTI | `src/common/metrics.py`, `src/common/logging_utils.py`, `logs/structured.jsonl`, `logs/audit.jsonl`, `evidence/metrics/*.jsonl`, `GET /api/v1/metrics` |
| F-15 | TERBUKTI | `monitoring/prometheus/alert_rules.yml`, `monitoring/alertmanager/alertmanager.yml`, `scripts/test_alerts.py`, `evidence/alerts/alert_timeline.json`, `evidence/alerts/alert_history.jsonl`, `monitoring/grafana/dashboards/sky-pulse-operations.json` |
| F-16 | TERBUKTI | `docs/SECURITY.md`, `.env.example`, `.gitignore`, `config/init_db.sql` (3 role), `logs/audit.jsonl`, uji 401/403 `tests/unit/test_api.py`, CORS dibatasi ke origin dashboard lokal |
| F-17 | TERBUKTI | `scripts/backup.py` (auto-prune `--keep 1`), `scripts/restore.py`, `evidence/backup_manifest_latest.json` (238 file), `evidence/restore_dry_run.json`, `evidence/restore_full_run.json`, `docs/RUNBOOK.md` |
| F-18 | TERBUKTI | `tests/unit/`, `tests/integration/`, `pytest.ini`, `evidence/test_output.txt` (**33 passed, coverage 61%**, termasuk tes Telegram/policy/backfill/baseline ML), `evidence/coverage.json`, `evidence/coverage_html/index.html` |
| F-19 | TERBUKTI | `scripts/profile_pipeline.py`, `docs/PROFILING.md`, `evidence/profiling/raw_metrics.csv`, `evidence/profiling/summary.json`, `evidence/profiling/profile_run.txt` |
| F-20 | DIIMPLEMENTASIKAN | `docs/DEMO_SCRIPT.md`, `docs/Laporan_Proyek_SkyPulse.docx`, dokumen ini |

## Catatan integritas
- Model aktif memakai transisi state OpenSky Indonesia dan menyimpan versi artefak serta fingerprint dataset.
- Semua metrik/uji pipeline dijalankan pada lingkungan lokal.
- Angka historis pada evidence terdahulu perlu dibaca bersama tanggal eksekusinya; hasil model terbaru ada pada laporan Gold.
