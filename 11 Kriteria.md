# Panduan Pembuktian & Narasi Presentasi — 11 Kriteria SkyPulse

Dokumen ini berisi langkah pembuktian praktis (perintah PowerShell, URL lokal, dan file bukti) beserta **narasi siap baca** untuk ke-11 kriteria penilaian pada project **SkyPulse** (Platform Data Penerbangan OpenSky wilayah Indonesia).

---

## Persiapan Sebelum Demo

1. Pastikan seluruh 13 container Docker berjalan (`fdp-postgres`, `fdp-api`, dan `fdp-redpanda` berstatus `healthy`).
2. Pastikan dashboard web sudah jalan di `http://localhost:5173`.
3. Buka beberapa tab browser lebih awal:
   - Dashboard: `http://localhost:5173`
   - API Docs (HTTP): `http://localhost:8000/docs`
   - Webhook / Alert Swagger: `http://localhost:9001/docs`
   - Prometheus Targets: `http://localhost:9090/targets`
   - Prometheus Alerts: `http://localhost:9090/alerts`
   - Alertmanager: `http://localhost:9093`
   - Grafana: `http://localhost:3000`
4. Siapkan aplikasi **Telegram** untuk menunjukkan notifikasi alert masuk secara real-time.

---

## 1. Perancangan Arsitektur Pipeline (Bobot: 5)

**Indikator:** alur end-to-end dan konsistensi integrasi; topologi, service boundaries, volume/network; trade-off, failure path, dan ADR.

**Bukti utama:**
- `README.md` (diagram alur aktif)
- `docker-compose.yml` (13 service, isolasi network `backend` & `frontend`, volume persisten, resource limit)
- `docs/adr/ADR-001.md` s.d. `ADR-005.md`

**Langkah pembuktian:**
```powershell
docker compose ps --all --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
```
Tunjukkan diagram alur di `README.md` dan buka salah satu file ADR di `docs/adr/`.

**Output yang diharapkan:** 13 container berstatus `Up`, dengan `fdp-api`, `fdp-postgres`, dan `fdp-redpanda` berstatus `healthy`. Port internal di-bind ke `127.0.0.1`, sedangkan akses HTTPS melewati `fdp-tls-proxy` (`8443`).

**Narasi:**
> "Pada kriteria pertama, SkyPulse dirancang dengan arsitektur end-to-end berbasis **Lambda/dual-path** menggunakan satu sumber data, yaitu OpenSky wilayah Indonesia. Data masuk melalui jalur **streaming** ke Redpanda lalu diproses consumer ke layer Silver dan Gold untuk live tracking, sekaligus diarsipkan ke Bronze untuk diproses ulang secara **batch** terjadwal guna menghitung deteksi anomali lintasan. Seluruh komponen dipisahkan ke dalam 13 container Docker dengan batas jaringan `backend` dan `frontend`, volume persisten, serta batas resource. Setiap keputusan desain penting—seperti pemilihan format Parquet berversi, broker Redpanda, dan batas wilayah Indonesia—kami dokumentasikan lengkap beserta trade-off dan jalur kegagalannya pada ADR-001 sampai ADR-005."

---

## 2. Batch Processing (Bobot: 10)

**Indikator:** batch ingestion + transform terjadwal; retry, idempotent rerun, backfill; correctness test dan run metadata.

**Bukti utama:**
- `src/batch/scheduler.py` (penjadwalan batch anomali Indonesia dari arsip Bronze)
- `src/batch/transform.py` (`--policy merge|replace`, `--backfill-start`, `--backfill-end`, `--retry`)
- `src/common/storage.py` (snapshot Parquet berversi)
- `tests/unit/test_improvements.py` (`test_write_policy_merge_vs_replace`, `test_backfill_window_filters_event_time`)

**Langkah pembuktian:**

Jalankan batch terjadwal secara manual
```powershell
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
```
Cek metadata run terbaru di lineage
```powershell
Get-Content data\lineage\lineage.jsonl -Tail 1
```
Jalankan unit test policy & backfill
```powershell
.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/unit/test_improvements.py -k "policy or backfill"
```

**Output yang diharapkan:** `run_once()` mengembalikan status `PROTOTYPE_READY` dengan jumlah `scanned_states`, `transition_count`, dan `anomaly_count`. Menjalankan ulang pada data yang sama menghasilkan output konsisten (idempoten). Unit test policy dan backfill lulus.

