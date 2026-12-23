# Panduan Narasi Video dan Bukti DOCX SkyPulse

## Tujuan dan cakupan

Dokumen ini menyiapkan naskah rekaman dan urutan tampilan untuk delapan aspek yang sebelumnya dinilai **sudah**: (1) perancangan arsitektur pipeline, (2) batch processing, (3) stream processing, (5) visualisasi dan dashboard, (6) monitoring dan logging, (9) governance Big Data, (10) dokumentasi dan reproducibility, serta (11) completeness. Aspek 4, 7, dan 8 tidak dinarasikan sebagai tuntas karena statusnya masih memiliki batas evaluasi atau implementasi.

Naskah dalam tanda kutip adalah kalimat yang dapat dibacakan. Arahan **Tampilkan** adalah panduan layar untuk video dan sumber gambar/artefak untuk DOCX. Sesuaikan nama tab, status layanan, serta hasil aktual ketika merekam. Jangan menampilkan file `.env`, API key, password, atau informasi pribadi.

## Persiapan rekaman

1. Buka folder proyek `dabd-project` dan siapkan dashboard, dokumentasi, serta terminal.
2. Untuk demonstrasi langsung, jalankan layanan sesuai README atau `docs/DEMO_SCRIPT.md`, lalu periksa `docker compose ps`. Jangan menyebut layanan aktif sebelum status aktual terlihat.
3. Buka dashboard lokal, API docs, Grafana, dan folder `evidence` yang relevan. Jika sebuah layanan tidak aktif, gunakan bukti tangkapan layar atau artefak yang sudah tersimpan dan sebutkan bahwa itu adalah bukti hasil eksekusi sebelumnya.
4. Tutup atau samarkan terminal yang menampilkan kredensial. Hindari memperlihatkan `.env`.
5. Gunakan perpindahan layar sederhana: judul aspek, bukti utama, lalu kembali ke alur end-to-end.

## Alur dan durasi yang disarankan

| Bagian | Isi | Durasi perkiraan |
|---|---|---:|
| Pembukaan | Tujuan dan cakupan demo | 30–45 detik |
| Aspek 1 | Arsitektur pipeline | 1–2 menit |
| Aspek 2 | Batch processing | 1–2 menit |
| Aspek 3 | Stream processing | 1–2 menit |
| Aspek 5 | Dashboard | 1–2 menit |
| Aspek 6 | Monitoring dan logging | 1–2 menit |
| Aspek 9 | Governance data | 1–2 menit |
| Aspek 10 | Dokumentasi dan reproducibility | 1 menit |
| Aspek 11 | Integrasi menyeluruh dan penutup | 45–60 detik |

Durasi bergantung pada kecepatan bicara dan apakah proses langsung dijalankan.

---

## Pembukaan

### Tampilkan

- Halaman judul sederhana: **Demonstrasi Aspek yang Terpenuhi – SkyPulse**.
- Setelah itu, tampilkan dashboard atau diagram arsitektur sebagai konteks.

### Narasi siap dibaca

“Pada video ini saya menjelaskan bukti implementasi beberapa aspek penilaian pada proyek SkyPulse. SkyPulse adalah platform data penerbangan yang mengolah state pesawat dari OpenSky pada cakupan wilayah Indonesia. Sistem menggabungkan pemrosesan stream untuk data yang masuk berkala dan pemrosesan batch untuk pengolahan arsip serta pembaruan hasil analisis.

Saya akan menunjukkan delapan aspek yang telah memiliki bukti implementasi: perancangan arsitektur pipeline, batch processing, stream processing, visualisasi dan dashboard, monitoring dan logging, governance Big Data, dokumentasi dan reproducibility, serta kelengkapan integrasi. Untuk setiap aspek, saya tampilkan artefak atau halaman yang mendukung penjelasan, lalu saya jelaskan perannya dalam proyek.”

### Transisi

“Saya mulai dari gambaran arsitektur, supaya hubungan antarkomponen terlihat sebelum kita masuk ke bukti tiap proses.”

