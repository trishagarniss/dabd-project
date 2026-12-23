# Narasi Video Demo Lengkap — SkyPulse (11 Kriteria, 20 FR, 5 ADR)

Dokumen ini adalah **skrip narasi lengkap siap baca + panduan visual layar (shot list)** untuk merekam video demo proyek **SkyPulse — Platform Data Penerbangan OpenSky Wilayah Indonesia** (TBP: Advanced Data Platform Engineering).

- **Target durasi per kriteria:** 7–12 menit (memenuhi ketentuan minimal **5–15 menit per kriteria**).
- **Estimasi total durasi video:** ±95–115 menit (dapat direkam per segmen/kriteria lalu digabung).
- **Prinsip rubrik 100% sub-skor:** setiap segmen menampilkan (1) fitur berjalan, (2) *expected result* yang diverifikasi, (3) bukti yang dapat diulang di repo/command, dan (4) batasan/risiko secara jujur.

---

## Ringkasan Pemetaan 11 Kriteria × 20 FR × 5 ADR

| No | Kriteria Penilaian (Skor) | Target Durasi | Functional Requirement (FR) | ADR Terkait |
|---:|---|:---:|---|---|
| 1 | Perancangan Arsitektur Pipeline (5) | 9–10 mnt | **F-01**, **F-19** (konteks resource budget) | **ADR-001 s.d. ADR-005** |
| 2 | Batch Processing (10) | 10–11 mnt | **F-02**, **F-03**, **F-07** (snapshot/upsert) | **ADR-002**, **ADR-003** |
| 3 | Stream Processing (10) | 10–12 mnt | **F-04**, **F-05** | **ADR-001**, **ADR-003** |
| 4 | Integrasi dengan Machine Learning (10) | 10–12 mnt | **F-11**, **F-12** | **ADR-004** |
| 5 | Visualisasi & Dashboard (10) | 8–9 mnt | **F-10**, **F-13** | **ADR-002**, **ADR-004** |
| 6 | Monitoring & Logging (10) | 7–9 mnt | **F-14** | **ADR-005** |
| 7 | Alerting System (10) | 9–11 mnt | **F-15** | **ADR-005** |
| 8 | Keamanan Data (10) | 8–10 mnt | **F-16** | **ADR-005** |
| 9 | Governance Big Data (10) | 8–10 mnt | **F-06**, **F-07** (ACID/schema), **F-08**, **F-09** | **ADR-002**, **ADR-003** |
| 10 | Dokumentasi & Reproducibility (5) | 9–11 mnt | **F-17**, **F-18**, **F-19** (profiling lengkap) | **ADR-002**, **ADR-005** |
| 11 | Completeness (10) | 7–8 mnt | **F-20** (+ benang merah F-01 s.d. F-19) | **ADR-001 s.d. ADR-005** |

---

## Persiapan Teknis Sebelum Mulai Rekam

1. **Nyalakan seluruh stack Docker** dan pastikan sehat:
   ```powershell
   docker compose up -d --build
   docker compose ps --all --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
   ```
2. **Jalankan dashboard React** di terminal terpisah:
   ```powershell
   cd web-dashboard
   npm run dev
   ```
3. **Siapkan tab browser** berikut (berurutan agar perpindahan saat rekam mulus):
   - `http://localhost:5173` — Dashboard SkyPulse
   - `http://localhost:8000/docs` — FastAPI Swagger UI (HTTP)
   - `https://localhost:8443/docs` — FastAPI via Nginx TLS Proxy (HTTPS self-signed)
   - `http://localhost:9001/docs` — Webhook Receiver Swagger UI
   - `http://localhost:9090/targets` — Prometheus Targets
   - `http://localhost:9090/alerts` — Prometheus Alerts
   - `http://localhost:9093` — Alertmanager
   - `http://localhost:3000` — Grafana Operations Dashboard
4. **Siapkan aplikasi:**
   - VS Code (folder `dabd-project` terbuka, font editor 14–16pt agar terbaca jelas di video).
   - Windows PowerShell (posisikan di root `c:\De\Dokumen\DABD\dabd-project`).
   - Aplikasi **Telegram** (untuk menangkap notifikasi `[FIRING]` dan `[RESOLVED]` secara live di Kriteria 7).

---

## Segmen 1 — Perancangan Arsitektur Pipeline (Skor: 5 | Durasi: 9–10 Menit)

- **Indikator Rubrik:** Alur end-to-end dan konsistensi integrasi (4); topologi VM, service boundaries, volume/network (3); trade-off, failure path, ADR (3).
- **FR Tercakup:** **F-01** (Deployment dan isolasi service), sebagian **F-19** (konteks resource budget & trade-off).
- **ADR Tercakup:** **ADR-001, ADR-002, ADR-003, ADR-004, ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–01:30 | Judul / pembuka + `README.md` (bagian ringkasan & diagram alur aktif) | Buka `README.md` di VS Code (Preview mode). Sorot alur OpenSky → producer → Bronze/Redpanda → consumer/scheduler → API/Dashboard. |
| 01:30–03:30 | `docker-compose.yml` + terminal PowerShell | Scroll bagian `services`, `networks`, `volumes`, `deploy.resources.limits`. Lalu jalankan `docker compose ps --all --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"` dan `docker compose config --quiet`. |
| 03:30–05:30 | Isolasi jaringan & volume | Jalankan `docker network ls` dan `docker volume ls \| Select-String "dabd"`. Tunjukkan bind port `127.0.0.1` pada `postgres`, `redpanda`, `prometheus`, `grafana`, `api`, dan port `8443` pada `tls-proxy`. |
| 05:30–08:30 | Penjelasan ringkas **ADR-001 s.d. ADR-005** | Buka folder `docs/adr/` dan klik satu per satu file `ADR-001.md` s.d. `ADR-005.md` sambil menyorot bagian *Keputusan*, *Alternatif*, dan *Dampak/Konsekuensi*. |
| 08:30–10:00 | Bukti validasi deploy & uji restart cepat (F-01) | Tunjukkan hasil live `docker compose config --quiet` dan `docker compose ps --all` bahwa semua service `Up`, serta `fdp-api`, `fdp-postgres`, dan `fdp-redpanda` berstatus `healthy`. |

### Perintah untuk Dijalankan Live
```powershell
docker compose config --quiet; if ($?) { "COMPOSE VALID" }
```
```powershell
docker compose ps --all --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
```
```powershell
docker network ls | Select-String "dabd|backend|frontend"
```
```powershell
docker volume ls | Select-String "dabd|redpanda|postgres|prometheus|grafana|alertmanager|tls"
```

### Narasi Lengkap Siap Baca

> **[00:00 – 01:30 | Pembuka & Use Case]**
> "Halo semuanya. Pada video ini saya akan mendemonstrasikan secara lengkap proyek **SkyPulse**, yaitu platform rekayasa data penerbangan lokal berbasis **OpenSky Network** khusus wilayah udara Indonesia. Video ini disusun mengikuti 11 kriteria penilaian, 20 functional requirement dari F-01 sampai F-20, serta 5 Architecture Decision Record atau ADR.
>
> Kita mulai dari **Kriteria 1: Perancangan Arsitektur Pipeline**, yang mencakup **F-01 (Deployment dan isolasi service)**. Permasalahan yang ingin dipecahkan SkyPulse adalah bagaimana memantau pergerakan pesawat secara *near real-time* di wilayah Indonesia sekaligus mendeteksi pola transisi lintasan yang tidak biasa dari histori yang terkumpul. Satu sumber data nyata, yaitu endpoint `/states/all` dari OpenSky Network, kami alirkan melalui arsitektur *dual-path* atau pola Lambda.
>
> Seperti terlihat pada diagram di `README.md`, `producer` mengambil data setiap 30 detik lalu menyimpannya dulu ke arsip **Bronze** (`flight_events_raw.jsonl`) sebagai *source of truth*. Dari situ, alur bercabang dua: jalur pertama adalah **stream path** melalui **Redpanda** menuju `consumer` untuk menyediakan posisi pesawat terbaru di layer Silver dan Gold; jalur kedua adalah **batch path** di mana `scheduler` membaca ulang arsip Bronze untuk membentuk fitur transisi berurutan dan melatih model **Isolation Forest**. Kedua hasil itu disatukan oleh FastAPI dan disajikan di dashboard React."
>
> **[01:30 – 03:30 | Topologi Container & Resource Budget — F-01]**
> "Seluruh komponen ini berjalan 100% lokal di Docker tanpa *managed cloud platform* sebagai pengganti komponen inti. Di `docker-compose.yml`, layanan dipisah jelas antara unit pemrosesan dan penyimpanan. Ada **13 container aktif**—ditambah `node-exporter` opsional lewat profile `host-metrics` untuk sistem Linux—masing-masing dengan batas CPU dan memori (*resource budget*) agar satu service tidak melumpuhkan mesin host:
> - `fdp-redpanda`: limit 1 CPU, 768 MB RAM.
> - `fdp-postgres`: limit 1 CPU, 512 MB RAM.
> - `fdp-api`: limit 1 CPU, 1 GB RAM.
> - `fdp-producer`, `fdp-consumer`, `fdp-scheduler`: masing-masing 0.5 CPU, 512 MB RAM.
> - `fdp-opensky-history` dan `fdp-opensky-snapshots`: masing-masing 0.25 CPU, 256 MB RAM untuk arsip tambahan.
> - Stack observability: `fdp-prometheus` (512 MB), `fdp-alertmanager` (256 MB), `fdp-grafana` (512 MB), `fdp-webhook`.
> - Dan `fdp-tls-proxy` berbasis Nginx (128 MB) sebagai pintu HTTPS di port `8443`.
>
> Saat kita jalankan `docker compose ps`, terlihat seluruh container berstatus `Up`, dan layanan inti (`fdp-api`, `fdp-postgres`, `fdp-redpanda`) berstatus **`healthy`** berkat healthcheck otomatis dan pengaturan `depends_on: condition: service_healthy`."
>
> **[03:30 – 05:30 | Network Isolation, Persistent Volumes, Failure Path]**
> "Untuk isolasi jaringan (*service boundaries*), kami membagi network Docker menjadi dua bridge: `backend` dan `frontend`. Layanan sensitif seperti `redpanda` dan `postgres` hanya terhubung ke `backend`, sementara Grafana hanya di `frontend`. Di sisi host, hampir seluruh port—`5432`, `19092`, `8000`, `9090`, `9093`, `9001`, `3000`—hanya di-bind ke `127.0.0.1`, bukan `0.0.0.0`, sehingga tidak terbuka ke jaringan luar.
>
> Untuk persistensi data agar tidak hilang saat container di-restart, data disimpan di **named volumes** (`redpanda-data`, `postgres-data`, `prometheus-data`, `alertmanager-data`, `grafana-data`, `tls-certs`) serta **bind mount** folder `./data`, `./evidence`, `./logs`, dan `./config`. Jalur kegagalan atau *failure path* juga sudah dirancang: jika OpenSky melambat, consumer tetap melayani state terakhir; jika consumer berhenti, pesan mengantre di Redpanda dan offset aman; jika batch gagal, metrik menaikkan status `FAILED` ke Alertmanager."
>
> **[05:30 – 08:30 | Walkthrough 5 ADR]**
> "Setiap keputusan arsitektur besar kami rekam dalam lima ADR di `docs/adr/`:
> 1. **ADR-001 (Broker Stream):** Kami memilih **Redpanda** dibanding Kafka+Zookeeper atau Confluent Cloud karena kompatibel penuh dengan API Kafka, lebih ringan untuk satu VM lokal (cukup 768 MB), tidak membutuhkan Zookeeper, dan mendukung `acks=all`, `retries=3`, serta partition key `icao24`.
> 2. **ADR-002 (Storage & Table Format):** Kami mengombinasikan **Parquet berversi snapshot** (dengan checksum SHA-256 dan retensi `FDP_MAX_SNAPSHOT_VERSIONS=5`) untuk pemindaian analitik yang cepat, bersama **PostgreSQL 15 ACID** (schema `bronze`, `silver`, `gold`, `ops`) untuk serving, audit, dan transaksi. *Trade-off*-nya adalah kami harus menjaga keduanya sinkron melalui runbook dan backup berbasis manifest.
> 3. **ADR-003 (Dual-Path dari Arsip OpenSky):** Kami memilih satu arsip Bronze sebagai fondasi jalur stream dan batch sekaligus. Keuntungannya, batch dapat melakukan *recompute* dan replay kapan pun tanpa membebani API eksternal, meski konsekuensinya hasil analitik dipengaruhi cakupan sensor dan batas geofence Indonesia.
> 4. **ADR-004 (Deteksi Anomali ML):** Karena belum ada label insiden penerbangan resmi yang tervalidasi, kami memutuskan memakai **Isolation Forest tanpa label** pada 6 fitur transisi kinematika, lengkap dengan endpoint inferensi operator. Kami secara eksplisit menyatakan bahwa *precision*, *recall*, dan *F1* belum bisa diklaim sampai tersedia *ground truth*.
> 5. **ADR-005 (Keamanan & Observability Lokal):** Kami menerapkan RBAC 3 peran (`viewer < operator < admin`) berbasis `X-API-Key` dari `.env`, audit JSONL, serta stack Prometheus + Alertmanager + Grafana + Webhook Receiver ke Telegram. Untuk `node-exporter`, kami jadikan profile opsional karena Docker Desktop di Windows tidak mengizinkan *bind mount* root `/` dengan `rslave`."
>
> **[08:30 – 10:00 | Penutup Segmen 1]**
> "Dengan validasi `docker compose config` yang sukses dan seluruh status container sehat di `docker compose ps`, Kriteria 1 dan F-01 terpenuhi lengkap. Sekarang kita lanjut ke Kriteria 2: **Batch Processing**."