**Narasi:**
> "Untuk batch processing, `scheduler` secara berkala membaca ulang arsip Bronze `flight_events_raw.jsonl` untuk menghitung transisi posisi dan menyusun laporan anomali Gold. Pada lapisan transformasi `transform.py`, kami menyediakan kebijakan penulisan `--policy merge` (upsert berdasarkan business key) dan `--policy replace` (menimpa snapshot terbaru sambil mempertahankan versi lama), dukungan rentang `--backfill-start` hingga `--backfill-end`, serta mekanisme `--retry`. Kegagalan pada batch juga terhubung ke metrik `measure_job` sehingga otomatis memicu alert `BatchJobFailed` bila terjadi error. Seluruh perilaku merge, replace, dan filter jendela backfill telah kami verifikasi melalui unit test."

---

## 3. Stream Processing (Bobot: 10)

**Indikator:** broker/consumer end-to-end dan offsets; event-time, lateness/window; dedup/replay/fault recovery; throughput dan lag/freshness.

**Bukti utama:**
- `src/streaming/stream_producer.py` (polling OpenSky tiap 30 detik → Bronze → Redpanda)
- `src/streaming/stream_consumer.py` (dedup SQLite, event-time lateness, DLQ, `_safe_commit`, metrik lag & freshness)
- `data/state/consumer_offsets.json` dan `data/state/dedup.sqlite3`
- `tests/integration/test_backfill_recovery.py`

**Langkah pembuktian:**

Cek log producer dan pastikan consumer bersih tanpa CommitFailedError
```powershell
docker logs --tail 5 fdp-producer
```
```powershell
docker logs --tail 10 fdp-consumer
```

Cek metrik lag dan freshness langsung dari consumer
```powershell
docker exec fdp-consumer python -c "import urllib.request; print('\n'.join(l for l in urllib.request.urlopen('http://localhost:9001/metrics').read().decode().splitlines() if 'fdp_stream_lag' in l or 'fdp_ingest_freshness' in l))"
```

Cek file offset tersimpan
```powershell
Get-Content data\state\consumer_offsets.json
```

Jalankan test integrasi replay & karantina late event
```powershell
.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/integration/test_backfill_recovery.py
```

**Output yang diharapkan:** Producer terus mem-poll, consumer tidak mencatat `CommitFailedError`, nilai `fdp_ingest_freshness_seconds` rendah saat producer aktif (dan terus bertambah secara akurat saat producer berhenti), serta seluruh integration test replay lulus.

**Narasi:**
> "Di sisi streaming, producer mengambil posisi pesawat OpenSky khusus wilayah Indonesia, menyimpannya ke Bronze sebagai arsip permanen, lalu mengirimkannya ke broker Redpanda. Consumer membaca event tersebut secara end-to-end dengan proteksi lengkap: deduplikasi tahan restart menggunakan SQLite, kebijakan event-time lateness agar event yang terlalu terlambat masuk ke DLQ, serta mekanisme `_safe_commit` yang hanya melakukan commit ketika ada data baru sehingga tahan terhadap rebalance tanpa memicu `CommitFailedError`. Metrik lag dan freshness diperbarui di setiap iterasi poll—sehingga jika aliran data berhenti, nilai freshness langsung naik dan bisa ditangkap oleh sistem alerting. Selain itu, seluruh data dapat di-replay dari Bronze secara independen tanpa bergantung pada broker."

---

## 4. Integrasi dengan Machine Learning (Bobot: 10)

**Indikator:** dataset provenance dan split tanpa leakage; baseline, candidate, tracking/model version; inference di pipeline; validasi/monitoring.

**Bukti utama:**
- `src/ml/detect_anomalies.py`
- `data/gold/opensky_anomaly_report.json`
- `data/gold/opensky_isolation_forest.pkl`
- Endpoint `POST /api/v1/ml/anomaly-inference` (RBAC operator)

**Langkah pembuktian:**

