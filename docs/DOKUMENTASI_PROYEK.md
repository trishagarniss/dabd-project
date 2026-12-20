# Dokumentasi Proyek SkyPulse

SkyPulse mengolah data posisi pesawat OpenSky di wilayah Indonesia. Producer mengambil state secara berkala, menyimpan event mentah ke Bronze, dan mengirimkannya ke Redpanda. Consumer memperbarui tampilan live; job batch membaca arsip Bronze untuk membentuk transisi lintasan dan menjalankan Isolation Forest.

## Cakupan fungsional

- Peta dan daftar state pesawat yang terdeteksi di Indonesia.
- Arsip posisi dan ringkasan penerbangan OpenSky di bandara Indonesia.
- Transformasi data, quality gate, replay, dan penyimpanan Bronze/Silver/Gold.
- Deteksi pola lintasan yang jarang dengan Isolation Forest tanpa label.
- API serving, inferensi operator, lineage, audit, metrik, dan dashboard.

## Siklus data dan model

1. Producer mengambil `/states/all` sesuai interval konfigurasi dan menyaring cakupan Indonesia.
2. Event mentah ditulis ke Bronze, lalu dipublikasikan ke Redpanda.
3. Consumer memvalidasi event, menangani duplikasi dan keterlambatan, serta menyajikan keadaan live.
4. Scheduler membaca arsip Bronze, membentuk transisi valid per pesawat, melatih model, dan menyimpan laporan serta artefak versi.
5. FastAPI menyajikan ringkasan live/batch dan inferensi satu transisi. Dashboard menampilkan hasil di konteks Indonesia.

## Model dan batas penggunaan

Model memakai enam fitur perubahan posisi, kecepatan, ketinggian, dan arah. Batch terbaru memproses 22.872 transisi dan menandai 229 kandidat. Artefak, versi model, fingerprint dataset, dan waktu pelatihan disimpan. Karena belum ada label insiden tervalidasi, hasil belum bisa dievaluasi memakai precision/recall dan harus dipahami sebagai kandidat statistik untuk ditinjau.

## Menjalankan layanan

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Panduan demonstrasi ada di [DEMO_SCRIPT.md](DEMO_SCRIPT.md), operasi ada di [RUNBOOK.md](RUNBOOK.md), dan laporan lima bab ada di [Laporan_Proyek_SkyPulse.docx](Laporan_Proyek_SkyPulse.docx).