---

## Aspek 1 – Perancangan Arsitektur Pipeline

### Tampilkan

1. Diagram alur sederhana yang dibuat untuk DOCX/video, misalnya:

   `OpenSky → Producer → Bronze → Redpanda → Consumer → data live/API → Dashboard`

   Jalur batch dari arsip ditunjukkan terpisah:

   `Bronze → Batch transform dan quality gate → Silver/Gold → API/analisis → Dashboard`

2. Setelah diagram, buka `docker-compose.yml` hanya pada bagian nama layanan dan network, tanpa membuka `.env`.
3. Jika tersedia, tampilkan ADR yang menjelaskan keputusan arsitektur.

### Narasi siap dibaca

“Aspek pertama adalah perancangan arsitektur pipeline. Data sumber berasal dari OpenSky. Producer mengambil state pesawat secara berkala dan membatasi hasil sesuai cakupan proyek. Event mentah dicatat di Bronze sebagai arsip, kemudian dikirim ke Redpanda. Redpanda berfungsi sebagai broker pesan, yaitu perantara yang memisahkan pengirim data dari proses yang membacanya.

Consumer membaca pesan dari broker untuk memperbarui keadaan penerbangan yang digunakan pada jalur live. Di sisi lain, proses batch membaca arsip Bronze untuk membentuk data hasil transformasi. Data yang lolos pemeriksaan disimpan pada lapisan Silver dan Gold. API mengambil data dari lapisan serving untuk disajikan ke dashboard.

Pemisahan jalur stream dan batch membuat tiap komponen memiliki tanggung jawab yang jelas. Jalur stream mendukung pemrosesan event yang terus masuk, sedangkan jalur batch mengolah kumpulan data dan memperbarui hasil analisis. Pemisahan layanan, jaringan, dan penyimpanan juga membantu proses diagnosis ketika salah satu bagian bermasalah. Keputusan desain penting dicatat dalam ADR agar alasan pemilihan komponen bisa ditelusuri.”

### Keterangan gambar DOCX

**Gambar 1. Arsitektur end-to-end pipeline data SkyPulse.** Diagram memperlihatkan jalur stream dari OpenSky melalui Producer dan Redpanda menuju Consumer serta jalur batch dari Bronze menuju Silver/Gold. API dan dashboard berada pada bagian penyajian hasil.

### Transisi

“Setelah data tersimpan sebagai arsip, bagian berikutnya adalah pengolahan batch yang dapat dijadwalkan dan dijalankan ulang.”

---

## Aspek 2 – Batch Processing

### Tampilkan

1. Potongan `src/batch/scheduler.py` yang menunjukkan penjadwalan dan fungsi eksekusi, bila tersedia.
2. Terminal atau bukti yang memperlihatkan satu pekerjaan batch selesai beserta status dan metadata run.
3. Bukti retry, backfill, atau rerun idempoten dari `evidence/jobs/`, `evidence/replay_*`, atau laporan terkait.
4. Berkas hasil di `data/bronze`, `data/silver`, atau `data/gold` secukupnya. Jangan menampilkan daftar data yang terlalu panjang.

### Narasi siap dibaca

“Aspek kedua adalah Batch Processing. Batch digunakan untuk mengolah data yang sudah terkumpul sebagai satu rangkaian pekerjaan. Pada SkyPulse, scheduler dapat menjalankan pekerjaan secara terjadwal, dan proses tertentu juga dapat dijalankan manual untuk kebutuhan demonstrasi, pemulihan, atau pengolahan ulang.

Pekerjaan batch membaca arsip yang relevan, melakukan transformasi, menerapkan aturan kualitas, lalu menyimpan keluaran ke lapisan berikutnya. Proses ini juga membentuk data transisi penerbangan yang dipakai untuk analisis lintasan dan pembaruan artefak model jika syarat input terpenuhi.