### Output Wajib Terlihat di Layar
- `COMPOSE VALID` dan tabel 13 container `Up` (`healthy` pada `fdp-api`, `fdp-postgres`, `fdp-redpanda`).
- Isi `docs/adr/ADR-001.md` s.d. `ADR-005.md`.
- Bukti named volumes & binding `127.0.0.1`.

---

## Segmen 2 — Batch Processing (Skor: 10 | Durasi: 10–11 Menit)

- **Indikator Rubrik:** Batch ingestion + transform terjadwal (4); retry, idempotent rerun, backfill (3); correctness test dan run metadata (3).
- **FR Tercakup:** **F-02** (Pemrosesan batch dan penjadwalan), **F-03** (Transformasi incremental, retry, dan backfill), sebagian **F-07** (snapshot Parquet berversi & upsert).
- **ADR Tercakup:** **ADR-002**, **ADR-003**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:00 | Kode `src/batch/scheduler.py` | Tunjukkan alur `run_once()`, interval `FDP_BATCH_INTERVAL_SEC`, penggunaan `measure_job`, dan pemanggilan `analyze()` dari `src.ml.detect_anomalies`. |
| 02:00–04:00 | Eksekusi manual batch terjadwal (F-02) | Jalankan `run_once()` di container `fdp-scheduler`. Tunjukkan output `status`, `scanned_states`, `transition_count`, `anomaly_count`. |
| 04:00–06:00 | Uji Idempotensi Rerun (F-02) | Jalankan `run_once()` kedua kali pada arsip yang sama → bandingkan angka `transition_count`, `anomaly_count`, serta cek `dataset_version` di `opensky_anomaly_report.json`. |
| 06:00–08:30 | Kode `src/batch/transform.py` & `src/common/storage.py` (F-03, F-07) | Sorot opsi `--policy merge|replace`, `--backfill-start`, `--backfill-end`, `--retry`, serta penulisan `version=<timestamp>` dan `*.snapshot.json` dengan `sha256`. |
| 08:30–10:30 | Metadata run + correctness unit test | Tunjukkan baris terakhir `data/lineage/lineage.jsonl`, folder `data/gold/opensky_anomaly_report.json`, dan jalankan `pytest` untuk policy & backfill. |

### Perintah untuk Dijalankan Live

1. Jalankan batch sekali secara manual (run 1)
```powershell
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
```
2. Jalankan ulang pada data yang sama untuk bukti idempotensi (run 2) & cek dataset_version
```powershell
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
(Get-Content data\gold\opensky_anomaly_report.json -Raw | ConvertFrom-Json) | Select-Object status, dataset_version, model_version, transition_count, anomaly_count
```

3. Lihat snapshot JSON pada layer Gold (contoh versi & sha256)
```powershell
Get-Content data\gold\airport_dimension.snapshot.json
```

4. Lihat metadata run & lineage terbaru
```powershell
Get-Content data\lineage\lineage.jsonl -Tail 2
```

5. Jalankan correctness test policy merge/replace & backfill idempoten dari Bronze
```powershell
.venv\Scripts\python.exe -m pytest -v -p no:cacheprovider tests/unit/test_improvements.py -k "policy or backfill"
```

6. Tampilkan bukti verifikasi backfill & policy terbaru
```powershell
Get-Content evidence\backfill_policy_verification.json
```