Tampilkan metadata model, perbandingan baseline, dan distribusi skor/drift
```powershell
$r = Get-Content data\gold\opensky_anomaly_report.json -Raw | ConvertFrom-Json
[pscustomobject]@{
  status          = $r.status
  model_version   = $r.model_version
  dataset_version = $r.dataset_version
  transitions     = $r.transition_count
  anomalies       = $r.anomaly_count
} | Format-List
$r.model_comparison | Format-List
$r.score_distribution | Format-List
```
Kemudian buka `http://localhost:8000/docs` → **`POST /api/v1/ml/anomaly-inference`**, masukkan header `X-API-Key` milik `operator`, dan uji satu transisi posisi Indonesia.

**Output yang diharapkan:** Tersedia `model_version` (`opensky-iforest-v1`), `dataset_version` (hash SHA-256 dataset), perbandingan dengan baseline robust z-score (jumlah flagged, overlap, Jaccard), distribusi skor (`mean`, `p95`, `p99`, `drift_vs_previous`), serta respons inferensi real-time dari API.

**Narasi:**
> "Untuk integrasi Machine Learning, kami membangun deteksi anomali pola lintasan tanpa label menggunakan **Isolation Forest** dari 6 fitur kinematika transisi pesawat. Setiap run mencatat asal data melalui `dataset_version` (hash fingerprint) dan `model_version`, lalu menyimpan artefak model untuk inferensi langsung di pipeline melalui endpoint `POST /api/v1/ml/anomaly-inference`. Sebagai pembanding, kami menyertakan **baseline statistik robust z-score (median/IQR)** untuk mengukur tingkat kesepakatan (overlap dan indeks Jaccard) terhadap Isolation Forest. Karena belum tersedia label insiden resmi, kami jujur menyatakan bahwa precision/recall belum dapat dihitung—sehingga keluaran model diposisikan sebagai kandidat statistik untuk peninjauan, dan kami memantau perilakunya lewat distribusi skor (`mean`, `p95`, `p99`) serta metrik drift antar-run di Prometheus."

---

## 5. Visualisasi & Dashboard (Bobot: 10)

**Indikator:** KPI/business question dan filter; reconciliation dengan serving mart; freshness, ML insight dan keterbacaan.

**Bukti utama:**
- Dashboard React: `http://localhost:5173` (`web-dashboard/src/App.jsx`)
- Endpoint API: `GET /api/v1/ml/overview` dan `GET /api/v1/flights/active`

**Langkah pembuktian:**
1. Buka `http://localhost:5173`, tunjukkan KPI pesawat aktif, freshness data, peta posisi live Indonesia, filter, dan tab insight ML.
2. Rekonsiliasi angka KPI dashboard dengan response API:
   ```powershell
   $k = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
   curl.exe -s -H "X-API-Key: $k" http://localhost:8000/api/v1/ml/overview | ConvertFrom-Json | Select-Object scope, live, @{n='transitions';e={$_.batch.transition_count}}, @{n='anomalies';e={$_.batch.anomaly_count}}
   ```

**Output yang diharapkan:** Jumlah pesawat aktif (`live.count`), freshness, serta ringkasan batch (`transition_count`, `anomaly_count`) di dashboard cocok dengan respons API `/api/v1/ml/overview`.

**Narasi:**
> "Dashboard SkyPulse dibangun dengan React untuk menjawab kebutuhan pemantauan operasional wilayah udara Indonesia secara cepat. Di halaman utama terlihat empat komponen kunci: jumlah pesawat aktif, indikator kesegaran data (freshness), peta live ADS-B dengan filter wilayah/status, serta tab khusus insight Machine Learning yang menampilkan kandidat anomali beserta penjelasan fitur paling menyimpang dari median batch. Seluruh angka yang tampil di dashboard ditarik langsung dari FastAPI dan serving mart Gold, sehingga saat kami bandingkan langsung dengan output `/api/v1/ml/overview`, nilainya konsisten dan dapat direkonsiliasi."

---

## 6. Monitoring & Logging (Bobot: 10)

**Indikator:** metrics infra/pipeline; structured logging dan error diagnosis; correlation/run ID; operasi/dashboard.

**Bukti utama:**
- Prometheus Targets: `http://localhost:9090/targets`
- Grafana Operations Dashboard: `http://localhost:3000` (`monitoring/grafana/dashboards/sky-pulse-operations.json`)
- Structured logs: `logs/structured.jsonl`
- Metrik custom di `src/common/metrics.py`