Setiap run memiliki metadata seperti identitas pekerjaan, waktu, dan status, sehingga hasil dapat ditelusuri. Mekanisme retry membantu menjalankan kembali pekerjaan yang mengalami gangguan. Rerun dirancang agar idempoten, yaitu menjalankan input yang sama kembali tidak semestinya menggandakan keluaran. Backfill memungkinkan data pada rentang waktu tertentu diolah ulang ketika diperlukan.

Pada bukti yang ditampilkan, saya memperlihatkan status run dan hasilnya. Saya juga menunjukkan bukti rerun atau backfill untuk menjelaskan bahwa proses batch dapat diulang dan ditelusuri, bukan hanya berjalan sekali tanpa catatan.”

### Keterangan gambar DOCX

**Gambar 2. Eksekusi batch dan metadata run SkyPulse.** Bukti menunjukkan pekerjaan batch, status eksekusi, serta informasi run yang membantu penelusuran hasil.

### Transisi

“Batch mengolah data yang telah terkumpul. Berikutnya saya tunjukkan jalur stream yang menangani event saat data masuk.”

---

## Aspek 3 – Stream Processing

### Tampilkan

1. Log Producer dan Consumer melalui terminal, misalnya `docker compose logs --tail=20 producer` dan `consumer`.
2. Tampilan topik Redpanda atau metadata grup consumer jika tersedia.
3. Contoh event mentah di Bronze tanpa menampilkan data sensitif.
4. Bukti replay pertama dan replay kedua dari `evidence/replay_first_run.json` serta `evidence/replay_second_run_idempotent.json`.

### Narasi siap dibaca

“Aspek ketiga adalah Stream Processing. Producer melakukan polling ke OpenSky secara berkala. Setiap hasil yang memenuhi cakupan proyek dicatat sebagai event mentah di Bronze dan diterbitkan ke topik pada Redpanda. Topik dapat dipahami sebagai aliran pesan tersimpan yang dibaca oleh Consumer.

Consumer mengambil pesan, memeriksa struktur dan waktunya, lalu menerapkan mekanisme deduplikasi. Deduplikasi mencegah event yang sama diproses berulang kali. Sistem juga memiliki penanganan untuk event terlambat dan jalur untuk mengisolasi event yang tidak lolos aturan tertentu. Batas keterlambatan dan aturan kualitas ditentukan oleh konfigurasi proyek.

Arsip Bronze berguna untuk replay, yaitu membaca kembali event yang telah disimpan. Replay mendukung pemulihan atau pengujian ulang. Bukti replay menunjukkan proses pertama memproses event, sedangkan pemutaran ulang berikutnya mengenali duplikasi sesuai mekanisme yang diterapkan.

Di layar ini terlihat log Producer dan Consumer. Log membantu memperlihatkan bahwa pengambilan dan konsumsi data merupakan dua proses yang terpisah, tetapi terhubung melalui broker. Saya juga menunjukkan bukti replay untuk mendukung penjelasan deduplikasi dan pemulihan.”

### Keterangan gambar DOCX

**Gambar 3. Bukti jalur stream Producer, Redpanda, dan Consumer.** Log dan artefak replay memperlihatkan pengiriman event, pembacaan oleh Consumer, serta penanganan pemutaran ulang.

### Transisi

“Data hasil pemrosesan selanjutnya perlu disajikan agar mudah dipahami. Berikutnya saya tunjukkan dashboard.”

---

## Aspek 5 – Visualisasi dan Dashboard

### Tampilkan

1. Dashboard utama pada ukuran layar yang mudah dibaca.
2. KPI dan filter, lalu gunakan satu filter agar perubahan tampilan terlihat.
3. Peta dan tabel/daftar penerbangan yang tersedia.
4. Tab analisis ML, kualitas, atau lineage yang memang tersedia pada build aktif.
5. Jika live data sedang kosong, gunakan tangkapan layar evidence dan beri label sebagai bukti sebelumnya.

### Narasi siap dibaca

“Aspek kelima adalah visualisasi dan dashboard. Dashboard menjadi antarmuka untuk membaca data yang disajikan oleh API. Pada halaman utama, pengguna dapat melihat indikator ringkas, memakai filter, dan memeriksa posisi penerbangan pada peta.