7. Tunjukkan argumen CLI transform.py (retry, policy, backfill)
```powershell
.venv\Scripts\python.exe -m src.batch.transform --help
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:00 | Konsep Batch & Penjadwalan — F-02]**
> "Masuk ke **Kriteria 2: Batch Processing**, yang memenuhi **F-02 (Pemrosesan batch dan penjadwalan)** dan **F-03 (Transformasi incremental, retry, dan backfill)**. Di SkyPulse, selain dua job arsip OpenSky tambahan (`fdp-opensky-history` harian dan `fdp-opensky-snapshots` per jam), inti batch processing kami dijalankan oleh container `fdp-scheduler`.
>
> Seperti terlihat di `src/batch/scheduler.py`, scheduler ini langsung menjalankan satu siklus batch saat container pertama kali hidup, lalu mengulang secara berkala sesuai variabel lingkungan `FDP_BATCH_INTERVAL_SEC`—default-nya 86.400 detik atau 1 kali sehari. Selain mode terjadwal, kami juga menyediakan eksekusi manual. Setiap eksekusi dibungkus dalam *context manager* `measure_job`, sehingga status (`SUCCESS` atau `FAILED`), durasi eksekusi, dan jumlah baris otomatis tercatat sebagai metrik Prometheus dan log JSON."
>
> **[02:00 – 06:00 | Demo Live run_once() & Bukti Idempotensi]**
> "Mari kita jalankan `run_once()` secara manual langsung di dalam container `fdp-scheduler`. Fungsi ini membaca ulang arsip Bronze `data/bronze/flight_events_raw.jsonl`, memfilter posisi khusus wilayah Indonesia, menyusun transisi berurutan per pesawat (`icao24`), lalu menjalankan deteksi anomali Isolation Forest dan menulis laporan Gold ke `data/gold/opensky_anomaly_report.json`.
>
> Perhatikan output `run_once()`: status `PROTOTYPE_READY`, lengkap dengan `scanned_states`, `transition_count`, dan `anomaly_count`, serta `dataset_version` berupa fingerprint SHA-256 yang tercatat di `opensky_anomaly_report.json`. Sekarang, bagaimana jika batch ini dijalankan dua kali berturut-turut terhadap snapshot data yang sama? Kita jalankan lagi `run_once()`. Terlihat hasilnya **konsisten secara semantik dan tidak menghasilkan duplikasi record**—jumlah transisi dan anomali tetap stabil dan terikat pada `dataset_version` yang sama. Inilah yang membuktikan sifat **idempotent rerun** pada batch pipeline."
>
> **[06:00 – 08:30 | Transformasi Incremental, Merge/Replace, Retry, Backfill — F-03 & F-07]**
> "Selanjutnya kita lihat lapisan transformasi terstruktur di `src/batch/transform.py`. Saat saya jalankan `--help`, terlihat CLI menyediakan kontrol operasional lengkap:
> - `--policy merge` atau `--policy replace`: pada mode `merge`, baris baru di-*upsert* berdasarkan *business key* sehingga perubahan dari sumber di-merge dengan benar. Pada mode `replace`, snapshot baru menggantikan dataset aktif sambil tetap menyimpan arsip versi sebelumnya.
> - `--backfill-start` dan `--backfill-end`: memungkinkan kita menjalankan ulang transformasi hanya pada jendela *event_time* tertentu tanpa merusak rentang waktu lainnya. Bahkan pada revisi terbaru, `_load_flights_window()` dilengkapi **fallback langsung ke arsip Bronze JSONL** (`flight_events_raw.jsonl`), lengkap dengan validasi quality gate, filter geofence Indonesia, dan deduplikasi `event_id`.
> - `--retry`: mekanisme *retry* otomatis jika terjadi kegagalan sementara pada proses baca/tulis.
>
> Di balik layar, `src/common/storage.py` menerapkan keputusan **ADR-002**: setiap dataset ditulis ke Parquet di dalam folder berversi `version=<timestamp>`, file `*.parquet` aktif, dan metadata `*.snapshot.json`. Mari kita tampilkan `data/gold/airport_dimension.snapshot.json`—di dalamnya tercatat `row_count`, `sha256`, daftar kolom, dan `keys`."
>
> **[08:30 – 10:30 | Run Metadata & Correctness Tests]**
> "Semua jejak eksekusi juga langsung masuk ke metadata lineage. Saat kita baca baris terakhir `data/lineage/lineage.jsonl`, terlihat `run_id`, input dataset, output dataset, timestamp, dan checksum.
>
> Terakhir, untuk membuktikan bahwa logika `merge` vs `replace`, filter jendela *backfill* dari arsip Bronze, dan *retry* benar-benar bekerja dan idempoten, mari kita jalankan *unit test* di `tests/unit/test_improvements.py`—termasuk tes `test_transform_backfill_from_bronze_is_idempotent_and_retries` yang membuktikan **`content_sha256` tetap identik** saat backfill dijalankan dua kali. Hasil verifikasinya juga terekam di `evidence/backfill_policy_verification.json`. Dan jika ada kegagalan di tengah batch, `measure_job` akan mencatat status `FAILED` yang terhubung langsung ke alert `BatchJobFailed` yang akan kita lihat di Kriteria 7."

### Output Wajib Terlihat di Layar
- Dua kali output `run_once()` yang konsisten.
- `src.batch.transform --help` menampilkan `--policy`, `--backfill-start`, `--backfill-end`, `--retry`.
- Isi `airport_dimension.snapshot.json` dan `lineage.jsonl`.
- Hasil `pytest` hijau (`PASSED`) untuk test `policy` dan `backfill`.

---

## Segmen 3 — Stream Processing (Skor: 10 | Durasi: 10–12 Menit)

- **Indikator Rubrik:** Broker/consumer end-to-end dan offsets (5); event-time, lateness/window (4); dedup/replay/fault recovery (4); throughput dan lag/freshness (2).
- **FR Tercakup:** **F-04** (Stream Processing), **F-05** (Event-time, data terlambat, dan deduplikasi).
- **ADR Tercakup:** **ADR-001**, **ADR-003**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:00 | Kode `src/streaming/stream_producer.py` | Sorot `event_id`, `event_time`, `ingest_time`, `payload_version`, partition key `icao24`, `acks=all`, penulisan Bronze sebelum publish ke topik `flight-raw-stream`. |
| 02:00–04:00 | Log live producer & consumer + cek topik Redpanda | Jalankan `docker logs --tail 8 fdp-producer`, `docker logs --tail 10 fdp-consumer`, dan `rpk topic list` di dalam `fdp-redpanda`. |
| 04:00–06:30 | Kode `src/streaming/stream_consumer.py` (F-05) | Sorot pemisahan `event_time` vs `processing_time`, fungsi `is_late` (allowed lateness/watermark), deduplikasi SQLite (`data/state/dedup.sqlite3`), routing event invalid/late ke **DLQ** (`silver.dlq_events`), dan `_safe_commit`. |
| 06:30–08:30 | Offset, DLQ, dan metrik lag/freshness live | Tunjukkan isi `data/state/consumer_offsets.json`, hitung baris `dedup.sqlite3` / `dlq_events.jsonl`, dan scrape metrik `fdp_stream_lag_seconds` serta `fdp_ingest_freshness_seconds` dari `fdp-consumer:9001/metrics`. |
| 08:30–11:00 | Bukti replay idempoten & integration test | Jalankan replay arsip Bronze (`--replay-bronze`) dua kali berturut-turut untuk melihat event terdeteksi `DUPLICATE`, lalu jalankan `pytest tests/integration/test_backfill_recovery.py`. |

### Perintah untuk Dijalankan Live

1. Cek aktivitas producer & consumer (tanpa CommitFailedError)
```powershell
docker logs --tail 8 fdp-producer
```
```powershell
docker logs --tail 12 fdp-consumer
```

2. Cek topik Redpanda
```powershell
docker exec fdp-redpanda rpk topic list
```

3. Cek offset consumer yang tersimpan
```powershell
Get-Content data\state\consumer_offsets.json
```

4. Cek metrik lag, freshness, dan throughput langsung dari consumer
```powershell
docker exec fdp-consumer python -c "import urllib.request; print('\n'.join(l for l in urllib.request.urlopen('http://localhost:9001/metrics').read().decode().splitlines() if any(k in l for k in ['fdp_stream_lag','fdp_ingest_freshness','fdp_stream_events'])))"
```

5. Uji replay dari arsip Bronze 2x berturut-turut (idempotensi & dedup SQLite)
```powershell
docker compose exec consumer python -m src.streaming.stream_consumer --replay-bronze data/bronze/flight_events_raw.jsonl --max-messages 200
```
```powershell
docker compose exec consumer python -m src.streaming.stream_consumer --replay-bronze data/bronze/flight_events_raw.jsonl --max-messages 200
```

6. Jalankan integration test replay & karantina late event
```powershell
.venv\Scripts\python.exe -m pytest -v -p no:cacheprovider tests/integration/test_backfill_recovery.py
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:00 | Arsitektur Producer → Redpanda — F-04 & ADR-001]**
> "Sekarang kita masuk ke **Kriteria 3: Stream Processing**, yang mencakup **F-04** dan **F-05** serta merealisasikan **ADR-001**. Di `src/streaming/stream_producer.py`, setiap 30 detik producer memanggil endpoint `/states/all` OpenSky dan memfilter posisi pesawat di dalam batas wilayah Indonesia.
>
> Setiap pesan stream dibentuk dengan kontrak event yang lengkap: `event_id` unik, `event_time` dari timestamp posisi sensor OpenSky, `ingest_time` saat data masuk platform, dan `payload_version`. Sesuai ADR-001, producer menggunakan **Redpanda** dengan konfigurasi `acks=all`, `retries=3`, dan **partition key = `icao24`** sehingga urutan posisi dari satu pesawat yang sama selalu masuk ke partisi yang sama. Sebelum publish ke topik `flight-raw-stream`, producer menulis event mentah terlebih dahulu ke `data/bronze/flight_events_raw.jsonl` agar replay tetap bisa dilakukan meski broker bermasalah."
>
> **[02:00 – 04:00 | Live Logs & Topik Redpanda]**
> "Kita cek langsung log `fdp-producer` dan `fdp-consumer`. Producer aktif melakukan polling tanpa trigger manual, dan consumer terus memproses pesan masuk. Saat kita jalankan `rpk topic list` di `fdp-redpanda`, terlihat topik aktif `flight-raw-stream` (sementara event gagal/terlambat langsung dikarantina secara persisten ke `data/silver/dlq_events.jsonl` dan `dlq_events.parquet`). Perhatikan log consumer juga bersih—tidak ada error **`CommitFailedError`** yang biasanya muncul pada Kafka consumer ketika terjadi rebalance saat idle."
>
> **[04:00 – 06:30 | Event-Time, Lateness, Dedup, DLQ, Safe Commit — F-05]**
> "Mengapa consumer kita tahan terhadap rebalance dan data kotor? Di `src/streaming/stream_consumer.py` ada empat mekanisme penting:
> 1. **Pemisahan `event_time` vs `processing_time`:** sistem mengecek usia event berdasarkan waktu kejadian asli di sensor, bukan sekadar waktu sampai di consumer.
> 2. **Watermark / Allowed Lateness:** jika sebuah event datang terlambat melewati ambang batas (`is_late`), event tersebut tidak mencemari data live terbaru, melainkan dialihkan ke **Dead Letter Queue (DLQ)** di `silver.dlq_events`.
> 3. **Deduplikasi persisten berbasis SQLite:** setiap `event_id` dicatat di `data/state/dedup.sqlite3`. Jika broker mengirim ulang event yang sama akibat *at-least-once delivery* atau restart, consumer akan mengenalinya sebagai duplikat dan menganggapnya sebagai **satu event**.
> 4. **`_safe_commit`:** consumer hanya melakukan commit offset ketika benar-benar ada data baru yang selesai diproses dan menangani exception rebalance dengan aman."
>
> **[06:30 – 08:30 | Offset, Lag & Freshness Metrics]**
> "Kita lihat file `data/state/consumer_offsets.json`—offset per topik dan partisi tersimpan eksplisit sehingga jika consumer di-restart, pemrosesan berlanjut dari posisi terakhir dan pesan pending tidak hilang.
>
> Selanjutnya kita cek metrik stream langsung dari endpoint Prometheus internal consumer. Terlihat `fdp_stream_lag_seconds` dan `fdp_ingest_freshness_seconds`. Satu perbaikan penting di sistem kami adalah nilai *freshness* selalu diperbarui di setiap iterasi polling—bahkan ketika tidak ada pesan baru masuk. Artinya, jika producer tiba-tiba berhenti, nilai `fdp_ingest_freshness_seconds` akan langsung naik secara akurat dan memicu alert `StreamLagOrFreshnessHigh`."
>
> **[08:30 – 11:00 | Bukti Replay Idempoten & Integration Test]**
> "Untuk membuktikan replay dan fault recovery tanpa bergantung pada broker, mari kita jalankan `stream_consumer --replay-bronze` dua kali berturut-turut terhadap 200 pesan pertama di arsip Bronze. Karena `event_id` sudah tercatat di `dedup.sqlite3`, **seluruh event yang sudah pernah diproses langsung terdeteksi sebagai `DUPLICATE`** sehingga tidak ada duplikasi data di Silver maupun Gold. Terakhir, kita jalankan `pytest tests/integration/test_backfill_recovery.py`—keempat test integrasi untuk replay Bronze→Silver/Gold, replay kedua idempoten, pencatatan lineage replay, dan karantina *late event* semuanya lulus."

### Output Wajib Terlihat di Layar
- Log aktif `fdp-producer` dan `fdp-consumer` (tanpa `CommitFailedError`).
- Daftar topik Redpanda (`flight-raw-stream`).
- Isi `consumer_offsets.json`, nilai `fdp_stream_lag_seconds` & `fdp_ingest_freshness_seconds`.
- Hasil eksekusi `--replay-bronze` yang menunjukkan deduplikasi (`DUPLICATE`).
- Output `pytest` integration test (4 test `PASSED`).

---

## Segmen 4 — Integrasi dengan Machine Learning (Skor: 10 | Durasi: 10–12 Menit)

- **Indikator Rubrik:** Dataset provenance dan split tanpa leakage (4); baseline, candidate, tracking/model version (4); inference di pipeline (5); validasi/monitoring (2).
- **FR Tercakup:** **F-11** (Dataset ML, eksperimen, dan versioning), **F-12** (Integrasi Inference ML).
- **ADR Tercakup:** **ADR-004**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Kode `src/ml/detect_anomalies.py` | Sorot 6 fitur kinematika transisi pesawat, **chronological temporal 80/20 split tanpa leakage**, `code_version`, `dataset_version` (SHA-256), `model_version` (`opensky-iforest-v2`), **3 eksperimen** pada hold-out test set yang sama (`8.266` sampel), serta pembanding **baseline robust z-score (median/IQR)** (`robust-zscore-iqr-v1`). |
| 02:30–05:00 | Metadata model, 3 eksperimen, & drift | Jalankan skrip PowerShell untuk mencetak ringkasan `opensky_anomaly_report.json` (`split`, `code_version`, `model_comparison`, `score_distribution`), `evidence/ml_experiments_comparison.json`, dan tunjukkan `data/gold/ml_experiments.jsonl` serta `data/gold/opensky_isolation_forest.pkl`. |
| 05:00–08:30 | Demo **Online Inference** & `/api/v1/ml/experiments` (F-12) | Buka `http://localhost:8000/docs` → panggil **`GET /api/v1/ml/experiments`** (viewer), lalu **`POST /api/v1/ml/anomaly-inference`** dengan `X-API-Key` **`operator`**. Uji 1 payload valid (Indonesia) — sorot `code_version`, `model_version`, `dataset_version` — lalu uji 1 payload **invalid** (luar Indonesia). |
| 08:30–10:30 | Uji keterkaitan prediksi & monitoring ML | Tunjukkan `GET /api/v1/ml/anomalies` di Swagger, metrik ML di `GET /api/v1/metrics`, dan jelaskan kejujuran ilmiah (tanpa label insiden → precision/recall belum diklaim). |

