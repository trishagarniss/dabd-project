# SkyPulse — Platform Data Penerbangan

Platform analitik penerbangan Indonesia yang menerima state OpenSky melalui polling
stream, menyimpan event mentah ke Bronze, lalu memproses jalur live dan batch dari
arsip yang sama. Hasilnya disajikan melalui FastAPI dan dashboard React.

> **Cakupan:** stream dan batch ML menggunakan posisi OpenSky yang difilter ke wilayah
> Indonesia. Prototipe ML mendeteksi pola lintasan yang jarang; bukan memprediksi delay.

## Mulai cepat

```bash
# Linux / macOS / Git Bash
cp .env.example .env
docker compose up -d --build

# Windows PowerShell
Copy-Item .env.example .env
docker compose up -d --build
```

Compose menjalankan API, stream, dan scheduler batch. Scheduler langsung membuat batch
pertama dari Bronze, lalu mengulang sesuai `FDP_BATCH_INTERVAL_SEC` (default 24 jam).
Untuk menjalankan batch sekali secara manual:

```bash
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
```

Job batch membaca `data/bronze/flight_events_raw.jsonl`, membentuk transisi state
berturutan, lalu menyimpan ringkasan Isolation Forest ke Gold. Dashboard memuat
ringkasan batch bersama status pesawat live. Snapshot posisi per jam dan ringkasan
arrival/departure bandara adalah arsip OpenSky terpisah.

Alamat layanan:

- Dashboard React: `http://localhost:5173`
- Dokumentasi API: `http://localhost:8000/docs`
- Grafana: `http://localhost:3000`
- Prometheus: `http://localhost:9090`
- Alertmanager: `http://localhost:9093`

Kunci demo: `demo-viewer-key`, `demo-operator-key`, `demo-admin-key`
(kirim lewat header `x-api-key`).

## Arsitektur

```text
                                  ┌──► Redpanda ──► consumer ──► live view
OpenSky ──► producer (poll 30 dtk) ──► Bronze
                                      └──► scheduler batch harian ──► anomaly view
                                                                      │
                                             FastAPI overview ◄──────┘
                                                  │
                                              React UI
```

- **Bronze** menyimpan state mentah Indonesia dari polling stream dan menjadi arsip utama.
- **Speed/live path** mengirim state melalui Redpanda untuk memperbarui pesawat aktif.
- **Batch path** membaca ulang Bronze secara terjadwal, menyusun pasangan state, dan menghitung skor anomali.
- **Serving** menyajikan ringkasan live dan hasil batch berdampingan melalui `/api/v1/ml/overview`.
- **Stream** memakai `event_id` hash, pemisahan `event_time`/`ingest_time`, deduplikasi
  SQLite, toleransi keterlambatan 300 detik, dan Dead Letter Queue (DLQ).
- Polling stream disetel setiap 30 detik; interval aktual bergantung respons dan batas API.
- Batch ML berjalan setiap `FDP_BATCH_INTERVAL_SEC` (default 86.400 detik) dan membaca Bronze, bukan mengambil ulang posisi dari OpenSky.

## Sumber data

| Sumber | Jalur | Isi |
|---|---|---|
| OpenSky `/states/all` | Stream → Bronze | State posisi/kecepatan pesawat yang berada di geofence Indonesia |
| Bronze `flight_events_raw.jsonl` | Batch ML | Transisi posisi berturutan untuk fitur dan deteksi anomali |
| OpenSky `/flights/arrival` dan `/departure` | Batch harian | Ringkasan penerbangan dari bandara utama Indonesia |
| OurAirports | Referensi | Katalog bandara global; bukan sumber histori penerbangan |

## Prototipe ML Indonesia