Peta memberi konteks lokasi, sedangkan daftar dan indikator membantu pengguna melihat ringkasan data. Filter membantu mempersempit informasi sesuai kebutuhan. Dashboard juga menyediakan bagian analisis dan informasi pendukung seperti kualitas data atau lineage, sesuai komponen yang aktif pada versi ini.

Saya akan mencoba filter untuk memperlihatkan bahwa kontrol dashboard mengubah data yang ditampilkan. Setelah itu saya buka peta dan tab analisis. Informasi analisis model harus dibaca sebagai kandidat pola statistik untuk ditinjau. Sistem belum memiliki label insiden tervalidasi, sehingga hasilnya tidak boleh dijelaskan sebagai kepastian kejadian atau keputusan keselamatan.”

### Keterangan gambar DOCX

**Gambar 4. Dashboard SkyPulse dengan ringkasan, filter, dan peta penerbangan.** Tampilan menunjukkan cara data serving disajikan kepada pengguna dan menyediakan konteks geografis untuk pemantauan.

**Gambar 5. Tab analisis dan informasi pendukung pada dashboard SkyPulse.** Bagian ini menampilkan hasil analisis atau informasi kualitas/lineage yang tersedia pada versi aplikasi.

### Transisi

“Dashboard menjelaskan sisi pengguna. Untuk melihat kesehatan layanan di belakangnya, saya lanjutkan ke monitoring dan logging.”

---

## Aspek 6 – Monitoring dan Logging

### Tampilkan

1. `GET /api/v1/metrics` melalui browser atau API docs.
2. Grafana dashboard operasional jika layanan aktif.
3. Contoh beberapa baris `logs/structured.jsonl` dan `logs/audit.jsonl`; pastikan tidak ada kredensial.
4. Bila Grafana tidak aktif saat rekaman, tampilkan konfigurasi dashboard dan catat bahwa itu artefak konfigurasi, bukan layar live.

### Narasi siap dibaca

“Aspek keenam adalah Monitoring dan Logging. Monitoring menggunakan metrik untuk mengamati kondisi layanan dan pipeline. API menyediakan endpoint metrics yang dapat dikumpulkan Prometheus. Grafana menampilkan metrik dalam bentuk panel agar kondisi operasional lebih mudah dipahami.

Logging melengkapi metrik. Log terstruktur mencatat kejadian proses dengan format yang lebih mudah ditelusuri, misalnya status pekerjaan, run, atau error. Audit log mencatat aktivitas tertentu yang perlu memiliki jejak pemeriksaan.

Ketika terjadi gangguan, metrik membantu menunjukkan gejala, sedangkan log membantu menelusuri konteks dan penyebabnya. Di layar ini saya memperlihatkan endpoint metrik, dashboard Grafana bila aktif, dan contoh log. Saya tidak menyimpulkan bahwa seluruh kegagalan ingest sudah tertangkap hanya dari keberadaan monitoring; yang saya tunjukkan di sini adalah komponen metrik dan pencatatan yang tersedia.”

### Keterangan gambar DOCX

**Gambar 6. Endpoint metrik dan dashboard operasional SkyPulse.** Metrik yang disediakan API dapat dikumpulkan dan disajikan dalam panel pemantauan.

**Gambar 7. Contoh log terstruktur dan audit.** Log menyediakan konteks operasional dan jejak aktivitas untuk membantu diagnosis serta penelusuran.

### Transisi

“Selain memantau proses, pipeline juga perlu menjaga agar data bermasalah tidak bercampur dengan data yang layak digunakan. Itu masuk ke governance.”

---

## Aspek 9 – Governance Big Data

### Tampilkan

1. `config/quality_rules.json` pada bagian aturan yang aman ditampilkan.
2. Satu laporan kualitas dari `evidence/quality/`.
3. Bukti DLQ atau karantina seperti `data/silver/dlq_events.parquet` melalui ringkasan/metadata, bukan seluruh isi jika besar.
4. `data/lineage/catalog.json` atau endpoint lineage.
5. Konfigurasi retensi snapshot yang relevan.