### Perintah & Payload untuk Dijalankan Live

1. Tampilkan provenance, split temporal 80/20, code_version, baseline, dan drift dari report Gold
```powershell
$r = Get-Content data\gold\opensky_anomaly_report.json -Raw | ConvertFrom-Json
[pscustomobject]@{
  status          = $r.status
  model_version   = $r.model_version
  code_version    = $r.code_version
  dataset_version = $r.dataset_version
  split_strategy  = $r.split.strategy
  train_count     = $r.split.train_count
  test_count      = $r.split.test_count
  transitions     = $r.transition_count
  anomalies       = $r.anomaly_count
} | Format-List
```
```powershell
Write-Host "=== Perbandingan Model vs Baseline Robust Z-Score ==="
$r.model_comparison | Format-List
```
```powershell
Write-Host "=== Distribusi Skor & Drift ==="
$r.score_distribution | Format-List
```
2. Tampilkan perbandingan 3 eksperimen pada hold-out test set yang sama (8.266 sampel)
```powershell
Get-Content evidence\ml_experiments_comparison.json
```

3. Pastikan artefak model (selected + candidate B) & log eksperimen tersimpan
```powershell
Get-Item data\gold\opensky_isolation_forest.pkl, data\gold\opensky_isolation_forest_cand_b.pkl, data\gold\ml_experiments.jsonl | Select-Object Name, Length, LastWriteTime
```

4. Uji endpoint eksperimen & cek metrik monitoring ML
```powershell
$k = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
curl.exe -s -H "X-API-Key: $k" http://localhost:8000/api/v1/ml/experiments | ConvertFrom-Json | Select-Object count, @{n='selected_model';e={$_.latest_comparison.selected_model_version}}
```
```powershell
curl.exe -s -H "X-API-Key: $k" http://localhost:8000/api/v1/metrics | Select-String "anomaly|ml_|drift"
```

**Payload Valid Indonesia** (copy ke Swagger `POST /api/v1/ml/anomaly-inference` dengan API Key `operator`):
```json
{
  "icao24": "5002eb",
  "callsign": "T7MEL",
  "latitude": 0.1443,
  "longitude": 103.7378,
  "derived_speed_kmh": 728.56,
  "reported_speed_kmh": 754.74,
  "speed_gap_kmh": 26.18,
  "altitude_rate_mps": -38.1,
  "reported_vertical_rate_mps": -10.4,
  "turn_rate_deg_s": 3.995
}
```

**Payload Invalid (di luar poligon geofence Indonesia, mis. Singapura — memicu `422 Koordinat berada di luar cakupan Indonesia`)**:
```json
{
  "icao24": "4b1812",
  "callsign": "SWR123",
  "latitude": 1.3521,
  "longitude": 103.8198,
  "derived_speed_kmh": 800,
  "reported_speed_kmh": 800,
  "speed_gap_kmh": 0,
  "altitude_rate_mps": 0,
  "reported_vertical_rate_mps": 0,
  "turn_rate_deg_s": 0
}
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Konsep ML, Provenance & Tanpa Leakage — F-11 & ADR-004]**
> "Kita masuk ke **Kriteria 4: Integrasi dengan Machine Learning**, mencakup **F-11**, **F-12**, dan **ADR-004**. Di SkyPulse, model ML bukan proyek terpisah, melainkan memakai langsung output pipeline Bronze yang sama untuk mendeteksi transisi lintasan pesawat yang jarang atau menyimpang di wilayah Indonesia.
>
> Di `src/ml/detect_anomalies.py`, kami membentuk **6 fitur kinematika transisi** dari dua observasi berurutan milik pesawat yang sama—seperti kecepatan turunan, selisih terhadap kecepatan yang dilaporkan (`speed_gap_kmh`), laju perubahan ketinggian (`altitude_rate_mps`), laju vertikal terlapor, dan laju belok (`turn_rate_deg_s`). Untuk menghindari *data leakage*, dataset dibagi menggunakan **temporal chronological split 80/20** (`temporal_chronological_80_20_no_leakage`)—data lampau untuk training, dan **8.266 sampel terbaru** sebagai *hold-out test set* yang sama untuk semua eksperimen. Karena tidak ada *label* kejadian insiden penerbangan resmi yang tervalidasi, kami memakai pendekatan *unsupervised* **Isolation Forest** sesuai keputusan ADR-004. Setiap run menyimpan *provenance* lengkap: **`code_version`**, `dataset_version` (hash SHA-256), `model_version`, waktu latih, dan artefak `.pkl` ke folder Gold."
>
> **[02:30 – 05:00 | 3 Eksperimen pada Hold-Out Test Set, Baseline & Drift]**
> "Untuk memenuhi indikator perbandingan *baseline* vs *candidate* secara ketat, mari kita baca langsung `data/gold/opensky_anomaly_report.json` dan `evidence/ml_experiments_comparison.json`. Terlihat ada **3 eksperimen** yang dibandingkan pada *hold-out test set* yang identik (**8.266 sampel**), seluruhnya juga dicatat di `data/gold/ml_experiments.jsonl` dan diekspos melalui endpoint **`GET /api/v1/ml/experiments`**.
>
> Selain itu, di bagian `model_comparison`, kami membandingkan **Isolation Forest (candidate)** dengan **baseline statistik robust z-score berbasis median dan IQR**—terlihat jumlah anomali, *overlap*, dan indeks **Jaccard**. Di bagian `score_distribution`, kami mencatat statistik (`mean`, `p95`, `p99`) dan `drift_vs_previous` untuk memantau pergeseran distribusi skor antar-run. Artefak modelnya tersimpan nyata di `data/gold/opensky_isolation_forest.pkl`."
>
> **[05:00 – 08:30 | Demo Online Inference Valid & Invalid — F-12]**
> "Sekarang kita buktikan **F-12: Integrasi Inference ML** langsung di API serving. Saya buka Swagger UI di `http://localhost:8000/docs`, masuk ke endpoint **`POST /api/v1/ml/anomaly-inference`**, dan melakukan otorisasi memakai `X-API-Key` milik peran **`operator`** (karena peran `viewer` tidak diizinkan melakukan inferensi).
>
> Pertama, saya kirim payload transisi **valid** di wilayah udara Indonesia. Hasilnya berstatus `200 OK`, mengembalikan `status`, `decision_score` Isolation Forest, flag `anomaly`, serta metadata keterlacakan lengkap: `icao24`, `model_version` (`opensky-iforest-v2`), **`code_version`**, `dataset_version`, `model_trained_at`, dan timestamp `inferred_at`.
>
> Kedua, saya uji **input invalid**: saya masukkan koordinat di luar poligon Indonesia walaupun masih berada di sekitar Asia Tenggara (misalnya Singapura: latitude `1.3521`, longitude `103.8198`). Server langsung **menolak request dengan `422 Unprocessable Entity`** dan pesan `"Koordinat berada di luar cakupan Indonesia"` (begitu pula koordinat jauh seperti Eropa langsung ditolak validasi skema). Ini membuktikan *geofence & input guard* di endpoint inferensi bekerja berlapis."
>
> **[08:30 – 10:30 | Monitoring ML & Batas Interpretasi Jujur]**
> "Selain inferensi satu transisi, seluruh hasil batch dapat dibaca lewat `GET /api/v1/ml/anomalies`, dan metrik ML diekspos ke Prometheus. Satu catatan kejujuran yang penting sesuai ADR-004: karena dataset OpenSky belum memiliki label insiden yang tervalidasi, kami **tidak mengklaim** nilai *precision*, *recall*, atau *F1*. Seluruh keluaran model ini diposisikan sebagai **kandidat statistik** untuk membantu operator melakukan peninjauan data—bukan sebagai penentu keselamatan penerbangan."

### Output Wajib Terlihat di Layar
- Ringkasan `opensky_anomaly_report.json` (`model_version`, `dataset_version`, `model_comparison`, `score_distribution`).
- File `opensky_isolation_forest.pkl` ada di disk.
- Respons `200 OK` untuk inferensi valid dan respons ditolak (`4xx`) untuk koordinat di luar Indonesia di Swagger.

---

## Segmen 5 — Visualisasi & Dashboard (Skor: 10 | Durasi: 8–9 Menit)

- **Indikator Rubrik:** KPI/business question dan filter (4); reconciliation dengan serving mart (3); freshness, ML insight dan keterbacaan (3).
- **FR Tercakup:** **F-10** (Serving SQL dan interface API), **F-13** (Dashboard analitik untuk decision making).
- **ADR Tercakup:** **ADR-002**, **ADR-004**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:00 | Kontrak SQL & API Serving (F-10) | Buka `config/serving_queries.sql` (tunjukkan 10 query) dan `http://localhost:8000/docs` (tunjukkan **18 endpoint** termasuk `/api/v1/ml/experiments`, lalu uji `GET /api/v1/flights/by-date` & `date-range` dengan input tanggal invalid → **`400 Bad Request`**). |
| 02:00–05:00 | Walkthrough Dashboard React (`http://localhost:5173`) | Tunjukkan 5 tab (`Live`, `Arsip posisi`, `Model`, `Arsitektur`, `Kualitas`): peta Leaflet canvas live ADS-B Indonesia (ikon pesawat berputar mengikuti `true_track_deg`), panel `Flight strip` & detail jejak pesawat, panel `Filter` & `Telemetri Live` (*freshness*), serta tab **`Model`** (4 kartu KPI + tabel kandidat anomali dengan kolom `Kenapa ditandai` & ekspor CSV). |
| 05:00–07:30 | **Rekonsiliasi live** Dashboard vs API Serving vs Gold | Jalankan perintah PowerShell untuk memanggil `GET /api/v1/ml/overview` dan `GET /api/v1/flights/active`, lalu sandingkan angkanya langsung dengan angka di dashboard. Uji juga endpoint rekonsiliasi `GET /api/v1/flights/date-range` pada 2 rentang tanggal berbeda (+ tunjukkan `Q10` di `config/serving_queries.sql`). |
| 07:30–08:30 | Penjelasan keterbacaan & refresh otomatis | Tunjukkan tombol/interval refresh 15 detik dan disclaimer cakupan Indonesia pada UI. |

### Perintah untuk Dijalankan Live
```powershell
$k = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
```

1. Rekonsiliasi KPI Dashboard vs API /api/v1/ml/overview
```powershell
curl.exe -s -H "X-API-Key: $k" http://localhost:8000/api/v1/ml/overview | ConvertFrom-Json |
  Select-Object scope, @{n='live_count';e={$_.live.count}}, @{n='transitions';e={$_.batch.transition_count}}, @{n='anomalies';e={$_.batch.anomaly_count}}, @{n='model_version';e={$_.batch.model_version}}
```

2. Uji error handling input tanggal invalid di API (F-10)
```powershell
curl.exe -i -s -H "X-API-Key: $k" "http://localhost:8000/api/v1/flights/date-range?start=bukan-tanggal&end=2026-12-20" | Select-Object -First 15
```

