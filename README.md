# SkyPulse — Platform Data Penerbangan Indonesia

SkyPulse mengolah posisi pesawat OpenSky di wilayah Indonesia melalui dua jalur: stream untuk keadaan terbaru, dan batch terjadwal untuk menghitung ulang deteksi pola lintasan yang jarang dari arsip stream. Hasil live dan batch disajikan melalui FastAPI dan dashboard React.

> **Cakupan aktif:** data posisi OpenSky yang berada di wilayah Indonesia. Deteksi anomali adalah prototipe untuk membantu peninjauan, bukan prediksi delay atau bukti bahaya. Dataset BTS tidak digunakan oleh alur aktif ini.

## Menjalankan lokal

```bash
# Linux / macOS / Git Bash
cp .env.example .env
docker compose up -d --build

# Windows PowerShell
Copy-Item .env.example .env
docker compose up -d --build
```

Perintah tersebut menjalankan stack yang didefinisikan di `docker-compose.yml`. Producer mem-poll OpenSky, menyimpan event mentah ke Bronze, dan mengirimkannya ke Redpanda. Scheduler menghitung batch pertama saat mulai, lalu mengulang setiap `FDP_BATCH_INTERVAL_SEC` (default 86.400 detik).

Jalankan batch sekali secara manual:

```bash
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
```

Alamat lokal:

- Dashboard: `http://localhost:5173`
- API docs: `http://localhost:8000/docs`
- Grafana: `http://localhost:3000`
- Prometheus: `http://localhost:9090`
- Alertmanager: `http://localhost:9093`

Kunci demo viewer/operator/admin dikonfigurasi melalui `.env`; lihat `.env.example`. Jangan gunakan kunci demo untuk deployment publik.

## Alur data aktif

```text
OpenSky /states/all
        │ polling 30 detik; filter wilayah Indonesia
        ▼
 producer ───────► Bronze: flight_events_raw.jsonl
        │                         ├──► Redpanda ─► consumer ─► Silver/live serving
        │                         └──► scheduler batch harian
        │                                      └──► fitur transisi ─► Isolation Forest ─► Gold report
        └──────────────────────────────────────────────────────────────────► API/dashboard
```

- **Stream:** producer mengambil state OpenSky tiap 30 detik (interval permintaan, bukan jaminan waktu respons), menambahkan metadata event, lalu menyimpan raw ke Bronze sebelum publish ke Redpanda.
- **Speed/live path:** consumer memvalidasi, menduplikasi berdasarkan event ID, menangani keterlambatan dan DLQ, lalu menyediakan keadaan pesawat terbaru.
- **Batch path:** scheduler membaca ulang `data/bronze/flight_events_raw.jsonl`, membentuk transisi posisi berurutan per pesawat, dan menulis laporan ke `data/gold/opensky_anomaly_report.json`.
- **Serving:** `/api/v1/ml/overview` menyatukan ringkasan batch dan jumlah pesawat live; dashboard menampilkan hasilnya.
- **Cakupan wilayah:** posisi difilter memakai batas/geofence Indonesia. Data di luar cakupan tidak menjadi data analitik use case ini.

## Data dan model

Sumber utama adalah OpenSky `/states/all`. Snapshot posisi per jam dan riwayat arrival/departure merupakan arsip OpenSky tambahan, bukan sumber training batch anomali. Batch anomali menggunakan arsip stream Bronze, bukan meminta ulang histori dari API.

`src/ml/detect_anomalies.py` membentuk fitur perubahan kecepatan, ketinggian, dan arah lalu memasang Isolation Forest tanpa label. Ia menandai transisi yang jarang untuk ditinjau. Ini **prototipe**: belum ada label insiden untuk mengukur precision/recall, dan skrip saat ini belum membuat split train/test serta perbandingan eksperimen sesuai seluruh kriteria F-11. Karena itu F-11 belum dapat dinyatakan terpenuhi penuh untuk model anomali ini.

Kode/artefak lama untuk BTS dan prediksi delay masih dapat ditemukan di repo (misalnya skrip di `src/batch/` dan `src/ml/train.py`). Itu bukan jalur aktif yang dijelaskan atau digunakan oleh dashboard deteksi anomali Indonesia. Endpoint/artefak legacy tersebut perlu diperlakukan terpisah sampai dihapus atau dipensiunkan secara eksplisit.

