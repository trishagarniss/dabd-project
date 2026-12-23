# Profiling dan Trade-off SkyPulse (F-19)

## Metodologi Pengukuran Konsisten
Skrip `scripts/profile_pipeline.py` menjalankan pengukuran berulang pada perangkat keras lokal yang sama dengan parameter konsisten:
- **Warm-up:** 3 iterasi sebelum pencatatan sampel
- **Sample size:** 30 sampel per skenario (`seed=42`)
- **Input identik:**
  - Batch Parquet snapshot: `data/gold/airport_dimension.parquet` (`4.571` baris)
  - Arsip stream & koordinat geofence: `data/bronze/flight_events_raw.jsonl` (`63.779` event; `4.000` sampel koordinat identik)
  - Serving read API: `GET /api/v1/flights/active?limit=20` (`1.029` baris mart)
  - Online ML inference API: `POST /api/v1/ml/anomaly-inference` (payload transisi Indonesia valid, RBAC `operator`)

## Hasil Sebelum vs Sesudah Tuning (23 Desember 2026)
Diff konfigurasi tersimpan di `evidence/profiling/configuration_diff.diff`, data mentah di `evidence/profiling/raw_metrics.csv`, ringkasan JSON di `evidence/profiling/summary.json`, dan visualisasi grafik di `evidence/profiling/benchmark_chart.png`.

| Metrik | Sebelum Tuning | Sesudah Tuning | Speedup / Catatan |
|---|---|---|---|
| Geofence throughput (`in_indonesia_batch`) | `176.113,7` event/dtk (row-by-row `Point`) | `714.183,7` event/dtk (vectorized `contains_xy`) | **4,06× lebih cepat** |
| Serving read p95 (`GET /api/v1/flights/active`) | `20,74` ms (uncached disk + filter) | `9,02` ms (`st_mtime_ns` cache + vectorized) | **2,30× lebih cepat** |
| Online ML inference (`POST /api/v1/ml/anomaly-inference`) | `p50=18,9` ms / `p95=26,4` ms | `p50=18,09` ms / `p95=25,84` ms | Stabil sub-30 ms |
| Batch Parquet write throughput | `83.398,3` baris/dtk (`policy=replace`) | `73.232,5` baris/dtk (`policy=merge`) | Overhead upsert ~12,2% |
| Stream ingestion freshness (`ingest_time - event_time`) | — | `p50=8,84` dtk / `p95=265,38` dtk | Di bawah watermark `300` dtk |
| Ukuran data (`data/bronze` + `silver` + `gold`) | — | `64,83` MB total (`39,14` MB Bronze) | Aman di profil Compact |

## Analisis Bottleneck dan Trade-off
1. **Evaluasi Poligon Geospasial (`indonesia.geojson`, 441 KB):** Alokasi objek Python `Point(lon, lat)` per baris menjadi bottleneck utama saat memfilter ribuan state pesawat. Vektorisasi C/NumPy melalui `shapely.contains_xy` memangkas overhead Python dan meningkatkan throughput **4,06×** dengan hasil boolean yang identik.
2. **I/O Pembacaan Mart pada Layer Serving:** Membaca ulang Parquet dan memfilter geofence pada setiap HTTP GET menggandakan latensi p95. Cache memori berbasis `st_mtime_ns` menurunkan p95 sebesar **2,30×** sekaligus otomatis melakukan invalidasi tepat saat snapshot Parquet baru ditulis ke disk.
3. **Kebijakan `merge` vs `replace`:** `policy="merge"` membutuhkan pembacaan snapshot sebelumnya dan deduplikasi kunci bisnis berdasarkan `updated_at`, sehingga ~12% lebih lambat dibanding `policy="replace"`, namun wajib dipertahankan demi idempotensi incremental dan backfill.
4. **Tail Freshness OpenSky Publik:** Median freshness sangat rendah (`8,84` detik), tetapi ekor `p95` mencapai `265,38` detik akibat sifat jaringan sensor ADS-B crowdsourced OpenSky. Hal ini memvalidasi pemilihan `FDP_ALLOWED_LATENESS_SEC=300` detik tepat di atas distribusi normal p95.