3. Rekonsiliasi live 2 rentang tanggal berbeda via endpoint date-range (F-13)
```powershell
curl.exe -s -H "X-API-Key: $k" "http://localhost:8000/api/v1/flights/date-range?start=2026-12-01&end=2026-12-15" | ConvertFrom-Json | Select-Object start, end, count, movements
```
```powershell
curl.exe -s -H "X-API-Key: $k" "http://localhost:8000/api/v1/flights/date-range?start=2026-12-16&end=2026-12-23" | ConvertFrom-Json | Select-Object start, end, count, movements
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:00 | Serving SQL & Kontrak API — F-10]**
> "Memasuki **Kriteria 5: Visualisasi & Dashboard**, kita juga membuktikan **F-10 (Serving SQL dan interface API)** dan **F-13 (Dashboard analitik untuk decision making)**. Sebelum ke UI, kita lihat fondasi datanya: `config/serving_queries.sql` mendefinisikan **10 query analitik** ber-grain jelas terhadap serving mart Gold. Di sisi aplikasi, FastAPI menyediakan **18 endpoint** (termasuk `GET /api/v1/ml/experiments`) yang terdokumentasi otomatis melalui OpenAPI/Swagger di `http://localhost:8000/docs`, serta telah dipercepat dengan cache memori `st_mtime_ns` dan filter geofence ter-vektorisasi sehingga latensi p95 turun **2,30×**.
>
> Kita uji juga *edge case* untuk F-10: ketika kita mengirim parameter tanggal yang invalid ke `GET /api/v1/flights/by-date` atau `GET /api/v1/flights/date-range`, API tidak mengalami *crash* `500`, melainkan secara eksplisit mengembalikan status **`400 Bad Request`** dengan pesan kesalahan yang jelas—dan ini juga diuji otomatis di `test_invalid_date_input_returns_400`."
>
> **[02:00 – 05:00 | Walkthrough Dashboard React — F-13]**
> "Sekarang kita buka dashboard **SkyPulse** di `http://localhost:5173`. Dashboard ini dibangun dengan React, Tailwind CSS, dan Leaflet, serta menarik data **secara dinamis** dari FastAPI dengan interval *auto-refresh* setiap 15 detik—artinya jika data di layer serving berubah, angka di layar ikut berubah.
>
> Di dashboard ini terdapat lima tab terintegrasi (`Live`, `Arsip posisi`, `Model`, `Arsitektur`, dan `Kualitas`) yang dirancang menjawab kebutuhan operasional:
> 1. **Tab `Live` & Peta ADS-B Indonesia:** menampilkan posisi pesawat aktif yang dirotasi mengikuti arah terbang sebenarnya (`true_track_deg`), dirender menggunakan mode *canvas* (`FleetLayer`) agar tetap mulus menangani ratusan hingga ribuan titik, lengkap dengan `Flight strip`, detail bandara terdekat & garis jejak rute (`/tracks/all`), serta bar `Telemetri Live` (*freshness* / umur data).
> 2. **Filter interaktif:** pengguna dapat mencari *callsign*/`icao24`/negara dengan saran otomatis, memfilter negara asal, kondisi terbang (di udara vs di darat), dan mengurutkan berdasarkan ketinggian atau kecepatan.
> 3. **Tab `Model` (4 Kartu KPI & Insight ML):** menampilkan 4 KPI utama (`Pesawat live`, `Transisi batch`, `Pola ditandai`, dan status `Batch`), parameter model Isolation Forest, serta tabel kandidat anomali lengkap dengan kolom **`Kenapa ditandai`** (fitur kinematika paling menyimpang dibanding median batch dalam satuan IQR) dan fitur ekspor CSV.
> 4. **Tab `Kualitas` & `Arsip posisi`:** menampilkan tren *pass ratio* quality gate, detail lineage run terakhir, metrik resource API, serta kelengkapan snapshot per jam."
>
> **[05:00 – 08:30 | Rekonsiliasi Live dengan API & Serving Mart]**
> "Untuk membuktikan dashboard bukan angka statis atau *hardcoded*, mari kita lakukan **rekonsiliasi langsung**. Saya panggil endpoint `GET /api/v1/ml/overview` dari terminal. Perhatikan nilai `live_count`, `transitions`, `anomalies`, dan `model_version` yang dikembalikan API—nilainya **sama persis** dengan yang sedang tampil di header dan kartu KPI tab `Model` di browser. Selain itu, kami memanggil endpoint rekonsiliasi `GET /api/v1/flights/date-range` pada dua rentang tanggal berbeda (selaras dengan query `Q10` di `config/serving_queries.sql`) untuk memverifikasi konsistensi agregasi pergerakan penerbangan."

### Output Wajib Terlihat di Layar
- `http://localhost:8000/docs` + uji error input tanggal invalid (`400 Bad Request`).
- Dashboard `http://localhost:5173` (chip live & freshness, filter, peta pesawat Indonesia, tab `Model` dengan 4 KPI & alasan fitur anomali, tab `Kualitas`).
- Output PowerShell `/api/v1/ml/overview` cocok dengan angka di layar dashboard.
- Output rekonsiliasi 2 rentang tanggal dari `/api/v1/flights/date-range`.

---

## Segmen 6 — Monitoring & Logging (Skor: 10 | Durasi: 7–9 Menit)

- **Indikator Rubrik:** Metrics infra/pipeline (4); structured logging dan error diagnosis (3); correlation/run ID (2); operasi/dashboard (1).
- **FR Tercakup:** **F-14** (Metrics, structured logs).
- **ADR Tercakup:** **ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:00 | Prometheus Targets (`http://localhost:9090/targets`) | Tunjukkan semua job scrape (`fdp-api`, `fdp-consumer`, `fdp-producer`, `fdp-scheduler`, `fdp-webhook`) berstatus **`UP`**. |
| 02:00–04:30 | Grafana Operations Dashboard (`http://localhost:3000`) | Buka dashboard *SkyPulse Operations* (`monitoring/grafana/dashboards/sky-pulse-operations.json`), sorot panel throughput stream, lag, freshness, durasi/status batch job, error API, dan metrik ML. |
| 04:30–06:30 | Structured Logging & Correlation `run_id` | Tampilkan isi `logs/structured.jsonl` di terminal dan filter satu `run_id` tertentu untuk menunjukkan penelusuran error/eksekusi lintas baris log. |
| 06:30–08:00 | Catatan `node-exporter` (jujur sesuai ADR-005) | Tunjukkan `src/common/metrics.py` dan jelaskan secara transparan bahwa metrik host CPU/mem/disk penuh memakai profile opsional `host-metrics` di Linux karena batas mount `/` pada Docker Desktop Windows. |

### Perintah untuk Dijalankan Live

1. Lihat 8 baris terakhir structured log (format JSON dengan timestamp, severity, service, run_id)
```powershell
Get-Content logs\structured.jsonl -Tail 8
```

2. Ambil satu run_id terbaru dan telusuri semua log yang memiliki run_id yang sama (correlation ID)
```powershell
$rid = (Get-Content logs\structured.jsonl -Tail 1 | ConvertFrom-Json).run_id
Write-Host "Menelusuri run_id: $rid"
Select-String -Path logs\structured.jsonl -Pattern $rid | Select-Object -First 10
```

3. Lihat daftar file metrik per eksekusi job di evidence/metrics/
```powershell
Get-ChildItem evidence\metrics | Sort-Object LastWriteTime -Descending | Select-Object -First 8 Name, LastWriteTime
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:00 | Prometheus Scrape Targets — F-14]**
> "Selanjutnya adalah **Kriteria 6: Monitoring & Logging**, yang memenuhi **F-14**. Di tab Prometheus Targets (`http://localhost:9090/targets`), terlihat seluruh lima target layanan SkyPulse—`fdp-api`, `fdp-consumer`, `fdp-producer`, `fdp-scheduler`, dan `fdp-webhook`—semuanya berstatus **`UP`**. Konfigurasi scrape-nya diatur di `monitoring/prometheus/prometheus.yml`."
>
> **[02:00 – 04:30 | Grafana Operations Dashboard]**
> "Seluruh metrik itu kita visualisasikan secara terpusat di **Grafana** (`http://localhost:3000`). Dashboard `sky-pulse-operations` di-provision otomatis dari file JSON di repository, sehingga jika stack di-deploy ulang dari awal, dashboard langsung tersedia. Panel-panelnya mencakup kesehatan pipeline dari hulu ke hilir: throughput event stream, *stream lag* dan *data freshness*, durasi dan row count batch job, error rate API dan inferensi, hingga metrik monitoring kualitas data dan rasio anomali ML."
>
> **[04:30 – 06:30 | Structured Logging & Error Diagnosis dengan run_id]**
> "Untuk diagnosis error, SkyPulse tidak memakai log teks polos, melainkan **structured logging berbasis JSONL** yang dihasilkan oleh `src/common/logging_utils.py` dan ditulis ke `logs/structured.jsonl`. Setiap baris memuat minimal: `timestamp`, `severity`, `service`, `run_id`, dan `message`.
>
> Mari kita demonstrasikan pelacakan menggunakan **`run_id`** sebagai *correlation ID*. Saya ambil `run_id` dari log terbaru, lalu melakukan pencarian ke `logs/structured.jsonl`. Semua kejadian yang berkaitan dengan eksekusi tersebut muncul berurutan—sehingga bila terjadi satu kegagalan atau input bermasalah di dashboard atau log, operator dapat melacak akar masalahnya sampai ke run yang tepat."
>
> **[06:30 – 08:00 | Catatan Batasan Host Metrics]**
> "Satu catatan transparan sesuai **ADR-005** dan `docker-compose.yml`: untuk metrik infrastruktur level host penuh (Linux `/` mount), kami sudah menyiapkan service `node-exporter` dalam profile opsional `host-metrics`. Di lingkungan Windows Docker Desktop, mount root `/` dengan mode `rslave` tidak didukung secara default, sehingga metrik CPU dan memori proses dikumpulkan langsung dari aplikasi melalui `src/common/metrics.py`."

### Output Wajib Terlihat di Layar
- Prometheus Targets: semua target `UP`.
- Grafana Dashboard menampilkan grafik metrik aktif.
- Isi `logs/structured.jsonl` dan hasil filter berdasarkan satu `run_id`.

---

## Segmen 7 — Alerting System (Skor: 10 | Durasi: 9–11 Menit)