**Langkah pembuktian:**
1. Buka `http://localhost:9090/targets` → tunjukkan kelima job (`fdp-api`, `fdp-consumer`, `fdp-producer`, `fdp-scheduler`, `fdp-webhook`) berstatus **`UP`**.
2. Buka `http://localhost:3000` → tunjukkan dashboard operasional Grafana.
3. Tunjukkan structured log dengan `run_id`:
   ```powershell
   Get-Content logs\structured.jsonl -Tail 5
   ```

**Output yang diharapkan:** Semua target Prometheus `UP`, panel Grafana terisi metrik, dan setiap baris log berbentuk JSON terstruktur lengkap dengan `timestamp`, `severity`, `service`, `run_id`, dan `message`.

**Narasi:**
> "Seluruh layanan SkyPulse—API, producer, consumer, scheduler, dan webhook receiver—mengekspos metrik Prometheus dan di-scrape secara terpusat. Metrik yang dipantau mencakup throughput event, lag stream, freshness data, error API, durasi job, kualitas data, hingga metrik monitoring ML seperti rasio anomali dan drift skor. Untuk diagnosis gangguan, seluruh log dicatat dalam format **JSON terstruktur** di `logs/structured.jsonl` dengan field `run_id` sebagai correlation ID agar satu eksekusi pipeline mudah ditelusuri lintas komponen. Visualisasi operasional tersedia langsung di dashboard Grafana."

---

## 7. Alerting System (Bobot: 10)

**Indikator:** tiga alert dengan threshold bermakna; severity, routing, runbook; test trigger/delivery/resolve.

**Bukti utama:**
- `monitoring/prometheus/alert_rules.yml` (3 alert: `BatchJobFailed`, `StreamLagOrFreshnessHigh`, `ServiceResourceUnhealthy`)
- `monitoring/alertmanager/alertmanager.yml` (routing, `group_wait`, `repeat_interval`, `send_resolved: true`)
- `src/monitoring/webhook_receiver.py` (mencatat riwayat + meneruskan ke **Telegram Bot API**)
- `docs/RUNBOOK.md` (anchor runbook untuk setiap alert + panduan setup Telegram)
- `evidence/alerts/alert_history.jsonl` dan `evidence/alerts/alert_timeline.json`

**Langkah pembuktian:**
1. **Bukti end-to-end asli (`ServiceResourceUnhealthy`):**
   ```powershell
   docker compose stop api
   # Tunggu ~3-4 menit, pantau http://localhost:9090/alerts -> FIRING -> notif Telegram masuk
   docker compose start api
   # Tunggu sampai normal -> notif Telegram RESOLVED masuk
   ```
2. **Bukti end-to-end asli (`StreamLagOrFreshnessHigh`):**
   ```powershell
   docker compose stop producer
   # Tunggu ~7 menit (freshness > 300s + for: 2m) -> FIRING -> notif Telegram masuk
   docker compose start producer
   # Tunggu data masuk -> notif Telegram RESOLVED masuk
   ```
3. **Bukti cepat (`BatchJobFailed` / simulasi webhook):**
   Buka `http://localhost:9001/docs` → **`POST /alerts`** (kolom JSON sudah terisi contoh default) → klik **Execute**.
4. **Cek riwayat delivery:**
   ```powershell
   curl.exe -s http://localhost:9001/alerts/history?limit=5
   ```

**Output yang diharapkan:** Pesan **`[FIRING]`** dan **`[RESOLVED]`** masuk ke Telegram lengkap dengan severity, owner, threshold, waktu, dan link runbook. Di `alert_history.jsonl` tercatat `"telegram": "delivered"`.

**Narasi:**
> "Sistem alerting kami menghubungkan **Prometheus → Alertmanager → Webhook Receiver → Telegram Bot**. Ada tiga alert utama dengan threshold dan durasi tunggu yang bermakna: `BatchJobFailed` (`critical`, 1 menit), `StreamLagOrFreshnessHigh` (`warning`, lag > 120 detik atau freshness > 300 detik selama 2 menit), dan `ServiceResourceUnhealthy` (`critical`, CPU > 90%, RAM > 1500 MB, atau API down selama 3 menit). Setiap alert memiliki label severity, owner, dan tautan langsung ke prosedur penanganan di `RUNBOOK.md`. Ketika masalah muncul, Telegram menerima pesan `[FIRING]`, dan saat layanan pulih, Alertmanager otomatis mengirim `[RESOLVED]`. Seluruh jejak pengiriman juga tersimpan di `alert_history.jsonl`."