### Narasi siap dibaca

“Aspek kesembilan adalah governance Big Data. Governance di proyek ini mencakup pemeriksaan kualitas, pemisahan data bermasalah, pencatatan metadata, dan lineage. Quality gate menjalankan aturan untuk menilai data sebelum data digunakan pada proses berikutnya.

Data yang tidak memenuhi aturan dapat dipisahkan ke DLQ atau karantina. Tujuannya agar data tersebut dapat diperiksa tanpa mencemari keluaran utama. Laporan kualitas menyimpan ringkasan hasil pemeriksaan sehingga keputusan menerima atau menahan data bisa ditelusuri.

Metadata dan lineage menjelaskan asal data serta proses yang menghasilkan keluaran. Dengan informasi ini, pengguna dapat menelusuri hubungan antara input, run, dan hasil. Retensi snapshot juga dibatasi agar penyimpanan tidak terus bertambah tanpa kendali.

Saya memperlihatkan konfigurasi aturan kualitas, salah satu laporan, lokasi data karantina, dan katalog lineage. Bukti ini menunjukkan bagaimana kualitas dan asal data dikelola di dalam pipeline.”

### Keterangan gambar DOCX

**Gambar 8. Aturan pemeriksaan kualitas data SkyPulse.** Konfigurasi mendefinisikan pemeriksaan yang digunakan sebelum data diteruskan ke proses berikutnya.

**Gambar 9. Laporan quality gate dan data karantina.** Bukti menunjukkan hasil pemeriksaan dan pemisahan data yang perlu ditinjau.

**Gambar 10. Katalog lineage data SkyPulse.** Metadata lineage membantu menelusuri sumber dan proses pembentukan keluaran.

### Transisi

“Agar proses-proses ini dapat dijalankan dan diperiksa ulang oleh anggota lain, dokumentasi serta bukti pengujian juga disiapkan.”

---

## Aspek 10 – Dokumentasi dan Reproducibility

### Tampilkan

1. `README.md`, `docs/DEMO_SCRIPT.md`, `docs/RUNBOOK.md`, dan `docs/EVIDENCE_INDEX.md` dalam tampilan daftar file.
2. Bagian persiapan atau langkah demo dari runbook.
3. Ringkasan hasil test dari `evidence/test_output.txt`; sebutkan angka hanya sesuai isi file aktual.
4. Struktur direktori yang menunjukkan kode, konfigurasi, evidence, dan docs.

### Narasi siap dibaca

“Aspek kesepuluh adalah dokumentasi dan reproducibility. Proyek menyediakan README untuk pengenalan dan cara menjalankan sistem, skrip demo untuk urutan demonstrasi, serta runbook untuk operasi, diagnosis, replay, backup, dan pemulihan.

Indeks evidence memetakan aspek yang dinilai ke file atau bukti yang tersedia. Struktur proyek juga memisahkan kode sumber, konfigurasi, dokumentasi, data, dan evidence. Pengujian unit dan integrasi membantu memeriksa perilaku bagian sistem secara konsisten.

Dokumentasi ini membuat proses lebih mudah diikuti dan diperiksa ulang. Saat menampilkan hasil test, saya menyebut angka persis seperti yang tertulis pada bukti dan menjelaskan bahwa itu adalah hasil dari eksekusi yang tercatat, bukan hasil baru jika pengujian tidak dijalankan pada saat rekaman.”

### Keterangan gambar DOCX

**Gambar 11. Struktur dokumentasi dan indeks bukti proyek SkyPulse.** Dokumen panduan dan indeks menghubungkan langkah penggunaan dengan artefak implementasi.

**Gambar 12. Ringkasan hasil pengujian proyek.** Output pengujian yang tersimpan menjadi bukti pemeriksaan perilaku sistem pada eksekusi yang tercatat.

### Transisi

“Terakhir, saya rangkum bagaimana komponen tersebut terhubung menjadi satu platform dan bukan berdiri sendiri.”