- **Indikator Rubrik:** Tiga alert dengan threshold bermakna (4); severity, routing, runbook (2); test trigger/delivery/resolve (4).
- **FR Tercakup:** **F-15** (Tiga alert yang diuji end-to-end).
- **ADR Tercakup:** **ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Aturan alert & routing | Buka `monitoring/prometheus/alert_rules.yml` dan `monitoring/alertmanager/alertmanager.yml`. Sorot 3 alert: **A. `BatchJobFailed`**, **B. `StreamLagOrFreshnessHigh`**, **C. `ServiceResourceUnhealthy`** beserta threshold, window `for:`, `severity`, `owner`, `runbook` anchor. |
| 02:30–04:00 | UI Alertmanager & Prometheus Alerts + `docs/RUNBOOK.md` | Buka `http://localhost:9090/alerts`, `http://localhost:9093`, dan tunjukkan anchor `#a-batch-job-failed`, `#b-stream-lag-or-freshness-high`, `#c-service-resource-unhealthy` di `docs/RUNBOOK.md`. |
| 04:00–07:00 | Demo trigger → delivery **Telegram** → resolved | Tunjukkan **simulasi cepat webhook** (`http://localhost:9001/docs` → `POST /alerts` → Execute) untuk bukti notifikasi masuk ke **Telegram** seketika, DAN/ATAU jalankan skenario nyata `docker compose stop api` → tunggu `[FIRING]` → `docker compose start api` → tunggu `[RESOLVED]` (boleh di-cut/timelapse saat editing video agar tidak menunggu 3–7 menit diam!). |
| 07:00–09:30 | Bukti riwayat delivery & timeline end-to-end | Tampilkan `GET http://localhost:9001/alerts/history?limit=10`, `evidence/alerts/alert_history.jsonl`, dan `evidence/alerts/alert_timeline.json` (tunjukkan `"telegram": "delivered"` serta siklus trigger → delivery → resolved untuk ketiga alert). |

### Perintah untuk Dijalankan Live

1. Lihat riwayat alert dari webhook receiver
```powershell
curl.exe -s "http://localhost:9001/alerts/history?limit=5"
```

2. Lihat bukti timeline end-to-end ketiga alert (trigger -> delivery -> resolved)
```powershell
Get-Content evidence\alerts\alert_timeline.json
```

3. Lihat bukti delivery Telegram ("telegram": "delivered") di alert_history.jsonl
```powershell
Get-Content evidence\alerts\alert_history.jsonl -Tail 8
```

(Opsional - Demo Live Asli ServiceResourceUnhealthy; boleh timelapse 3-4 menit saat edit)
```powershell
docker compose stop api
```
-> pantau http://localhost:9090/alerts & Telegram hingga [FIRING]
```powershell
docker compose start api
```
-> pantau hingga [RESOLVED]
```powershell

# (Opsional - Demo Live Asli StreamLagOrFreshnessHigh; boleh timelapse ~7 menit saat edit)
# docker compose stop producer
# -> pantau freshness naik > 300s + for: 2m -> [FIRING] di Telegram
# docker compose start producer
# -> pantau hingga [RESOLVED]
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Tiga Aturan Alert & Routing — F-15 & ADR-005]**
> "Masuk ke **Kriteria 7: Alerting System**, yang memenuhi **F-15**. Alur alerting kami berjalan end-to-end: **Prometheus → Alertmanager → Webhook Receiver (`fdp-webhook`) → Telegram Bot API**.
>
> Di `monitoring/prometheus/alert_rules.yml`, kami mendefinisikan tiga aturan alert dengan threshold dan jendela evaluasi yang bermakna:
> 1. **Alert A — `BatchJobFailed` (`severity: critical`, owner: `data-engineering`):** terpicu bila ada peningkatan baris berstatus `FAILED` pada `fdp_job_rows_total` dalam 10 menit dan bertahan selama `1m`.
> 2. **Alert B — `StreamLagOrFreshnessHigh` (`severity: warning`, owner: `streaming`):** terpicu bila *stream lag* melewati 120 detik atau *freshness* data Silver melewati 300 detik selama `2m`.
> 3. **Alert C — `ServiceResourceUnhealthy` (`severity: critical`, owner: `platform`):** terpicu bila CPU > 90%, memori > 1.500 MB, atau target `fdp-api` down selama `3m`.
>
> Setiap alert di-routing oleh `alertmanager.yml` dengan `send_resolved: true`, sehingga saat kondisi sudah pulih, sistem otomatis mengirim pemberitahuan **RESOLVED**. Setiap alert juga menyertakan tautan langsung ke prosedur penanganan di `docs/RUNBOOK.md`."
>
> **[02:30 – 04:00 | Tampilan Prometheus Alerts, Alertmanager & Runbook]**
> "Saat kita buka `http://localhost:9090/alerts` dan `http://localhost:9093`, kita bisa melihat status ketiga rule tersebut secara real-time. Dan di `docs/RUNBOOK.md`, setiap anchor runbook menjelaskan langkah diagnosis, perintah pemulihan, dan cara verifikasi setelah perbaikan."
>
> **[04:00 – 07:00 | Demo Trigger, Delivery Telegram, dan Resolve]**
> "Sekarang kita uji pengirimannya. Untuk uji cepat delivery webhook ke Telegram, saya buka `http://localhost:9001/docs` → `POST /alerts` lalu klik *Execute* dengan payload contoh. Seketika pesan **`[FIRING]`** masuk ke aplikasi **Telegram** lengkap dengan nama alert, severity, owner, threshold, waktu, dan tautan runbook.
>
> Untuk pembuktian end-to-end asli tanpa simulasi, ketika container `api` dihentikan dengan `docker compose stop api`, setelah melewati jendela evaluasi 3 menit status `ServiceResourceUnhealthy` berubah menjadi **`FIRING`** di Prometheus dan notifikasi Telegram masuk. Setelah `docker compose start api` dijalankan kembali, Alertmanager otomatis mengirimkan notifikasi **`[RESOLVED]`**." *(Catatan: bila rekaman memakai timelapse saat menunggu 3 menit, ucapkan: "Video saya percepat selama proses tunggu evaluasi 3 menit...")*
>
> **[07:00 – 09:30 | Jejak Audit Alert History & Timeline]**
> "Seluruh riwayat pengiriman tidak hanya lewat di chat, tetapi terekam permanen di `evidence/alerts/alert_history.jsonl` (terlihat field `"telegram": "delivered"`) dan ringkasan siklus trigger → delivery → resolved untuk ketiga alert tersimpan di `evidence/alerts/alert_timeline.json`. **Pastikan setelah demo seluruh container kembali `Up`.**"

### Output Wajib Terlihat di Layar
- Isi `alert_rules.yml` dan `alertmanager.yml`.
- Notifikasi `[FIRING]` dan `[RESOLVED]` di **Telegram** (atau screenshot/rekaman live).
- `alert_history.jsonl` (`"telegram": "delivered"`) dan `alert_timeline.json`.

---

## Segmen 8 — Keamanan Data (Skor: 10 | Durasi: 8–10 Menit)

- **Indikator Rubrik:** Authentication + role separation (3); setup secret store dan TLS/network isolation (3); audit/classification (2); unauthorized access test (2).
- **FR Tercakup:** **F-16** (Kontrol keamanan dan audit).
- **ADR Tercakup:** **ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Autentikasi & RBAC 3 peran (`src/serving/api.py`) | Sorot `ROLE_RANK` (`viewer < operator < admin`) dan decorator dependency role pada endpoint seperti `POST /api/v1/ml/anomaly-inference` (butuh `operator`). |
| 02:30–05:00 | **Unauthorized Access Test** live (401 & 403) | Uji (1) tanpa API key → **`401`**, (2) key `viewer` ke endpoint `operator` dengan body valid → **`403`**, (3) key `operator` ke endpoint valid → **`200`**. |
| 05:00–07:00 | Secret di luar Git, Role DB, & TLS Proxy | Tunjukkan `.env.example` (placeholder saja) & `.gitignore` (`.env` diabaikan), `config/init_db.sh` (password DB dari env, tidak *hardcoded* di Git), `config/nginx/tls-proxy.conf` (TLS 1.2/1.3), dan uji `https://localhost:8443/api/v1/health`. |
| 07:00–09:00 | Audit Log & Threat Checklist | Tampilkan `logs/audit.jsonl` terbaru dan `docs/SECURITY.md` (access matrix, pembatasan jaringan demo, dan risiko tersisa). |

### Perintah untuk Dijalankan Live

1. Uji tanpa API key (harus 401)
```powershell
curl.exe -s -o NUL -w "no_auth_status=%{http_code}`n" http://localhost:8000/api/v1/flights/active
```

2. Uji pemisahan role: viewer mencoba endpoint operator POST /api/v1/ml/anomaly-inference (harus 403)
```powershell
$viewerKey = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
$validBody = '{"icao24":"5002eb","callsign":"T7MEL","latitude":0.1443,"longitude":103.7378,"derived_speed_kmh":728.56,"reported_speed_kmh":754.74,"speed_gap_kmh":26.18,"altitude_rate_mps":-38.1,"reported_vertical_rate_mps":-10.4,"turn_rate_deg_s":3.995}'
curl.exe -s -o NUL -w "viewer_on_operator_status=%{http_code}`n" -X POST -H "X-API-Key: $viewerKey" -H "Content-Type: application/json" -d $validBody http://localhost:8000/api/v1/ml/anomaly-inference
```

3. Uji HTTPS via Nginx TLS Proxy (TLS 1.2/1.3, sertifikat self-signed demo)
```powershell
curl.exe -s -k https://localhost:8443/api/v1/health
```

4. Pastikan .env tidak di-track Git
```powershell
git status --short .env; if ($?) { "Check git ls-files:" }; git ls-files .env
```

5. Lihat jejak audit terbaru
```powershell
Get-Content logs\audit.jsonl -Tail 5
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Autentikasi & Pemisahan Peran — F-16 & ADR-005]**
> "Kita masuk ke **Kriteria 8: Keamanan Data**, yang membuktikan **F-16** dan **ADR-005**. Pada SkyPulse, seluruh endpoint data dilindungi autentikasi `X-API-Key` dengan pemisahan tiga peran berjenjang: **`viewer < operator < admin`** (`ROLE_RANK` di `src/serving/api.py`). `viewer` hanya boleh membaca data penerbangan dan ringkasan, `operator` boleh menjalankan inferensi ML (`POST /api/v1/ml/anomaly-inference`), sementara perubahan sensitif dan akses audit dibatasi untuk `admin`. Pemisahan tiga role ini juga diterapkan di level database PostgreSQL."
>
> **[02:30 – 05:00 | Unauthorized Access Test Live (401 & 403)]**
> "Mari kita buktikan langsung di terminal:
> - Request pertama ke `/api/v1/flights/active` **tanpa API key**: hasilnya **`401 Unauthorized`**.
> - Request kedua menggunakan API key milik **`viewer`** untuk mencoba mengakses endpoint **`operator`** (`POST /api/v1/ml/anomaly-inference`) dengan body yang valid: hasilnya **`403 Forbidden`**.
> Ini membuktikan mekanisme *authentication* maupun *authorization* berjalan ketat sesuai peran."
>
> **[05:00 – 07:00 | Secret Management, TLS Proxy & Network Isolation]**
> "Untuk pengelolaan secret, seluruh API key, token bot Telegram, dan password role database disimpan di file `.env` yang **tidak masuk ke Git**—di repository hanya tersedia `.env.example` berisi placeholder. Seperti kita lihat dari `git ls-files .env`, hasilnya kosong. Pada sisi database, sebelumnya password role lokal sempat tertulis di SQL, namun kini sudah dipindahkan ke environment variable melalui `config/init_db.sh` sehingga tidak ada secret yang *hardcoded* di repo.
>
> Untuk enkripsi *in-transit*, kami menyediakan container `fdp-tls-proxy` berbasis Nginx (`config/nginx/tls-proxy.conf`) yang mendukung TLS 1.2/1.3 di `https://localhost:8443`. Saat diuji dengan `curl -k https://localhost:8443/api/v1/health`, API merespons sehat lewat HTTPS. Semua port internal lainnya tetap di-bind ke `127.0.0.1` agar terisolasi dari jaringan luar."
>
> **[07:00 – 09:00 | Audit Log & Threat Checklist]**
> "Setiap akses yang terautentikasi maupun yang ditolak tercatat dalam **`logs/audit.jsonl`** lengkap dengan waktu, endpoint, peran, dan status HTTP. Sebagai bentuk transparansi, seluruh *access matrix*, pembatasan jaringan demo, serta risiko tersisa—seperti penggunaan sertifikat *self-signed* dan tidak adanya SSO untuk demo lokal—kami dokumentasikan secara eksplisit di `docs/SECURITY.md`. Jadi kami tidak mengklaim demo lokal ini siap langsung diekspos ke internet publik."