---

## 8. Keamanan Data (Bobot: 10)

**Indikator:** authentication + role separation; setup secret store dan TLS/network isolation; audit/classification; unauthorized access test.

**Bukti utama:**
- `src/serving/api.py` (autentikasi `X-API-Key` + RBAC `viewer`/`operator`/`admin`)
- `config/init_db.sql` & `config/init_db.sh` (3 role DB; password dari `.env`, bukan hardcoded di Git)
- `config/nginx/tls-proxy.conf` (`fdp-tls-proxy`, TLS 1.2/1.3 di `https://localhost:8443`)
- `docker-compose.yml` (semua port internal di-bind ke `127.0.0.1`)
- `logs/audit.jsonl` dan `docs/SECURITY.md`

**Langkah pembuktian:**

1. Uji akses tanpa API key (harus 401)
```powershell
curl.exe -s -o NUL -w "noauth:%{http_code}`n" http://localhost:8000/api/v1/flights/active
```

2. Uji akses HTTPS via TLS proxy (harus HEALTHY)
```powershell
curl.exe -s -k https://localhost:8443/api/v1/health
```

3. Uji pemisahan role: viewer mencoba endpoint operator (harus 403)
```powershell
$v = (Select-String -Path .env -Pattern '^FDP_API_KEY_VIEWER=(.*)').Matches.Groups[1].Value
curl.exe -s -o NUL -w "viewer_on_operator:%{http_code}`n" -X POST -H "X-API-Key: $v" -H "Content-Type: application/json" -d "{}" http://localhost:8000/api/v1/ml/anomaly-inference
```

4. Cek jejak audit
```powershell
Get-Content logs\audit.jsonl -Tail 3
```

**Output yang diharapkan:** `noauth:401`, respons `HEALTHY` melalui HTTPS port `8443`, `viewer_on_operator:403` (atau `422` bila body tidak lengkap setelah lolos cek role — pastikan cek memakai body valid untuk menunjukkan `403` murni), dan request tercatat di `logs/audit.jsonl`.

**Narasi:**
> "Aspek keamanan diterapkan berlapis. Pertama, setiap endpoint data dilindungi autentikasi `X-API-Key` dengan pemisahan peran `viewer`, `operator`, dan `admin`—terbukti akses tanpa kunci ditolak dengan status `401` dan `viewer` tidak diizinkan menjalankan inferensi operator. Kedua, seluruh kredensial API, token Telegram, dan password role database dipisahkan ke `.env` yang tidak masuk ke Git (lewat `config/init_db.sh`). Ketiga, semua port database, broker, API, dan monitoring di-bind ke `127.0.0.1` dengan isolasi network Docker, dan akses terenkripsi disediakan melalui reverse proxy Nginx TLS 1.2/1.3 pada `https://localhost:8443`. Terakhir, setiap akses dicatat di `logs/audit.jsonl` dan seluruh risiko tersisa (seperti sertifikat self-signed untuk demo lokal) terdokumentasi terbuka di `docs/SECURITY.md`."

---

## 9. Governance Big Data (Bobot: 10)

**Indikator:** data quality + quarantine; metadata & lineage; ownership/retention.

**Bukti utama:**
- `config/quality_rules.json` dan `src/common/quality.py`
- `evidence/quality/` (laporan kualitas data)
- `data/silver/dlq_events.parquet` (karantina event invalid/late)
- `data/lineage/catalog.json` (katalog, owner, klasifikasi, retensi)
- `data/lineage/lineage.jsonl` dan `src/common/lineage.py`

**Langkah pembuktian:**
```powershell
# Cek katalog ownership & retention
Get-Content data\lineage\catalog.json

# Cek lineage terbaru (terlihat version, row_count, dan sha256 nyata)
Get-Content data\lineage\lineage.jsonl -Tail 2

# Cek daftar laporan quality gate
Get-ChildItem evidence\quality | Select-Object Name
```

**Output yang diharapkan:** Katalog mencantumkan owner, klasifikasi, skema, serta kebijakan retensi Bronze (90 hari), Silver (180 hari), dan Gold (365 hari). Lineage mencatat input → job → output beserta `version`, `row_count`, dan `sha256` nyata pada file Silver dan Gold.