---

## Aspek 11 – Completeness

### Tampilkan

1. Kembali ke diagram end-to-end pada Gambar 1.
2. Tampilkan bergantian dashboard, endpoint API, dan satu artefak batch/stream yang sudah dijelaskan.
3. Akhiri dengan halaman ringkasan aspek yang ditampilkan.

### Narasi siap dibaca

“Aspek kesebelas adalah completeness atau kelengkapan integrasi. SkyPulse menghubungkan pengambilan data, pemrosesan stream, pemrosesan batch, penyimpanan bertingkat, analisis model, API, dashboard, serta komponen monitoring.

Jalur stream dan batch memiliki peran yang berbeda tetapi mendukung use case yang sama, yaitu pengolahan data penerbangan. Hasil pemrosesan diteruskan ke API dan dashboard agar dapat dibaca pengguna. Komponen monitoring dan dokumentasi membantu operasi serta penelusuran sistem.

Saya kembali ke diagram untuk menunjukkan hubungan dari sumber sampai penyajian. Setelah itu saya tampilkan dashboard dan endpoint API sebagai contoh bahwa hasil proses benar-benar disediakan kepada pengguna. Dengan demikian, kelengkapan proyek terlihat dari keterhubungan antarbagian dalam satu tema dan satu alur data.”

### Keterangan gambar DOCX

**Gambar 13. Integrasi komponen pipeline SkyPulse dari sumber hingga dashboard.** Diagram merangkum hubungan antara ingest, stream, batch, penyimpanan, API, visualisasi, dan monitoring.

### Penutup siap dibaca

“Demikian demonstrasi aspek-aspek SkyPulse yang telah didukung bukti implementasi. Sistem menunjukkan alur pengambilan dan pengolahan data, penyimpanan, penyajian, serta pencatatan operasional. Hasil model digunakan sebagai kandidat statistik untuk ditinjau, dan klaim performa evaluasi hanya dapat dibuat jika tersedia label insiden tervalidasi. Terima kasih.”

## Daftar tangkapan layar yang disarankan untuk lampiran DOCX

Simpan tangkapan layar dengan nama yang konsisten, misalnya `Gambar_01_Arsitektur.png`, `Gambar_02_Batch.png`, dan seterusnya. Gunakan ukuran teks yang terbaca dan potong bagian layar yang tidak mendukung bukti.

1. Diagram arsitektur end-to-end.
2. Status batch dan metadata run.
3. Producer/Consumer dan bukti replay.
4. Dashboard utama, filter, dan peta.
5. Tab analisis dashboard.
6. Endpoint metrik atau Grafana.
7. Log terstruktur/audit yang disamarkan.
8. Aturan quality gate dan laporan kualitas.
9. Bukti DLQ/karantina dan lineage.
10. Daftar dokumentasi dan indeks evidence.
11. Output uji yang tercatat.
12. Ringkasan integrasi akhir.

Gunakan caption persis di bagian masing-masing aspek, lalu rujuk gambar dalam paragraf, misalnya: “Alur pada Gambar 1 memperlihatkan pemisahan jalur stream dan batch.” Jangan memakai satu gambar yang sama sebagai satu-satunya bukti untuk banyak aspek tanpa menjelaskan kaitannya.

## Catatan konsistensi bukti

- Gunakan angka dari artefak yang sama dan sebutkan tanggal atau versi bila angka historis berbeda.
- Jangan mengklaim hasil live dari tangkapan layar lama.
- Jangan menyebut precision, recall, atau F1 tanpa label pembanding tervalidasi.
- Jangan menyamakan tersedianya metrik dan aturan alert dengan cakupan alerting yang sudah lengkap untuk semua kegagalan ingest.
- Jangan menyatakan demo lokal memiliki keamanan produksi; dokumentasi proyek mencatat TLS/secret management sebagai batas demo-only.
- Sebelum menyerahkan DOCX, perbarui nomor gambar mengikuti urutan final dan pastikan setiap gambar benar-benar disisipkan.