### Output Wajib Terlihat di Layar
- `no_auth_status=401` dan `viewer_on_operator_status=403`.
- Respons `HEALTHY` dari `https://localhost:8443/api/v1/health`.
- `git ls-files .env` kosong (tidak ter-track).
- Isi `logs/audit.jsonl` dan `docs/SECURITY.md`.

---

## Segmen 9 — Governance Big Data (Skor: 10 | Durasi: 8–10 Menit)

- **Indikator Rubrik:** Data quality + quarantine (2); metadata & lineage (2); ownership/retention (1).
- **FR Tercakup:** **F-06** (Medallion Bronze/Silver/Gold), **F-07** (Parquet & konsistensi update/schema evolution), **F-08** (Data quality sebagai quality gate), **F-09** (Metadata, ownership, dan lineage).
- **ADR Tercakup:** **ADR-002**, **ADR-003**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Struktur Medallion Architecture (F-06) | Tampilkan isi folder `data/bronze/`, `data/silver/`, dan `data/gold/` di VS Code / PowerShell (tunjukkan minimal 3 dataset aktif di tiap layer). |
| 02:30–05:00 | Data Quality Gate & Quarantine DLQ (F-08) | Buka `config/quality_rules.json` dan `src/common/quality.py`. Tunjukkan file laporan di `evidence/quality/` (pass/fail count & rasio) serta isi karantina `data/silver/dlq_events.jsonl` / `.parquet`. |
| 05:00–07:30 | Katalog Metadata, Ownership, Retention & Lineage (F-09) | Buka `data/lineage/catalog.json` (tunjukkan owner, klasifikasi, skema, retensi Bronze 90 hari / Silver 180 hari / Gold 365 hari) dan tampilkan alur `bronze → silver → gold` di `data/lineage/lineage.jsonl` serta endpoint `GET /api/v1/lineage/runs`. |
| 07:30–09:00 | Schema Evolution & Tabel ACID Postgres (F-07) | Buka `config/init_db.sql` (schema `bronze`, `silver`, `gold`, `ops`) dan tunjukkan struktur snapshot Parquet di `data/gold/` (`version=*`, `*.snapshot.json`). |

### Perintah untuk Dijalankan Live

1. Tampilkan 3 layer Medallion (Bronze, Silver, Gold)
```powershell
Write-Host "=== BRONZE ==="; Get-ChildItem data\bronze -File | Select-Object -ExpandProperty Name
```
```powershell
Write-Host "=== SILVER ==="; Get-ChildItem data\silver -File | Select-Object -ExpandProperty Name
```
```powershell
Write-Host "=== GOLD ===";   Get-ChildItem data\gold -File   | Select-Object -ExpandProperty Name
```
2. Lihat laporan Quality Gate terbaru
```powershell
$latestQ = Get-ChildItem evidence\quality\*.json | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Write-Host "Latest Quality Report: $($latestQ.Name)"
Get-Content $latestQ.FullName
```
3. Lihat sampel record karantina DLQ
```powershell
Get-Content data\silver\dlq_events.jsonl -Tail 2
```

4. Lihat katalog ownership, klasifikasi, dan retensi
```powershell
Get-Content data\lineage\catalog.json
```

5. Lihat lineage terbaru (Bronze -> Silver -> Gold dengan sha256 & row_count)
```powershell
Get-Content data\lineage\lineage.jsonl -Tail 3
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Medallion Architecture: Bronze → Silver → Gold — F-06]**
> "Masuk ke **Kriteria 9: Governance Big Data**, yang mencakup **F-06**, **F-07**, **F-08**, dan **F-09**. Data di SkyPulse dikelola mengikuti arsitektur **Medallion** dengan tiga layer yang terpisah rapi:
> - **Bronze (`data/bronze/`):** menyimpan data mentah apa adanya beserta metadata ingestion untuk keperluan replay—contohnya `flight_events_raw.jsonl`, `airports_raw.parquet`, dan arsip snapshot/histori OpenSky.
> - **Silver (`data/silver/`):** data yang sudah dinormalisasi, dideduplikasi, dan lolos validasi kualitas—seperti `flight_states_clean.parquet`, `airports_clean.parquet`, serta tabel karantina **`dlq_events.parquet`**.
> - **Gold (`data/gold/`):** dataset siap konsumsi dan fitur ML—seperti `active_flights_mart.parquet`, `airspace_density_mart.parquet`, `airport_dimension.parquet`, `opensky_anomaly_report.json`, dan artefak model `opensky_isolation_forest.pkl`."
>
> **[02:30 – 05:00 | Quality Gate & Quarantine — F-08]**
> "Setiap data yang bergerak dari Bronze ke Silver wajib melewati **quality gate** otomatis berdasarkan aturan deklaratif di `config/quality_rules.json` dan dieksekusi oleh `src/common/quality.py`. Pengecekan mencakup *not-null*, tipe data dan rentang nilai (misalnya koordinat valid serta batas geofence wilayah Indonesia), keunikan, dan aturan bisnis.
>
> Data yang gagal tidak dibuang diam-diam—melainkan **dikarantina** ke `silver.dlq_events` lengkap dengan alasan penolakannya (`reasons`), payload mentah, dan timestamp karantina. Setiap kali quality gate berjalan, laporan JSON dan CSV berisi jumlah *pass/fail* serta rasio ditulis ke `evidence/quality/`. Jika melewati ambang kegagalan, publish akan ditahan atau menghasilkan status *degraded* yang terukur."
>
> **[05:00 – 07:30 | Metadata Catalog, Ownership, Retention & Lineage — F-09]**
> "Untuk tata kelola metadata, mari kita buka `data/lineage/catalog.json`. Di sini setiap dataset memiliki **owner** (Data Engineering, Streaming, Data Quality, Analytics), **klasifikasi data** (`public` / `internal` / `internal-academic`), daftar kolom/skema, lokasi file, jadwal refresh, dan kebijakan **retensi** per layer: **Bronze 90 hari**, **Silver 180 hari**, dan **Gold 365 hari**.
>
> Sementara itu, **`data/lineage/lineage.jsonl`** melacak pergerakan data dari input dataset → job/run → output dataset lengkap dengan `run_id`, versi snapshot, `row_count`, dan checksum **SHA-256** nyata. Riwayat ini juga dapat diakses melalui endpoint `GET /api/v1/lineage/runs`."
>
> **[07:30 – 09:00 | Konsistensi Update & ACID — F-07]**
> "Melengkapi **F-07** sesuai ADR-002, penyimpanan kolumnar Parquet dilengkapi dengan snapshot berversi sehingga riwayat perubahan skema maupun *upsert* dapat ditelusuri, sedangkan tabel serving dan audit di PostgreSQL (`config/init_db.sql`) menjamin properti ACID melalui primary key, schema terpisah (`bronze`, `silver`, `gold`, `ops`), dan hak akses berbasis role."

### Output Wajib Terlihat di Layar
- Isi direktori `data/bronze/`, `data/silver/`, `data/gold/`.
- Satu laporan quality gate JSON di `evidence/quality/` + sampel baris `dlq_events.jsonl`.
- Isi `data/lineage/catalog.json` (owner, klasifikasi, retensi 90/180/365 hari).
- Baris `data/lineage/lineage.jsonl` (dengan `run_id`, `row_count`, `sha256`).

---

## Segmen 10 — Dokumentasi & Reproducibility (Skor: 5 | Durasi: 9–11 Menit)

- **Indikator Rubrik:** Runbook dan deployment guide (2); versioned repo, tests, evidence index (2); presentasi/demonstrasi (1).
- **FR Tercakup:** **F-17** (Recovery, backup, dan restore), **F-18** (Tests, version control, dan reproducibility), **F-19** (Profiling dan trade-off).
- **ADR Tercakup:** **ADR-002**, **ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Runbook, Deployment Guide & Evidence Index | Buka `docs/EVIDENCE_INDEX.md` (peta F-01 s.d. F-20 ke file bukti), `docs/RUNBOOK.md`, `README.md`, dan `requirements.txt`. |
| 02:30–05:00 | **Automated Tests & Coverage** (F-18) | Jalankan `pytest --cov=src --cov-report=term` secara live. Tunjukkan 38 tes lulus dan coverage 66% (> 40% target rubrik), serta arsip `evidence/test_output.txt`. |
| 05:00–08:00 | **Backup, Restore & Checksum Verification** (F-17) | Tunjukkan `scripts/backup.py` & `scripts/restore.py`, jalankan backup + restore ke folder terpisah `c:\De\Dokumen\DABD\restore_test`, dan tunjukkan `evidence/restore_report.json` (`mismatches: []`). |
| 08:00–10:30 | **Profiling Before/After Tuning & Analisis Trade-off** (F-19) | Buka `docs/PROFILING.md`, `evidence/profiling/benchmark_chart.png`, `evidence/profiling/configuration_diff.diff`, dan `evidence/profiling/summary.json` (23 Des 2026: geofence **4,06× lebih cepat**, serving p95 **2,30× lebih cepat**, inference p50/p95 `18,09`/`25,84 ms`, freshness `p50=8,84s`/`p95=265,38s`). |

### Perintah untuk Dijalankan Live

1. Jalankan seluruh unit & integration test beserta coverage (F-18)
```powershell
.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --cov=src --cov-report=term
```

2. Jalankan backup ber-manifest SHA-256 & restore ke folder terpisah (F-17)
```powershell
$b = .venv\Scripts\python.exe -m scripts.backup --keep 1 | ConvertFrom-Json; $b
```
```powershell
.venv\Scripts\python.exe -m scripts.restore --manifest "$($b.backup)\manifest.json" --target c:\De\Dokumen\DABD\restore_test
```
```powershell
Get-ChildItem c:\De\Dokumen\DABD\restore_test | Select-Object Name
```
3. Tampilkan ringkasan profiling & trade-off (F-19)
```powershell
Get-Content evidence\profiling\summary.json
```

4. Cek riwayat commit Git (versioned repo)
```powershell
git log --oneline -n 10
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Dokumentasi & Evidence Index]**
> "Masuk ke **Kriteria 10: Dokumentasi & Reproducibility**. Agar proyek ini bisa di-clone bersih dan dijalankan ulang oleh siapa pun, seluruh panduan deploy, operasional, dan indeks bukti disimpan rapi di dalam satu *versioned repository*:
> - `README.md`: instruksi *quick start* satu perintah (`docker compose up -d --build`) dan daftar alamat lokal.
> - `docs/RUNBOOK.md`: panduan operasional, *replay & backfill*, prosedur recovery, setup notifikasi Telegram, dan panduan untuk ketiga alert.
> - `docs/EVIDENCE_INDEX.md`: tabel indeks yang memetakan setiap requirement **F-01 hingga F-20** langsung ke path file buktinya di repo.
> - `docs/DEMO_SCRIPT.md` dan `docs/SECURITY.md`."
>
> **[02:30 – 05:00 | Automated Tests & Coverage — F-18]**
> "Untuk membuktikan kualitas dan *reproducibility* kode (**F-18**), mari kita jalankan seluruh suite pengujian otomatis dengan `pytest` dan pengukuran coverage. Terlihat seluruh **38 unit & integration test** berjalan dengan status **`PASSED`** dan nilai *total coverage* mencapai **66%**—jauh di atas ambang minimal **40%** yang diminta spesifikasi (termasuk tes untuk backfill Bronze, temporal split ML, vectorized geofence, dan invalid date `400`). Arsip hasil uji tersimpan di `evidence/test_output.txt`."
>
> **[05:00 – 08:00 | Backup, Restore & Checksum Verification — F-17]**
> "Berikutnya adalah **F-17: Recovery, backup, dan restore**. Kami mengimplementasikan `scripts/backup.py` (dengan fitur *auto-prune* `--keep 1` dan penulisan `evidence/backup_manifest_latest.json`) serta `scripts/restore.py` yang memverifikasi integritas setiap file menggunakan checksum SHA-256 berdasarkan `manifest.json`.
>
> Saat kita jalankan backup lalu me-restore ke direktori terpisah `c:\De\Dokumen\DABD\restore_test`, `scripts/restore.py` menulis laporan ke `evidence/restore_report.json` dengan status **`SUCCESS`** dan **`mismatches: []`**—nol ketidaksesuaian checksum, lengkap dengan struktur `config`, `data` (bronze/silver/gold/lineage/state), `evidence`, dan artefak model."
>
> **[08:00 – 10:30 | Profiling Before/After Tuning & Trade-off — F-19]**
> "Terakhir di segmen ini, kita bahas **F-19: Profiling dan trade-off**. Buka `docs/PROFILING.md`, grafik `evidence/profiling/benchmark_chart.png`, dan `evidence/profiling/configuration_diff.diff`. Pengukuran terbaru tanggal **23 Desember 2026** menggunakan `scripts/profile_pipeline.py` dengan metode konsisten: **3 warm-up runs**, **30 sampel**, **`seed=42`**, pada input yang identik:
> - **Geofence throughput (`in_indonesia_batch`):** naik dari `176.113,7` (row-by-row `Point`) menjadi **`714.183,7` event/dtk** (vectorized `shapely.contains_xy`) — **4,06× lebih cepat**.
> - **Serving read p95 (`GET /api/v1/flights/active`):** turun dari `20,74 ms` menjadi **`9,02 ms`** berkat cache memori berbasis `st_mtime_ns` + vectorized filter — **2,30× lebih cepat**.
> - **Online ML inference (`POST /api/v1/ml/anomaly-inference`):** stabil sub-30 ms dengan **`p50=18,09 ms` dan `p95=25,84 ms`**.
> - **Batch Parquet write throughput:** `83.398,3` baris/dtk (`policy=replace`) vs `73.232,5` baris/dtk (`policy=merge`) — overhead upsert sekitar **12,2%**, sebuah trade-off wajar demi idempotensi incremental dan backfill.
> - **Stream ingestion freshness (`ingest_time - event_time`):** **`p50=8,84 detik`** dan **`p95=265,38 detik`**, tepat di bawah watermark `FDP_ALLOWED_LATENESS_SEC=300` detik.
> - **Total ukuran data** (`bronze` + `silver` + `gold`): **`64,83 MB`** (`39,14 MB` Bronze), sangat aman untuk profil Compact lokal."