**Narasi:**
> "Pada sisi governance, setiap event yang masuk wajib melewati **quality gate** berbasis aturan di `config/quality_rules.json`, termasuk pengecekan kelengkapan field, rentang koordinat, dan geofence wilayah Indonesia. Data yang gagal validasi atau datang melewati batas keterlambatan tidak dibuang diam-diam, melainkan dikarantina ke **DLQ** (`silver.dlq_events`) dan laporan kualitasnya disimpan di `evidence/quality/`. Selain itu, kami mengelola katalog metadata berisi owner, klasifikasi data, skema, serta kebijakan retensi tiap layer di `catalog.json`. Seluruh pergerakan data dari Bronze hingga Silver dan Gold terekam dalam `lineage.jsonl` lengkap dengan versi snapshot, jumlah baris, dan checksum SHA-256."

---

## 10. Dokumentasi & Reproducibility (Bobot: 5)

**Indikator:** runbook dan deployment guide; versioned repo, tests, evidence index; presentasi/demonstrasi.

**Bukti utama:**
- `README.md`, `docs/RUNBOOK.md`, `docs/DEMO_SCRIPT.md`, `docs/EVIDENCE_INDEX.md`, `docs/SECURITY.md`
- `requirements.txt`, `Dockerfile`, `docker-compose.yml`
- `tests/` dan `evidence/test_output.txt`

**Langkah pembuktian:**
```powershell
.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --cov=src --cov-report=term
```

**Output yang diharapkan:** **33 tes lulus** (`100%` passing) dengan coverage sekitar **61%**, serta seluruh panduan deployment, runbook, dan indeks bukti tersimpan rapi dalam satu repository.

**Narasi:**
> "Agar project ini mudah direproduksi dan dioperasikan ulang, seluruh kode, konfigurasi Docker, dependensi `requirements.txt`, hingga panduan operasional disatukan dalam repository ini. Dokumentasi mencakup `README.md` untuk deployment lokal, `RUNBOOK.md` untuk penanganan insiden dan setup notifikasi Telegram, `DEMO_SCRIPT.md` untuk alur demo, serta `EVIDENCE_INDEX.md` yang memetakan setiap requirement ke file buktinya. Kualitas kode diverifikasi melalui suite automated test dengan hasil 33 tes lulus dan coverage 61% yang arsipnya tersimpan di `evidence/test_output.txt`."

---

## 11. Completeness (Bobot: 10)

**Indikator:** semua teknologi terintegrasi baik; use case bermanfaat; batch, stream, dan ML memakai data yang saling mendukung dalam satu tema yang sama.

**Langkah pembuktian:**
Tunjukkan keterkaitan satu data pesawat yang sama (**OpenSky wilayah Indonesia**) dari ujung ke ujung:
1. Diambil oleh `producer` → masuk **Bronze** (`flight_events_raw.jsonl`).
2. Dialirkan via **Redpanda** → `consumer` → **Silver/Gold** (live tracking + metrik freshness).
3. Dibaca ulang oleh `scheduler` (**Batch**) → melatih **Isolation Forest + baseline** (**ML**).
4. Disajikan oleh **FastAPI** (HTTP & TLS) → ditampilkan di **Dashboard React**.
5. Diawasi oleh **Prometheus + Grafana + Alertmanager + Telegram**.

**Narasi:**
> "Sebagai penutup, seluruh teknologi pada SkyPulse tidak berdiri sendiri-sendiri sebagai komponen terpisah, melainkan saling terhubung dalam satu use case yang utuh dan bermanfaat: **pemantauan lalu lintas dan deteksi anomali lintasan penerbangan wilayah Indonesia**. Data yang sama dari OpenSky mengalir ke jalur stream untuk pemantauan real-time, diarsipkan di Bronze untuk pemrosesan ulang batch dan pelatihan model Machine Learning, disajikan kembali lewat API aman dan dashboard interaktif, serta dijaga oleh monitoring, logging, governance, dan alerting otomatis ke Telegram."

---

## Checklist Pasca-Demo

- Pastikan `fdp-producer` dan `fdp-api` kembali menyala setelah simulasi alert:
  ```powershell
  docker compose start producer api
  ```
- Pastikan tidak ada alert yang masih `firing` di `http://localhost:9090/alerts`.
