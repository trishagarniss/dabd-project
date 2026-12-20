# Profiling dan trade-off SkyPulse

## Pengukuran yang tersedia

Skrip `scripts/profile_pipeline.py` dan bukti pada `evidence/profiling/` merekam throughput penyimpanan, freshness event, latensi serving, serta penggunaan resource. Artefak lama tersebut berasal dari eksekusi bertanggal 21 November 2026 dan bukan pengukuran endpoint inferensi anomali yang baru ditambahkan.

## Pengukuran yang perlu diulang untuk versi saat ini

1. Jalankan producer dan scheduler agar input berasal dari alur OpenSky aktif.
2. Catat throughput pembentukan transisi, waktu pelatihan, ukuran artefak, serta latensi endpoint `POST /api/v1/ml/anomaly-inference`.
3. Laporkan p50 dan p95 dari beberapa puluh request dengan input valid yang sama, beserta penggunaan CPU/memori.
4. Catat freshness terpisah dari waktu pengambilan data dan waktu inferensi.

Sebelum pengukuran ulang, gunakan angka lama hanya sebagai konteks historis dan jangan menganggapnya sebagai hasil performa model aktif.

## Trade-off

- Isolation Forest tanpa label bisa mulai dipakai untuk penapisan, tetapi tidak menghasilkan metrik kualitas berlabel.
- Arsip Bronze mendukung replay dan batch, dengan biaya baca ulang sebanding ukuran arsip.
- Penyimpanan artefak lokal sederhana untuk demo, tetapi membutuhkan backup dan pencatatan versi yang disiplin.
- Redpanda memisahkan producer dan consumer serta mendukung replay; broker tetap perlu dipantau.