## Endpoint utama

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/v1/health` | Status API |
| GET | `/api/v1/flights/active` | Pesawat yang sedang dilacak |
| GET | `/api/v1/ml/overview` | Ringkasan live dan batch Indonesia |
| GET | `/api/v1/ml/anomalies` | Kandidat anomali batch terbaru |
| GET | `/api/v1/flights/date-range` | Data menurut rentang tanggal |
| GET | `/api/v1/airports/{code}` | Metadata bandara |

Daftar query analitik ada di `config/serving_queries.sql`; seluruh route API didefinisikan di `src/serving/api.py`.

## Peta requirement TBP

Peta ini menghubungkan isi requirement PDF dengan implementasi yang ditemukan di repo. Status **parsial** berarti masih ada kriteria PDF yang belum dibuktikan oleh kode/bukti saat ini; daftar ini bukan klaim bahwa semua requirement sudah lulus.

| ID | Requirement PDF | Implementasi/bukti di repo | Status kode saat ini |
|---|---|---|---|
| F-01 | Deployment dan isolasi service | `docker-compose.yml`, `Dockerfile`, `config/init_db.sql` | Ada konfigurasi; uji jalankan ulang lokal dicatat terpisah. |
| F-02 | Batch dan penjadwalan | `src/batch/scheduler.py`, `src/ml/detect_anomalies.py`, `evidence/metrics/scheduler_*.jsonl` | Batch Bronze terjadwal dan mode manual tersedia; bukti idempotensi batch ini perlu dipastikan. |
| F-03 | Transformasi incremental, retry, backfill | `src/batch/transform.py`, `src/common/storage.py`, `docs/RUNBOOK.md` | Parsial: retry/backfill tersedia, tetapi opsi `--policy` belum mengubah perilaku penulisan. |
| F-04 | Stream processing dan replay | `src/streaming/stream_producer.py`, `src/streaming/stream_consumer.py`, Redpanda | Implementasi producer/consumer dan replay tersedia. |
| F-05 | Event-time, lateness, deduplikasi, DLQ | `src/streaming/stream_consumer.py`, `data/state/`, `evidence/replay_*` | Implementasi dan bukti replay tersedia. |
| F-06 | Bronze/Silver/Gold | `data/bronze/`, `data/silver/`, `data/gold/`, `src/common/storage.py` | Layer dan dataset tersedia; sebagian dataset yang ada merupakan artefak legacy di luar cakupan aktif. |
| F-07 | Parquet dan tabel ACID/setara | `src/common/storage.py`, `config/init_db.sql`, `docs/adr/ADR-002.md` | Parquet berversi dan PostgreSQL tersedia; demonstrasi update/schema evolution perlu dirujuk dalam bukti. |
| F-08 | Quality gate dan karantina | `src/common/quality.py`, `config/quality_rules.json`, `evidence/quality/` | Validasi, DLQ, dan status degraded tersedia. |
| F-09 | Metadata, owner, lineage | `src/common/lineage.py`, `data/lineage/` | Parsial: perlu satu run yang menunjukkan lineage lengkap dan cocok Bronze → Silver → Gold untuk alur aktif. |
| F-10 | Query SQL dan API serving | `config/serving_queries.sql`, `src/serving/api.py` | 10 query dan route read-only tersedia; kontrak request/response dan kasus input invalid perlu dibuktikan melalui API docs/test. |
| F-11 | Dataset ML, eksperimen, versioning | `src/ml/detect_anomalies.py`, `data/gold/opensky_anomaly_report.json` | Belum penuh: model anomali aktif belum punya split train/test, metrik evaluasi, dua eksperimen pembanding pada test set sama, serta model/dataset versioning seperti yang diminta. |
| F-12 | Integrasi inference dan keterkaitan prediksi | `src/batch/scheduler.py`, `src/serving/api.py` | Parsial untuk anomali: laporan batch tersedia, tetapi kandidat belum menyimpan seluruh metadata input/model/version/error yang diminta. Endpoint prediksi delay adalah legacy, bukan use case aktif. |
| F-13 | Dashboard untuk keputusan | `web-dashboard/src/App.jsx`, `/api/v1/ml/overview` | Dashboard membaca serving live dan batch; bukti KPI, filter, freshness dan rekonsiliasi sesuai dua rentang perlu dipastikan pada demo. |
| F-14 | Metrics dan structured logs | `src/common/metrics.py`, `src/common/logging_utils.py`, `monitoring/` | Metrik pipeline/log tersedia; metrik CPU/memori/disk host bergantung konfigurasi opsional dan belum termasuk default. |
| F-15 | Tiga alert end-to-end | `monitoring/prometheus/alert_rules.yml`, `scripts/test_alerts.py`, `evidence/alerts/` | Bukti trigger dan resolved untuk tiga alert tersedia. |
| F-16 | Keamanan dan audit | `.env.example`, `docs/SECURITY.md`, `src/serving/api.py`, `logs/audit.jsonl` | Parsial: audit/RBAC ada, tetapi kredensial role database lokal tertulis statis di `config/init_db.sql` dan harus dipindah ke konfigurasi secret. |
| F-17 | Backup dan restore | `scripts/backup.py`, `scripts/restore.py`, `evidence/restore_full_run.json` | Skrip serta bukti restore tersedia. |
| F-18 | Test dan reproducibility | `tests/`, `pytest.ini`, `evidence/test_output.txt` | Bukti tersimpan: 27 test lulus, coverage 55% (hasil bertanggal di file evidence). |
| F-19 | Profiling dan trade-off | `scripts/profile_pipeline.py`, `docs/PROFILING.md`, `evidence/profiling/` | Hasil profiling tersedia; freshness stream pada bukti menggunakan snapshot statis, bukan producer live. |
| F-20 | Demo dan laporan | `docs/DEMO_SCRIPT.md`, `docs/EVIDENCE_INDEX.md` | Skrip demo dan indeks bukti ada; laporan/presentasi masih disusun. |

## Batasan

- Deteksi anomali tidak memakai label resmi dan bukan penentu bahaya.
- Sumber OpenSky publik dapat mengalami keterlambatan, pembatasan akses, atau gangguan.
- Klaim cakupan data aktif adalah wilayah Indonesia; komponen BTS/delay lama yang masih ada di repo tidak termasuk use case ini.

## Dokumentasi

- Indeks bukti: `docs/EVIDENCE_INDEX.md`
- Demo: `docs/DEMO_SCRIPT.md`
- Runbook: `docs/RUNBOOK.md`
- Keamanan: `docs/SECURITY.md`
- ADR: `docs/adr/ADR-001.md` sampai `ADR-005.md`