### Output Wajib Terlihat di Layar
- `docs/EVIDENCE_INDEX.md` dan `git log --oneline -n 10`.
- Hasil `pytest --cov=src` live (`38 passed`, coverage `66%` > 40%) & `evidence/test_output.txt`.
- Output `scripts.backup` & `scripts.restore` (`status: SUCCESS`, `mismatches: []`) + isi folder `c:\De\Dokumen\DABD\restore_test`.
- `evidence/profiling/summary.json` & `docs/PROFILING.md`.

---

## Segmen 11 — Completeness (Skor: 10 | Durasi: 7–8 Menit)

- **Indikator Rubrik:** Semua teknologi terintegrasi baik (4); use case bermanfaat (3); menggunakan data yang saling mendukung satu sama lain antar komponen (batch, stream, ML) masih dalam tema yang sama (3).
- **FR Tercakup:** **F-20** (Demo dan laporan) + benang merah terpadu F-01 s.d. F-19.
- **ADR Tercakup:** **ADR-001 s.d. ADR-005**.

### Breakdown Visual & Timeline

| Waktu | Yang Ditampilkan di Layar | Aksi / Perintah |
|---|---|---|
| 00:00–02:30 | Walkthrough end-to-end **1 pesawat yang sama** | Ambil 1 `icao24` aktif dari `GET /api/v1/flights/active` → tunjukkan keberadaannya di: (1) Bronze `flight_events_raw.jsonl`, (2) Live Map Dashboard `http://localhost:5173`, (3) laporan ML Gold (bila termasuk) atau uji inferensi `/api/v1/ml/anomaly-inference`. |
| 02:30–04:30 | Overview integrasi seluruh teknologi | Transisi cepat 4 tab: Dashboard (`:5173`) → API Docs (`:8000/docs`) → Grafana (`:3000`) → Alertmanager/Prometheus (`:9090/alerts`). Pastikan tidak ada alert yang masih `firing` setelah demo. |
| 04:30–06:30 | Ringkasan bukti laporan & kontribusi tim (F-20) | Tampilkan `Template_Laporan_DABD.docx`, `docs/Narasi_Presentasi_SkyPulse_DABD.md`, dan `docs/EVIDENCE_INDEX.md`. |
| 06:30–07:30 | Penutup & kesimpulan | Tampilkan `README.md` / slide penutup. |

### Perintah untuk Dijalankan Live

1. Pastikan seluruh stack kembali sehat & aktif pasca-demo alert
```powershell
docker compose start producer api
```
```powershell
docker compose ps --all --format "table {{.Name}}\t{{.Status}}"
```

2. Ambil 1 contoh pesawat aktif di Indonesia & lacak jejaknya di Bronze
```powershell
$k = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
$sample = (curl.exe -s -H "X-API-Key: $k" "http://localhost:8000/api/v1/flights/active?limit=1" | ConvertFrom-Json).data[0]
Write-Host "Melacak icao24=$($sample.icao24) callsign=$($sample.callsign)"
Select-String -Path data\bronze\flight_events_raw.jsonl -Pattern $sample.icao24 | Select-Object -Last 2
```

3. Pastikan tidak ada alert firing tersisa
```powershell
curl.exe -s http://localhost:9090/api/v1/alerts | ConvertFrom-Json | Select-Object -ExpandProperty data | Select-Object -ExpandProperty alerts | Where-Object { $_.state -eq 'firing' }
```

### Narasi Lengkap Siap Baca

> **[00:00 – 02:30 | Benang Merah Satu Data dari Hulu ke Hilir]**
> "Kita tiba di **Kriteria 11: Completeness** dan **F-20 (Demo dan laporan)**. Poin terpenting dari SkyPulse adalah **tidak ada komponen yang berdiri sendiri**. Mari kita buktikan dengan melacak satu pesawat nyata yang sama dari API `/api/v1/flights/active`.
>
> Kita ambil kode `icao24` milik pesawat tersebut. Data posisi pesawat inilah yang:
> 1. Diambil oleh `producer` dari OpenSky setiap 30 detik dan diarsipkan mentah ke **Bronze** (`flight_events_raw.jsonl`).
> 2. Dialirkan lewat **Redpanda**, dideduplikasi serta dicek kualitasnya oleh `consumer` ke **Silver** dan **Gold**.
> 3. Dibaca ulang oleh `scheduler` (**Batch**) untuk menyusun transisi dan melatih model **Isolation Forest** (**ML**).
> 4. Disajikan secara aman melalui **FastAPI** (HTTP lokal dan TLS proxy HTTPS) hingga muncul bergerak di peta interaktif **Dashboard React**.
> 5. Dan seluruh ekosistemnya diawasi oleh **Prometheus, Grafana, Alertmanager, Webhook, dan Telegram**."
>
> **[02:30 – 04:30 | Manfaat Use Case & Cek Kesehatan Akhir]**
> "Mengapa use case ini bermanfaat? Karena menggabungkan kebutuhan *streaming* (memantau kepadatan dan posisi lalu lintas udara Indonesia secara real-time) dengan *batch & ML* (mendeteksi pola transisi kinematika yang tidak wajar dari akumulasi histori) dalam satu tema yang utuh.
>
> Seperti terlihat pada `docker compose ps` dan endpoint alert Prometheus, pasca-demo seluruh layanan kembali aktif dan tidak ada alert yang tertinggal dalam status `firing`."
>
> **[04:30 – 07:30 | Kelengkapan Artefak & Penutup — F-20]**
> "Seluruh dokumentasi pendukung—mulai dari laporan proyek (`Template_Laporan_DABD.docx`), narasi presentasi (`docs/Narasi_Presentasi_SkyPulse_DABD.md`), lima ADR, runbook, keamanan, indeks bukti F-01 sampai F-20, hingga hasil pengujian terbaru (38 passed, coverage 66%), profiling before/after tuning, dan skrip backup/restore—sudah tersimpan lengkap di repository.
>
> Terima kasih sudah menyimak demonstrasi lengkap platform data **SkyPulse**. Semua batasan dan risiko kami nyatakan secara jujur dan terdokumentasi agar proyek ini tidak hanya berjalan saat demo, tetapi juga dapat direproduksi dan dievaluasi secara objektif. Wassalamualaikum warahmatullahi wabarakatuh."

---

## Checklist Pasca-Rekaman

- [ ] Pastikan `fdp-producer` dan `fdp-api` kembali `Up` setelah simulasi alert.
- [ ] Pastikan tidak ada alert berstatus `firing` di `http://localhost:9090/alerts`.
- [ ] Cek kembali audio dan keterbacaan teks terminal/editor di hasil rekaman (terutama di Kriteria 2, 4, 8, dan 10).
- [ ] Pastikan tidak ada isi file `.env` (API key / Bot Token / password DB) yang terekam secara tidak sengaja di layar.