Batch menggunakan Isolation Forest tanpa label untuk menandai transisi state yang
jarang berdasarkan perubahan kecepatan, ketinggian, dan arah. Hasil disimpan di
`data/gold/opensky_anomaly_report.json` dan ditampilkan di tab **Model** bersama
jumlah pesawat live. Skor adalah kandidat untuk ditinjau, bukan bukti kondisi bahaya.
Ini belum model delay; OpenSky tidak menyediakan label jadwal/aktual delay.
## Endpoint utama

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/v1/health` | Status API dan model |
| GET | `/api/v1/flights/active` | Pesawat yang sedang dilacak |
| GET | `/api/v1/ml/overview` | Ringkasan live + hasil batch Indonesia |
| GET | `/api/v1/ml/anomalies` | Hasil batch deteksi anomali terbaru |
| GET | `/api/v1/flights/date-range` | Data historis berdasarkan rentang tanggal |
| GET | `/api/v1/airports/{code}` | Metadata bandara |

Query SQL siap pakai ada di `config/serving_queries.sql`.

## Struktur repository

```text
.
├── compose.yaml / docker-compose.yml
├── Dockerfile
├── config/                  # inisialisasi DB, aturan kualitas, query serving
├── data/
│   ├── bronze/              # data mentah + metadata asal
│   ├── silver/              # data bersih
│   ├── gold/                # mart analitik + feature store
│   ├── lineage/             # lineage per run
│   └── reference/           # cache master bandara
├── docs/                    # dokumentasi, ADR, runbook
├── evidence/                # bukti kualitas, metrik, eksperimen ML
├── monitoring/              # Prometheus, Grafana, Alertmanager
├── scripts/                 # backup, restore, profiling, demo
├── src/
│   ├── batch/               # batch terjadwal dari Bronze Indonesia
│   ├── streaming/           # producer/consumer OpenSky
│   ├── serving/             # FastAPI
│   ├── ml/                  # deteksi anomali lintasan + model lama
│   └── common/              # config, storage, quality, lineage, metrics
├── tests/                   # unit + integration test
└── web-dashboard/           # React + Vite + Tailwind + Leaflet
```

## Pemetaan Functional Requirement (F-01 – F-20)

| ID | Ringkasan | Bukti utama |
|---|---|---|
| F-01 | Deployment dan isolasi layanan | `docker-compose.yml`, `Dockerfile`, `config/init_db.sql` |
| F-02 | Batch dan penjadwalan Indonesia | `src/batch/scheduler.py`, `src/ml/detect_anomalies.py` |
| F-03 | Batch view dari arsip Bronze | `src/ml/detect_anomalies.py`, `src/common/storage.py` |
| F-04 | Stream processing | `src/streaming/stream_producer.py`, `data/bronze/flight_events_raw.jsonl` |
| F-05 | Event-time, lateness, deduplikasi | `src/streaming/stream_consumer.py`, `data/state/dedup.sqlite3` |
| F-06 | Medallion Bronze/Silver/Gold | `data/bronze`, `data/silver`, `data/gold` |
| F-07 | Parquet dan tabel ACID | `src/common/storage.py`, `config/init_db.sql` |
| F-08 | Quality gate dan DLQ | `config/quality_rules.json`, `src/common/quality.py`, `evidence/quality/` |
| F-09 | Metadata, owner, lineage | `data/lineage/`, `src/common/lineage.py` |
| F-10 | Query SQL dan endpoint | `config/serving_queries.sql`, `src/serving/api.py` |
| F-11 | Batch ML stream Indonesia | `src/ml/detect_anomalies.py`, `data/gold/opensky_anomaly_report.json` |
| F-12 | Serving live + batch | `GET /api/v1/ml/overview`, `web-dashboard/src/App.jsx` |
| F-13 | Dashboard React, peta live, insight, rekonsiliasi | `web-dashboard/src/App.jsx`, `evidence/reconciliation.json` |
| F-14 | Metrics dan structured log | `src/common/metrics.py`, `logging_utils.py`, `logs/` |
| F-15 | 3 alert firing dan resolved | `monitoring/prometheus/alert_rules.yml`, `scripts/test_alerts.py` |
| F-16 | RBAC, secret, audit | `.env.example`, `docs/SECURITY.md`, `logs/audit.jsonl` |
| F-17 | Backup dan restore | `scripts/backup.py`, `scripts/restore.py`, `docs/RUNBOOK.md` |
| F-18 | Pengujian dan reproducibility | `tests/`, `pytest.ini`, `evidence/test_output.txt` |
| F-19 | Profiling dan trade-off | `scripts/profile_pipeline.py`, `docs/PROFILING.md` |
| F-20 | Demo dan laporan | `docs/DEMO_SCRIPT.md`, `docs/EVIDENCE_INDEX.md` |

## Batasan

- Deteksi anomali bersifat prototipe dan belum dievaluasi dengan label insiden.
- Belum ada join data cuaca.
- Data OpenSky bergantung pada ketersediaan API publik dan rate limit.
## Dokumentasi lanjutan

- Indeks bukti: `docs/EVIDENCE_INDEX.md`
- Keputusan arsitektur: `docs/adr/ADR-001.md` – `ADR-005.md`
- Skrip demo: `docs/DEMO_SCRIPT.md`
- Runbook operasi: `docs/RUNBOOK.md`
- Keamanan: `docs/SECURITY.md`



