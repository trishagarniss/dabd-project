# Skrip Demo SkyPulse

## Gambaran sistem

SkyPulse mengumpulkan state pesawat OpenSky yang terdeteksi di wilayah Indonesia. Producer meminta data setiap 30 detik, menyimpan event mentah ke Bronze, lalu menerbitkannya ke Redpanda. Consumer menyediakan keadaan terkini; scheduler membaca arsip Bronze untuk membentuk transisi dan memperbarui analisis Isolation Forest. API dan dashboard menyajikan hasil live serta batch.

## 1. Jalankan platform

```powershell
Copy-Item .env.example .env
docker compose up -d --build
docker compose ps
```

Buka dashboard `http://localhost:5173`, API docs `http://localhost:8000/docs`, dan pastikan API merespons pada `GET /api/v1/health`.

## 2. Tampilkan jalur stream dan batch

```powershell
docker compose logs --tail=30 producer
docker compose logs --tail=30 consumer
docker compose exec scheduler python -c "from src.batch.scheduler import run_once; print(run_once())"
```

Perlihatkan Bronze sebagai arsip event, status pesawat live, dan ringkasan batch. Interval pengambilan stream bawaan 30 detik; batch bawaan 86.400 detik dan dapat dijalankan manual.

## 3. Tampilkan hasil model

Lihat tab analisis lintasan pada dashboard atau buka `GET /api/v1/ml/anomalies`. Jelaskan jumlah transisi, jumlah kandidat, parameter, dan alasan fitur. Kandidat adalah pola statistik untuk ditinjau, bukan pernyataan bahaya.

Artefak model dibuat oleh batch setelah sedikitnya 100 transisi valid. Berkasnya `data/gold/opensky_isolation_forest.pkl`; laporan mencatat versi model dan fingerprint dataset.

## 4. Uji inferensi satu transisi

Jalankan batch agar artefak tersedia, lalu gunakan Swagger atau request API dengan kunci operator dari `.env`:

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

Kirim ke `POST /api/v1/ml/anomaly-inference` menggunakan role operator. Respons memuat status, skor keputusan, versi model/dataset, dan waktu inferensi. Koordinat harus berada di Indonesia; role viewer tidak memiliki hak untuk melakukan inferensi.

## 5. Observability dan pemulihan

- Grafana: `http://localhost:3000`
- Metrik: `GET /api/v1/metrics`
- Bukti kualitas, alert, backup, restore, dan test: lihat `docs/EVIDENCE_INDEX.md`.
- Prosedur operasi: `docs/RUNBOOK.md`.

## Batas interpretasi

Model belum memiliki label insiden tervalidasi. Karena itu precision, recall, dan F1 belum dapat dihitung; inferensi dipakai untuk membantu peninjauan data, bukan untuk keputusan keselamatan.
