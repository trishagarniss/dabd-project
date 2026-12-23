# Bank Pertanyaan dan Jawaban Presentasi SkyPulse

Dokumen ini disusun untuk persiapan presentasi dan tanya jawab proyek SkyPulse. Jawaban mengacu pada kode, laporan batch, dan slide presentasi final (`PresentasiFinal_SkyPulse_DABD.pdf`, 13 slide). Gunakan jawaban sebagai bahan bicara, bukan untuk dihafal kata per kata.

## Catatan angka sebelum presentasi

- Angka di slide terbaru dan laporan Gold terbaru (`data/gold/opensky_anomaly_report.json`, dijalankan 21 Desember 2026 pukul 03.14 UTC / 10.14 WIB): **1.877.967 state**, **24.144 transisi valid**, **242 kandidat anomali**, dan **200 kandidat ditampilkan**.
- Versi model di artefak JSON: `opensky-iforest-v1` (di slide tertulis ringkas `opensky-isolation-forest-v1`). Fingerprint dataset batch terbaru: `a1212e45c2bede72`.
- Persentase kandidat 242 / 24.144 = 0,01002 atau sekitar **1,00%**.
- File `Laporan_Proyek_SkyPulse.docx` masih mencatat eksekusi 20 Desember 2026 sebesar 22.872 transisi dan 229 kandidat. Samakan angka laporan dengan slide sebelum sidang, atau jelaskan bahwa angka mengikuti waktu eksekusi batch.

---

## A. Pertanyaan pembuka dan inti proyek

### 1. Apa itu SkyPulse?

SkyPulse adalah platform data penerbangan Indonesia yang mengambil data posisi pesawat dari OpenSky, mengolahnya lewat jalur stream untuk tampilan live dan jalur batch untuk analisis lintasan, lalu menyajikan hasilnya lewat API dan dashboard. Batch analisis membentuk transisi posisi antarpesawat, menilai keenam fiturnya dengan Isolation Forest, dan menandai transisi yang jarang sebagai kandidat untuk ditinjau. Hasilnya berupa kandidat statistik, bukan penilaian bahaya.

### 2. Masalah apa yang ingin diselesaikan?

Ada tiga masalah:

- Data posisi pesawat bergerak cepat, jadi pengguna butuh tampilan keadaan terbaru yang tetap segar.
- Stream saja tidak cukup karena data lama perlu diarsipkan untuk dihitung ulang dan diaudit.
- Menandai transisi sebagai "aneh" tidak cukup. Pengguna perlu tahu fitur mana yang menyimpang dan seberapa jauh.

SkyPulse menjawab ketiganya dengan satu arsip Bronze yang dipakai bersama oleh jalur live dan batch.

### 3. Siapa pengguna sistem ini?

Pengguna langsungnya adalah analis atau operator yang memantau data penerbangan dan meninjau kandidat anomali. Di proyek ini peran akses dibagi menjadi `viewer` untuk membaca data, `operator` untuk menjalankan inferensi, dan `admin` untuk akses penuh. Pengguna akhir yang lebih luas bisa memakai dashboard untuk melihat armada aktif dan hasil batch.

### 4. Mengapa memilih data penerbangan Indonesia?

Data OpenSky menyediakan state pesawat yang bisa diakses publik dan cukup kaya untuk dianalisis. Cakupan Indonesia membuat proyek relevan dengan wilayah sekitar, sekaligus menjaga volume data tetap terkendali lewat kotak pembatas dan geofence Indonesia. Objek analisisnya adalah posisi pesawat di dalam wilayah Indonesia, bukan daftar penerbangan komersial tertentu.

### 5. Apa tujuan proyek ini?

- Membangun pipeline OpenSky dua jalur: stream live dan batch terjadwal dari arsip yang sama.
- Menyimpan data dalam lapisan Bronze, Silver, dan Gold, lalu menyajikannya lewat API read-only.
- Melatih model tanpa label untuk menandai transisi lintasan yang tidak umum.
- Menyediakan inferensi satu transisi lewat API berotorisasi.
- Menyajikan armada live, hasil batch, alasan fitur, dan kualitas data di dashboard Indonesia.

### 6. Jelaskan proyek ini dengan 5W+1H.

| Pertanyaan | Jawaban |
|---|---|
| What | Platform data penerbangan Indonesia berbasis OpenSky dengan stream, batch, deteksi anomali lintasan, API, dan dashboard. |
| Why | Posisi pesawat cepat berubah, tetapi data lama tetap perlu diarsipkan untuk dianalisis ulang dan ditelusuri. |
| Who | Viewer, operator, dan admin. Pengguna akhirnya analis atau peninjau data penerbangan. |
| Where | Data dibatasi pada wilayah Indonesia. |
| When | Stream berjalan berkala (tiap 30 detik), dashboard memuat ulang data tiap 15 detik, batch berjalan saat mulai dan diulang tiap 24 jam. |
| How | Producer mengambil OpenSky, menyimpan ke Bronze, mengirim ke Redpanda, consumer menyajikan data live, dan scheduler batch membaca Bronze untuk melatih Isolation Forest. |

### 7. Apa bedanya dengan FlightRadar24 atau aplikasi pelacak pesawat biasa?

Aplikasi pelacak pesawat berfokus pada tampilan posisi. SkyPulse berfokus pada alur datanya: ingest, arsip berlapis, pemrosesan stream dan batch, kualitas data, replay, model anomali, inferensi, API, dashboard, dan operasional. SkyPulse juga tidak mengklaim sebagai sistem operasi penerbangan.

### 8. Apa kontribusi utama proyek ini untuk mata kuliah DABD?

Proyek ini menunjukkan satu alur data utuh dari sumber sampai keputusan: stream, batch, penyimpanan Bronze/Silver/Gold, quality gate, DLQ, lineage, ML tanpa label, serving API, RBAC, observability, dan backup. Kontribusinya ada pada integrasi dan traceability, bukan pada penemuan algoritma baru.

### 9. Mengapa ada dua jalur, stream dan batch? Kenapa tidak satu saja?

Kebutuhannya berbeda. Jalur stream menjawab pertanyaan "pesawat apa yang ada sekarang", sedangkan jalur batch menjawab "pola apa yang terlihat setelah data dikumpulkan". Stream saja tidak menyimpan riwayat untuk analisis ulang; batch saja tidak memberi tampilan terkini. Keduanya memakai sumber yang sama, yaitu arsip Bronze dari OpenSky.

### 10. Apakah data stream dan batch berasal dari sumber berbeda?

Tidak. Producer mengambil data dari OpenSky `/states/all`, menyimpan event mentah ke Bronze, lalu mempublikasikannya ke Redpanda untuk consumer. Scheduler batch membaca ulang arsip Bronze yang sama. Jadi OpenSky adalah sumber yang sama untuk kedua jalur.

### 11. Apa saja batasan proyek?

- Cakupan geografis terbatas pada geofence Indonesia.
- Analisis hanya memakai transisi airborne dengan selang 5 sampai 600 detik.
- Belum ada label insiden tervalidasi, sehingga precision, recall, dan F1 belum bisa dihitung.
- Model menghasilkan kandidat statistik, bukan penilaian keselamatan, bukan penyebab, dan bukan rekomendasi operasional.
- Sumber publik OpenSky bisa terlambat, terkena rate limit, atau terganggu.

---

## B. Arsitektur dan alur pipeline lengkap

### Peta visual alur pipeline (end-to-end)

```mermaid
flowchart LR
    OS["OpenSky API (/states/all)"] -->|"Poll 30 detik + bbox Indonesia"| PR["Producer (geofence + metadata)"]
    PR -->|"1. Tulis append-only dulu"| BR["Bronze: flight_events_raw.jsonl"]
    PR -->|"2. Publish event"| RP["Redpanda (Topic Stream)"]

    RP --> CS["Consumer (Quality Gate)"]
    CS -->|"Cek event_id"| DD["dedup.sqlite3"]
    CS -->|"Gagal validasi / telat >300s"| DLQ["Silver DLQ (dlq_events)"]
    CS -->|"Lolos validasi"| SV["Silver: flight_states_clean (Parquet)"]
    SV -->|"Update kondisi terkini"| GL["Gold Marts Live & Kepadatan"]

    BR -->|"Baca ulang tanpa lewat Redpanda (Replay)"| SV
    BR -->|"Baca arsip tiap 24 jam / manual"| SC["Batch Scheduler"]
    SC -->|"Urut per ICAO24 + saring 5-600s"| FT["Ekstraksi 6 Fitur Transisi"]
    FT -->|"Latih & skor (1%)"| IF["Isolation Forest"]
    IF --> GB["Gold Batch: anomaly_report.json + model.pkl"]

    GL --> API["FastAPI (Read-Only + Inference + RBAC)"]
    GB --> API
    PG["PostgreSQL (Metadata, Audit, Serving, Lineage)"] --- API
    API -->|"Poll 15 detik + dead reckoning"| UI["Dashboard React + Leaflet"]
    API -->|"GET /api/v1/metrics"| OBS["Prometheus + Grafana + Alertmanager"]
```

### Ringkasan tahap pipeline dari hulu ke hilir

| Tahap | Komponen | Input | Proses Utama | Output |
|---|---|---|---|---|
| 1. Ingest | Producer | OpenSky `/states/all` | Poll tiap `30 detik`, saring kotak & geofence Indonesia, tambah `event_id`, `event_time`, `ingest_time`, `partition_key` | Baris event di Bronze & pesan ke Redpanda |
| 2. Arsip Mentah | Bronze | Event dari Producer & job periodik | Simpan *append-only* tanpa menimpa data lama | `flight_events_raw.jsonl`, `opensky_states_hourly.jsonl`, `opensky_flights_indonesia.jsonl` |
| 3. Broker Stream | Redpanda | Event dari Producer | Menampung antrean event di topik stream agar Producer dan Consumer terpisah | Stream pesan ke Consumer |
| 4. Quality Gate | Consumer | Pesan dari topik Redpanda | Cek kolom wajib, rentang nilai, geofence, deduplikasi `event_id` (`dedup.sqlite3`), batas keterlambatan `300 detik` | Event valid ke Silver/Gold; event gagal/telat ke DLQ |
| 5. Jalur Batch | Batch Scheduler | `flight_events_raw.jsonl` (Bronze) | Urut per `icao24`, saring `airborne` & selang `5–600 detik`, hitung 6 fitur, latih Isolation Forest (`1%`), hitung alasan IQR | `opensky_anomaly_report.json`, `opensky_isolation_forest.pkl`, *gold marts*, *lineage*, *snapshot* |
| 6. Serving | FastAPI + PostgreSQL | Silver, Gold, model `.pkl`, metadata DB | Menyajikan data *read-only*, inferensi `POST /api/v1/ml/anomaly-inference`, cek RBAC API key, catat audit log | JSON API ke Dashboard & pemanggil berotorisasi |
| 7. Visualisasi | Dashboard React | Endpoint FastAPI | Refresh otomatis tiap `15 detik`, *dead reckoning* posisi pesawat di peta Leaflet, filter & tab analisis | Tampilan interaktif Live, Arsip, Model, Arsitektur, Kualitas |
| 8. Operasi | Observability & Backup | `/api/v1/metrics`, file proyek | Scrape metrik Prometheus, dasbor Grafana, evaluasi 3 rule Alertmanager ke webhook, backup *checksum* `238 file` | Metrik operasi, riwayat alert, laporan *dry-run* & *restore* |

---

### 12. Jelaskan alur data dari OpenSky sampai dashboard.

1. Producer mengambil state OpenSky `/states/all` setiap interval yang dikonfigurasi (30 detik di konfigurasi proyek), lalu menyaring wilayah Indonesia.
2. Event mentah dan metadatanya ditulis *append-only* ke Bronze `flight_events_raw.jsonl`.
3. Event yang sama dikirim ke topik Redpanda.
4. Consumer memvalidasi event, membuang duplikat, menangani event terlambat, dan mengirim data gagal ke DLQ.
5. Keadaan terbaru per pesawat dan mart kepadatan udara ditulis ke Silver dan Gold untuk jalur live.
6. Scheduler batch membaca arsip Bronze, membentuk transisi, melatih Isolation Forest, dan menulis laporan Gold serta artefak `.pkl`.
7. FastAPI menyajikan data live, hasil batch, dan inferensi operator. Dashboard React menampilkannya dan memuat ulang tiap 15 detik.

### 13. Apa yang terjadi pada satu event di jalur stream dari detik pertama sampai tampil di layar?

Anggap satu pesawat melintas di atas Jawa:

1. **Tarik & bungkus:** Producer memanggil OpenSky, menyaring koordinat agar masuk *geofence* Indonesia, lalu membungkus posisi mentah itu dengan `event_id` unik, `event_time`, `ingest_time`, dan `partition_key` (`icao24`).
2. **Amankan dulu:** Baris JSON event langsung ditambahkan ke `flight_events_raw.jsonl` di Bronze sebelum dikirim ke jaringan.
3. **Antrekan:** Producer mengirim event ke topik Redpanda.
4. **Saring di Consumer:** Consumer membaca pesan, mengecek apakah `event_id` sudah ada di `dedup.sqlite3`, mengecek apakah selisih waktunya masih di bawah `300 detik`, dan memvalidasi aturan di `config/quality_rules.json`.
5. **Cabang hasil:** Kalau gagal validasi atau terlambat, event dikarantina ke DLQ (`dlq_events`) beserta alasannya. Kalau lolos, `event_id` dicatat ke `dedup.sqlite3`, data bersih masuk ke Silver Parquet (`flight_states_clean`), dan posisi terbaru pesawat diperbarui di Gold mart live serta tabel serving.
6. **Tampil di UI:** Dalam siklus polling 15 detik berikutnya, Dashboard memanggil API FastAPI dan menggambar ikon pesawat pada peta Leaflet lengkap dengan rotasi arah terbang.

### 14. Bagaimana alur pipeline batch bekerja menyaring 1,88 juta state menjadi 200 kandidat?

Jalur batch bekerja seperti corong (*funnel*) bertahap:

1. **Scan Bronze (`1.877.967` state):** Scheduler membaca `flight_events_raw.jsonl` baris demi baris tanpa memanggil API OpenSky.
2. **Pasangkan per pesawat:** State dikelompokkan dan diurutkan berdasarkan `icao24`, lalu dua state berurutan dipasangkan sebagai calon transisi.
3. **Saring transisi valid (`24.144` transisi):** Pasangan hanya lolos jika keduanya sedang mengudara (`on_ground = false`), berada di geofence Indonesia, memiliki atribut lengkap, dan berselang `5–600 detik`.
4. **Ekstrak fitur:** Setiap transisi yang lolos dihitung 6 fitur numeriknya (maksimal 100.000 transisi terbaru).
5. **Latih & skor model (`242` kandidat):** Isolation Forest (`contamination = 0,01`) menandai sekitar 1% transisi dengan jalur isolasi terpendek sebagai kandidat anomali.
6. **Urutkan & tulis Gold (`200` ditampilkan):** Sistem mengambil 200 kandidat dengan skor tertinggi, menghitung 3 alasan fitur terjauh berbasis median dan IQR, lalu menyimpannya ke `opensky_anomaly_report.json` bersama artefak `.pkl`, *lineage*, dan *snapshot*.

### 15. Bagaimana alur replay dari Bronze berjalan saat ingin memproses ulang data?

Replay membaca langsung arsip `flight_events_raw.jsonl` di Bronze dan menjalankan ulang logika validasi serta transformasi menuju Silver dan Gold tanpa melewati Redpanda lagi. Sebelum atau saat memproses ulang, setiap `event_id` tetap dicek terhadap `dedup.sqlite3`. Karena berbasis `event_id`, replay bersifat **idempoten**: menjalankan replay dua kali pada data yang sama tidak akan menggandakan baris di Silver maupun mart Gold.

### 16. Mengapa data mentah disimpan ke Bronze sebelum dikirim ke Redpanda?

Agar arsip aman meskipun broker atau consumer bermasalah. Kalau publish ke Redpanda gagal, event tetap ada di Bronze dan bisa diproses ulang lewat replay. Jalur batch juga hanya membaca Bronze, jadi tidak perlu meminta ulang data ke OpenSky dan tidak terganggu bila stream sedang jeda.

### 17. Bagaimana hubungan timing antar komponen pipeline (30 detik, 300 detik, 15 detik, dan 24 jam)?

- **Producer `30 detik`:** Jeda antar permintaan ke OpenSky agar data cukup segar namun tidak memicu batas permintaan (*rate limit*) API publik.
- **Batas keterlambatan Consumer `300 detik` (5 menit):** Toleransi keterlambatan event sebelum dianggap basi dan dialihkan ke DLQ. Angka ini jauh lebih longgar daripada interval poll 30 detik agar keterlambatan jaringan sesaat tidak langsung membuang data.
- **Refresh Dashboard `15 detik`:** Lebih cepat dari interval Producer supaya begitu data baru selesai diproses Consumer, UI segera menangkapnya; di antara jeda 15 detik, visualisasi dibantu *dead reckoning* maksimal 45 detik.
- **Batch `24 jam`:** Berjalan saat sistem mulai dan diulang tiap 86.400 detik (atau manual lewat scheduler) karena analisis pola lintasan harian tidak perlu dijalankan setiap detik.

### 18. Apa peran producer, Redpanda, dan consumer?

- **Producer** bertugas mengambil data dari OpenSky, menyaring geofence Indonesia, menambah metadata seperti `event_id`, `event_time`, `ingest_time`, dan `partition_key`, lalu menyimpan ke Bronze dan mengirim ke broker.
- **Redpanda** adalah broker stream yang meneruskan event ke consumer. Perannya memisahkan pengambilan data dari pemrosesan data (*decoupling*) agar lonjakan atau jeda di satu sisi tidak langsung mematikan sisi lain.
- **Consumer** bertugas memvalidasi event, melakukan deduplikasi berdasarkan `event_id`, menolak event terlambat ke DLQ, lalu menulis data bersih dan mart live ke Silver dan Gold.

### 19. Apa perbedaan Bronze, Silver, dan Gold?

| Lapisan | Isi | Fungsi |
|---|---|---|
| Bronze | Event mentah dari stream, snapshot per jam, dan riwayat penerbangan | Arsip append-only untuk replay, audit, dan input batch |
| Silver | Data tervalidasi (`flight_states_clean`), penanda dedup (`dedup.sqlite3`), dan DLQ | Data bersih untuk analitik dan live serving, plus karantina data gagal |
| Gold | Laporan anomali, artefak model, mart live, dan ringkasan | Data siap dikonsumsi API dan dashboard |

### 20. Mengapa memakai Redpanda? Kenapa bukan Kafka?

Redpanda kompatibel dengan protokol Kafka, tetapi bisa dijalankan sebagai satu container dan lebih ringan untuk lingkungan proyek tanpa membutuhkan ZooKeeper atau pengelolaan cluster yang berat. Untuk kebutuhan topik stream dan grup consumer SkyPulse, Redpanda sudah memadai.

### 21. Bagaimana consumer menangani duplikat dan event terlambat?

Consumer memakai `event_id` sebagai kunci duplikasi. ID yang sudah pernah diproses dicatat di SQLite `dedup.sqlite3`, sehingga tetap dikenali meskipun container consumer restart. Event yang lebih tua dari batas keterlambatan, default 300 detik, dianggap terlambat dan dikirim ke DLQ. Data yang lolos quality gate disimpan ke Silver dan Gold.

### 22. Apa itu DLQ dan apa isinya?

DLQ adalah antrean data gagal (*Dead Letter Queue*). Di proyek ini data gagal tidak dibuang diam-diam, melainkan dicatat ke `silver/dlq_events` (`dlq_events.parquet` dan `dlq_events.jsonl`) berisi `event_id`, alasan penolakan, payload mentah, waktu karantina, dan `run_id`. Consumer juga menambah metrik DLQ untuk pemantauan.

### 23. Bagaimana kualitas data divalidasi di tengah pipeline?

Aturan ada di `config/quality_rules.json`. Data dicek kolom wajibnya, rentang nilai seperti latitude, longitude, ketinggian, dan kecepatan, keunikan `event_id`, dan posisi harus berada di dalam geofence Indonesia. Tingkat kelolosan dipantau dengan ambang 95%. Kalau di bawah ambang, status laporan kualitas menjadi `DEGRADED`. Data yang tidak lolos langsung diarahkan ke DLQ.

### 24. Di mana lineage dan retensi snapshot dicatat dalam alur pipeline?

Setiap run pipeline mencatat **lineage** (sumber input yang dibaca, transformasi/job yang berjalan, dan berkas output yang dihasilkan) sehingga asal-usul hasil batch maupun tabel serving bisa ditelusuri. Untuk menjaga kapasitas penyimpanan lokal, sistem menerapkan aturan **retensi snapshot** maksimal `5` versi terbaru per dataset.

### 25. Apakah batch memanggil API OpenSky lagi?

Tidak. Batch anomali hanya membaca arsip Bronze. Snapshot posisi per jam (`opensky_states_hourly.jsonl`) dan riwayat kedatangan/keberangkatan (`opensky_flights_indonesia.jsonl`) adalah arsip tambahan yang diambil terjadwal dari OpenSky, tetapi bukan sumber pelatihan model anomali. Ini penting supaya hasil batch bisa diulang persis dari arsip lokal yang sama.

### 26. Apa yang terjadi kalau salah satu titik di pipeline gagal atau mati?

| Titik Kegagalan | Dampak Langsung | Cara Pipeline Menangani / Pemulihan |
|---|---|---|
| OpenSky timeout / rate limit 429 | Tidak ada state baru masuk di siklus 30 detik tersebut | Data lama di Bronze & tampilan terakhir tetap aman; dashboard menampilkan umur data (*freshness*). |
| Redpanda / Consumer mati | Tampilan live berhenti bertambah segar | Event mentah tetap aman tertulis di Bronze sebelum publish; setelah pulih bisa dilakukan *replay* idempoten. |
| Event rusak / telat >300 detik | Event ditolak *quality gate* | Tidak merusak mart live; otomatis dikarantina ke DLQ (`dlq_events`) beserta alasan penolakannya. |
| Job Batch gagal | Laporan anomali tidak terbarui untuk siklus hari itu | Laporan & artefak `.pkl` sebelumnya tetap dipakai API; job dapat diulang aman (*idempotent*) dengan `--retry 2`. |
| Model `.pkl` belum ada | Endpoint inferensi belum bisa menilai input baru | API mengembalikan status `503` secara eksplisit tanpa menebak hasil. |

### 27. Apa fungsi PostgreSQL?

PostgreSQL dipakai untuk metadata pipeline, audit log, dan tabel serving. Data mentah dan data analitik utama tetap tersimpan sebagai file JSONL dan Parquet di lapisan Bronze, Silver, dan Gold. Jadi proyek memisahkan penyimpanan data analitik berukuran besar dari basis data metadata/serving yang butuh kueri cepat.

### 28. Apa peran arsip snapshot per jam dan riwayat penerbangan?

Keduanya produk samping yang disimpan terpisah di Bronze. Snapshot per jam mengarsipkan keadaan posisi dalam satu jam terakhir, sedangkan riwayat penerbangan mengambil kedatangan dan keberangkatan harian di bandara besar Indonesia. Keduanya melengkapi tab arsip tanpa mengganggu alur utama pelatihan model anomali.

---

## C. Model dan machine learning

### 29. Model apa yang dipakai dan untuk apa?

Modelnya **Isolation Forest** dari scikit-learn. Fungsinya menilai setiap transisi lintasan dan memberi skor apakah transisi itu mirip pola umum di batch atau justru jarang. Model tidak memprediksi keterlambatan, tidak menentukan penyebab, dan tidak menilai bahaya.

### 30. Jelaskan cara kerja Isolation Forest secara singkat.

Isolation Forest membuat banyak pohon keputusan acak. Setiap pohon memilih satu fitur secara acak, lalu memotong rentang nilai secara acak berulang kali sampai satu titik terpisah dari titik lain. Titik yang tidak biasa akan terisolasi dalam beberapa langkah pendek, sedangkan titik yang mirip data umum butuh lebih banyak langkah. Skor model adalah fungsi dari panjang jalur rata-rata titik di semua pohon: jalur pendek berarti lebih jarang.

### 31. Kenapa disebut "tanpa label"? Apa artinya?

Artinya model tidak pernah diberi contoh transisi yang sudah ditandai "anomali" atau "normal". Model hanya belajar dari sebaran data: mana pola yang padat dan mana yang langka. Karena itu keluarannya disebut kandidat, bukan klasifikasi terverifikasi.

### 32. Kenapa memilih Isolation Forest, bukan model lain?

- Cocok untuk data tanpa label.
- Dirancang untuk mencari titik yang "sedikit dan berbeda", sesuai tujuan mencari transisi langka.
- Relatif ringan untuk 24.144 transisi dan enam fitur, cukup dengan scikit-learn.
- Tidak membutuhkan asumsi bentuk cluster seperti K-Means atau DBSCAN.
- Parameter `contamination` mudah diatur untuk mengatur seberapa banyak kandidat yang ditandai.
- Bisa memberi petunjuk fitur penyimpang walaupun bukan penjelasan resmi model.
- Reproducible dengan `random_state=42`.

### 33. Kenapa tidak memakai model supervised seperti Random Forest atau XGBoost?

Karena belum ada label tervalidasi. Supervised butuh contoh transisi normal dan anomali yang sudah disepakati ahli. Kalau label dibuat asal dari model lain atau dari aturan buatan sendiri, evaluasinya menjadi melingkar dan tidak bisa dipercaya. Supervised baru layak dipertimbangkan setelah ada label kejadian dari ahli penerbangan.

### 34. Kenapa tidak memakai autoencoder atau LSTM?

Autoencoder dan LSTM membutuhkan data yang lebih banyak, konfigurasi yang lebih rumit, dan waktu latih yang lebih lama. Untuk 24.144 transisi dengan enam fitur tabular dan tanpa label, Isolation Forest sudah cukup sebagai baseline. Deep learning bisa menjadi pembanding nanti, tetapi bukan pilihan pertama untuk prototipe ini.

### 35. Kenapa tidak memakai K-Means atau DBSCAN?

Keduanya metode pengelompokan, bukan penilai kelangkaan. K-Means memaksa data masuk ke sejumlah cluster dan tidak otomatis memberi label anomali. DBSCAN mengelompokkan berdasarkan kepadatan, tetapi hasilnya sangat bergantung pada parameter jarak dan sulit menangani data yang kepadatannya berbeda. Isolation Forest lebih langsung untuk pertanyaan "seberapa cepat titik ini terisolasi".

### 36. Kenapa tidak memakai One-Class SVM atau LOF?

Bisa dipakai, tetapi bukan pilihan utama di proyek ini. One-Class SVM sensitif terhadap skala fitur dan pilihan kernel, serta lebih berat untuk data yang lebih besar. LOF bergantung pada jumlah tetangga dan kepadatan lokal, serta lebih sensitif terhadap parameter. Isolation Forest lebih sederhana, cukup cepat, dan memberi skor yang mudah dipakai sebagai penapisan kandidat.

### 37. Apakah ini termasuk AI atau machine learning? Apakah deep learning atau reinforcement learning?

Ini termasuk machine learning klasik, yaitu bagian dari AI dalam arti luas. Modelnya bukan deep learning dan bukan reinforcement learning. Tidak ada neural network, tidak ada agen yang belajar dari hadiah, dan tidak ada LLM. Model belajar pola dari data tabular dengan pohon isolasi acak.

### 38. Data apa yang dipelajari model?

Model belajar dari **transisi**, bukan dari satu state pesawat tunggal. Satu transisi adalah pasangan state berurutan untuk pesawat yang sama. Setiap transisi diringkas menjadi satu baris berisi enam angka fitur. Pada batch terbaru ada 24.144 transisi yang dipakai.

### 39. Kapan dua state dianggap sebagai satu transisi?

Syaratnya:

- `icao24` sama, jadi berasal dari pesawat yang sama.
- Kedua state berstatus airborne, bukan di darat.
- Selang waktunya antara 5 dan 600 detik.
- Posisi state saat ini berada di dalam geofence Indonesia.
- Semua atribut yang dibutuhkan tersedia, yaitu posisi, ketinggian, kecepatan, arah, dan laju vertikal.

### 40. Kenapa selang waktunya 5 sampai 600 detik?

Selang di bawah 5 detik terlalu rapat dan bisa menghasilkan kecepatan turunan yang tidak stabil karena noise posisi. Selang di atas 600 detik terlalu jauh, sehingga pesawat sudah berubah arah atau ketinggian banyak dan pasangan state tidak lagi menggambarkan satu gerakan yang berurutan. Batas ini juga tercatat sebagai parameter di laporan.

### 41. Apa saja enam fitur model dan mengapa dipilih?

| Fitur | Arti | Satuan |
|---|---|---|
| `derived_speed_kmh` | Kecepatan dari jarak dua posisi dibagi selang waktu | km/jam |
| `reported_speed_kmh` | Kecepatan yang dilaporkan OpenSky | km/jam |
| `speed_gap_kmh` | Selisih mutlak dua kecepatan itu | km/jam |
| `altitude_rate_mps` | Laju perubahan ketinggian dari dua posisi | m/s |
| `reported_vertical_rate_mps` | Laju vertikal yang dilaporkan OpenSky | m/s |
| `turn_rate_deg_s` | Perubahan arah pesawat dibagi selang waktu | derajat/detik |

Fitur-fitur ini dipilih karena mewakili dinamika dasar gerak pesawat: kecepatan, konsistensi kecepatan dengan posisi, perubahan ketinggian, dan perubahan arah. Semuanya bisa dihitung dari state vector tanpa data tambahan.

### 42. Kenapa ada fitur selisih kecepatan?

Fitur ini membandingkan kecepatan yang dihitung dari perpindahan posisi dengan kecepatan yang dilaporkan OpenSky. Kalau keduanya jauh berbeda, ada indikasi posisi dan laporan kecepatan tidak konsisten. Bisa karena dinamika nyata, jarak polling yang renggang, atau ketidakakuratan pengamatan. Fitur ini yang paling sering menjadi pemicu pada batch terbaru.

### 43. Mengapa memakai kecepatan laporan OpenSky juga, bukan hanya hasil hitungan posisi?

Karena keduanya membawa informasi berbeda. Kecepatan dari posisi menunjukkan apa yang benar-benar terjadi di lintasan, sedangkan kecepatan laporan adalah nilai yang dikirim pesawat. Selisih keduanya justru menjadi sinyal penting. Kalau hanya memakai salah satu, ketidakkonsistenan antar-sumber tidak terlihat.

### 44. Bagaimana alur pelatihan model di batch?

1. Baca arsip Bronze baris per baris.
2. Simpan state terakhir per `icao24`.
3. Saat ada state baru untuk pesawat yang sama, bentuk transisi jika syaratnya terpenuhi.
4. Kumpulkan fitur transisi, maksimal 100.000 transisi terbaru (minimal 100).
5. Latih Isolation Forest pada matriks fitur.
6. Beri skor dan label prediksi pada transisi.
7. Ambil transisi berlabel kandidat, urutkan dari skor paling ekstrem, simpan maksimal 200 ke laporan.
8. Simpan artefak model beserta versi, fingerprint dataset, dan waktu latih.

### 45. Apa arti parameter model: 100 pohon, contamination 1%, max_samples 256, random_state 42?

- **100 pohon**: jumlah pohon isolasi yang dibuat. Lebih banyak pohon membuat skor lebih stabil.
- **contamination 0,01**: asumsi proporsi outlier sekitar 1%, sehingga ambang model ditetapkan untuk menandai sekitar 1% data.
- **max_samples 256**: setiap pohon mengambil sampel maksimal 256 titik. Subsampling membuat pohon lebih beragam dan mempercepat pelatihan.
- **random_state 42**: seed agar hasil pelatihan dan pemilihan acak bisa diulang.

### 46. Apakah contamination 1% berarti 1% data pasti anomali?

Bukan. Itu asumsi konfigurasi, bukan hasil pengukuran. Karena nilai itu yang dipakai, model memang cenderung menandai sekitar 1% transisi. Angka 242 kandidat bukan bukti bahwa 1% penerbangan benar-benar anomali, dan bukan ukuran akurasi.

### 47. Berapa data yang dipakai untuk melatih model?

Batch terbaru membaca 1.877.967 state dan membentuk 24.144 transisi valid. Kode membatasi maksimal 100.000 transisi terbaru dalam satu eksekusi, dan minimal 100 transisi agar model bisa dilatih. Dengan 24.144 transisi, semuanya masih di bawah batas maksimum.

### 48. Apakah model dilatih ulang setiap batch?

Ya. Setiap eksekusi batch melatih model baru dari arsip Bronze saat itu, lalu menimpa artefak `opensky_isolation_forest.pkl` beserta metadata versi dataset dan waktu latih. API memuat ulang artefak jika file model berubah.

### 49. Bagaimana versioning model dan dataset dilakukan?

Artefak menyimpan `model_version`, `dataset_version`, daftar fitur, dan `trained_at`. `dataset_version` adalah potongan hash SHA-256 dari matriks fitur, jadi berubah kalau datanya berubah. Versi model saat ini masih statis `opensky-iforest-v1`. Riwayat artefak lama belum disimpan sebagai registry, sehingga pemeliharaan versi model menjadi salah satu pengembangan lanjutan.

### 50. Apakah model yang dipakai batch sama dengan yang dipakai API inferensi?

Ya. Batch menulis artefak `.pkl`, lalu endpoint inferensi membaca artefak yang sama. Jadi inferensi satu transisi memakai model, daftar fitur, dan versi dataset yang sama dengan hasil batch terakhir.

### 51. Apakah model bisa menjelaskan kenapa sebuah transisi ditandai?

Model tidak memberi penjelasan resmi seperti SHAP. Sebagai gantinya, sistem menghitung petunjuk statistik: untuk setiap fitur, jarak nilai transisi dari median batch dibagi IQR fitur tersebut (atau simpangan baku bila IQR nol). Tiga fitur dengan simpangan terbesar disimpan sebagai alasan kandidat. Petunjuk ini membantu peninjau, tetapi bukan kontribusi resmi fitur terhadap skor.

### 52. Apakah alasan fitur itu sama dengan kontribusi fitur terhadap skor?

Tidak. Alasan fitur adalah ukuran jarak statistik dari kebiasaan batch, bukan decomposed contribution seperti SHAP. Isolation Forest tidak dijalankan ulang dengan fitur dihapus untuk mengukur kontribusi. Karena itu slide dan laporan menyebutnya petunjuk statistik.

### 53. Kenapa tangkapan "anomali" tidak disebut prediksi yang akurat?

Karena tidak ada label pembanding. Akurasi, precision, recall, dan F1 membutuhkan kebenaran acuan. Yang bisa dikatakan adalah model menandai transisi yang jarang menurut pola batch. Istilah yang dipakai adalah kandidat anomali atau penanda pola, bukan terbukti anomali.

### 54. Apakah sudah ada pembagian data latih dan data uji?

Belum. Batch saat ini melatih dan menilai data yang sama. Untuk evaluasi yang layak, data perlu dipisah berdasarkan waktu atau kelompok pesawat, supaya tidak ada kebocoran dari masa depan atau dari pesawat yang sama. Pemisahan berbasis waktu menjadi saran pengembangan.

### 55. Apakah 242 kandidat itu berarti 242 anomali nyata?

Belum tentu. Itu 242 transisi yang diberi label kandidat oleh model, dan beberapa di antaranya bisa berasal dari pesawat yang sama. Sebagian bisa jadi pola nyata yang tidak biasa, sebagian bisa jadi artefak data seperti posisi yang tertunda atau jarak polling yang tidak seragam. Semuanya perlu ditinjau.

### 56. Apakah skor model bisa dianggap probabilitas?

Tidak. `decision_score` adalah skor jarak relatif dari Isolation Forest, bukan probabilitas. Di laporan batch, `anomaly_score` adalah negasi skor keputusan, sehingga makin besar nilainya makin tidak biasa. Di API, `decision_score` masih skor mentah: nilai negatif menandakan kandidat, nilai positif menandakan dalam rentang lazim.

### 57. Apakah satu kandidat sama dengan satu pesawat atau satu kejadian?

Tidak. Satu kandidat adalah satu transisi, yaitu pasangan state untuk satu pesawat pada selang waktu tertentu. Satu pesawat bisa memiliki lebih dari satu transisi kandidat. Kandidat juga bukan satu insiden yang sudah terverifikasi.

---

## D. Hasil, contoh, dan cara membaca angka

### 58. Berapa hasil batch terakhir?

Batch terbaru:

- 1.877.967 state dipindai dari arsip Bronze.
- 24.144 transisi valid terbentuk.
- 242 transisi ditandai sebagai kandidat, sekitar 1,00% dari transisi.
- 200 kandidat disimpan di laporan, diambil dari skor paling ekstrem.
- Model `opensky-iforest-v1`, fingerprint dataset `a1212e45c2bede72`.

### 59. Mengapa kandidat yang ditampilkan 200, bukan 242?

Karena laporan membatasi 200 kandidat teratas agar ukuran laporan dan dashboard tetap wajar. Angka 242 tetap tercatat sebagai `anomaly_count`. Sisa 42 kandidat tidak disimpan detailnya di laporan, tetapi ikut dihitung.

### 60. Fitur apa yang paling sering menjadi pemicu utama?

Pada 200 kandidat yang ditampilkan:

| Pemicu utama | Jumlah | Persentase |
|---|---:|---:|
| Selisih kecepatan | 108 | 54% |
| Laju perubahan arah | 87 | 43,5% |
| Laju perubahan ketinggian | 5 | 2,5% |

Angka ini menghitung pemicu teratas tiap kandidat. Karena 108 + 87 + 5 = 200, persentasenya genap 100%. Meskipun kode menyimpan tiga alasan per kandidat, grafik slide memakai alasan pertama saja.

### 61. Apa arti dominasi selisih kecepatan dan laju perubahan arah?

Artinya mayoritas kandidat muncul karena posisi yang dilaporkan tidak cocok dengan kecepatan laporannya, atau karena arah pesawat berubah jauh lebih cepat dari kebiasaan batch. Itu petunjuk untuk meninjau kualitas data dan dinamika lintasan, bukan bukti pelanggaran atau bahaya.

### 62. Jelaskan contoh kandidat T7MEL.

T7MEL adalah kandidat dengan skor tertinggi di batch 20 Desember pada slide. Dalam transisi 8 detik, laju perubahan arahnya tercatat 3,995 derajat per detik, jauh di atas median batch 0,009 derajat per detik, sekitar 45,9 kali IQR. Laju ketinggian dari posisi juga turun tajam, sekitar -38,1 m/s, sementara laju vertikal yang dilaporkan sekitar -10,4 m/s. Model menandai polanya; penyebabnya bisa dinamika nyata, jarak polling, atau ketidakakuratan pengamatan, sehingga perlu ditinjau manusia.

### 63. Apakah kandidat berarti pesawat berbahaya atau melanggar aturan?

Tidak. Model tidak punya label keselamatan, regulasi, atau insiden. Hasilnya adalah kandidat statistik untuk ditinjau. Jangan pernah menyebut kandidat sebagai pesawat bermasalah atau pelanggaran.

### 64. Mengapa hasil batch 20 Desember dan laporan file bisa berbeda?

Karena batch dihitung ulang dari arsip Bronze yang terus bertambah. Setiap eksekusi bisa membaca jumlah state dan transisi yang berbeda, sehingga jumlah kandidat ikut berubah. Yang penting saat presentasi adalah menyebut tanggal eksekusi dan memastikan angka di slide, laporan, dan file Gold sama.

---

## E. Inferensi API dan dashboard

### 65. Bagaimana alur serving menghubungkan pipeline ke API dan dashboard?

FastAPI menjadi jembatan antara lapisan Gold/PostgreSQL dan antarmuka pengguna:

1. **Baca data live & batch:** Endpoint *read-only* membaca state live terbaru dan file Gold (`opensky_anomaly_report.json`, *gold marts*) serta metadata di PostgreSQL.
2. **Muat model untuk inferensi:** API membaca artefak `opensky_isolation_forest.pkl` dan otomatis memuat ulang jika file berubah setelah batch baru berjalan.
3. **Sajikan ke Dashboard:** Dashboard React melakukan polling tiap 15 detik untuk menampilkan tab Live, Arsip posisi, Model, Arsitektur, dan Kualitas.

### 66. Bagaimana cara memakai endpoint inferensi?

Kirim `POST /api/v1/ml/anomaly-inference` dengan header `x-api-key` milik role operator. Body berisi `icao24`, `callsign` opsional, koordinat `latitude` dan `longitude`, lalu enam fitur: `derived_speed_kmh`, `reported_speed_kmh`, `speed_gap_kmh`, `altitude_rate_mps`, `reported_vertical_rate_mps`, dan `turn_rate_deg_s`.

### 67. Apa saja validasi di endpoint inferensi?

- `icao24` harus enam karakter heksadesimal.
- Koordinat harus dalam cakupan Indonesia, baik lewat rentang awal maupun pengecekan polygon geofence.
- Kecepatan 0 sampai 1600 km/jam.
- Laju ketinggian dan laju vertikal -100 sampai 100 m/s.
- Laju belok 0 sampai 360 derajat per detik.
- Pemanggil harus punya role operator. Tanpa kunci ditolak 401, role salah ditolak 403.
- Kalau artefak model belum tersedia, API mengembalikan 503.

### 68. Apa saja isi respons inferensi?

Respons memuat `icao24`, `callsign`, `scope`, `model_version`, `dataset_version`, `model_trained_at`, `inferred_at`, `anomaly` berupa boolean, `decision_score`, `status`, dan catatan bahwa hasilnya adalah penanda pola statistik, bukan bukti bahaya. Statusnya `ANOMALY_CANDIDATE` atau `WITHIN_TYPICAL_RANGE`.

### 69. Apakah inferensi langsung mengubah model atau menambah data latih?

Tidak. Inferensi hanya menilai satu transisi memakai artefak yang sudah ada. Model hanya dilatih ulang saat batch berjalan. Inferensi juga tidak otomatis memasukkan input ke data latih.

### 70. Apa saja yang ditampilkan dashboard?

Dashboard menampilkan peta Leaflet armada aktif (dirender di canvas), *flight strip* dengan pencarian dan filter (`callsign`/`ICAO24`, negara, kondisi, pengurutan), informasi kualitas data, ringkasan hasil batch, kandidat anomali beserta alasan fitur, arsip posisi, serta tab penjelasan model dan arsitektur beserta *lineage*. Data live dan batch dimuat ulang tiap 15 detik.

### 71. Kenapa pergerakan pesawat di peta terlihat mulus?

Dashboard memakai *dead reckoning*: posisi pesawat dihitung maju tiap frame berdasarkan kecepatan dan arah terakhir, dibatasi maksimal 45 detik. Saat data baru masuk, posisi lama dibaurkan sekitar 1,2 detik agar tidak melompat. Ini hanya visualisasi; data yang disimpan tetap data asli dari stream.

### 72. Apakah dashboard real-time?

Lebih tepatnya *near real-time*. Producer mengambil data tiap 30 detik, consumer memprosesnya, lalu dashboard memuat ulang tiap 15 detik. Keterlambatan OpenSky atau rate limit bisa membuat data tidak langsung sampai (terlihat dari indikator umur data).

### 73. Bagaimana dashboard memastikan hanya menampilkan wilayah Indonesia?

Filter geofence dilakukan di beberapa tempat: producer menyaring data OpenSky, quality gate menolak posisi di luar Indonesia, dan API juga memfilter data live berdasarkan polygon Indonesia sebelum disajikan. Dengan begitu cakupan Indonesia konsisten di jalur data dan tampilan.

---

## F. Operasional, keamanan, dan pengujian

### 74. Bagaimana alur observability berjalan bersama pipeline data?

Layanan pipeline dan API mengekspos metrik ke endpoint `GET /api/v1/metrics`. **Prometheus** secara berkala mengumpulkan metrik tersebut (termasuk event, durasi job, lag stream, freshness, rasio kualitas, error API, inferensi, CPU/memori, dan status model), **Grafana** menampilkannya dalam dasbor operasi, dan **Alertmanager** mengevaluasi aturan peringatan lalu mengirim notifikasi ke *webhook receiver*. Log terstruktur (`JSON`) dan log audit dicatat terpisah.

### 75. Tiga alert apa saja yang tersedia dan apa tindakannya?

| Nama Alert | Severity | Trigger | Pemilik & Tindakan |
|---|---|---|---|
| `BatchJobFailed` | CRITICAL | Job batch berstatus `FAILED` > 0 dalam 10 menit, bertahan 1 menit | `data-engineering`: jalankan ulang job dengan `--retry 2` (idempoten). |
| `StreamLagOrFreshnessHigh` | WARNING | Lag stream > 120 detik atau freshness > 300 detik selama 2 menit | `streaming`: cek producer dan grup konsumen, lalu *replay* dari Bronze. |
| `ServiceResourceUnhealthy` | CRITICAL | CPU > 90%, memori > 1.500 MB, atau API mati selama 3 menit | `platform`: restart komponen, cek *healthcheck* dan batas *resource*. |

### 76. Kalau ingest gagal, apakah ada alert?

Kerangkanya ada, tetapi belum menangkap semua kegagalan ingest secara penuh. Saat ini:

- Producer yang gagal mengambil data OpenSky hanya mencatat log error, belum menaikkan metrik gagal.
- Aturan `ServiceResourceUnhealthy` baru memeriksa API, belum memeriksa container producer atau consumer.
- Metrik freshness selalu direset ke 0 saat flush berhasil dan tidak pernah menua saat tidak ada flush baru, sementara lag direset ke 0 saat tidak ada pesan. Jadi stream yang berhenti justru terlihat normal.
- `BatchJobFailed` menghitung baris berstatus FAILED. Kalau job gagal sebelum ada baris terproses, nilainya tetap 0 sehingga alert tidak menyala.
- Alert dikirim ke webhook lokal dan hanya dicatat di `evidence/alerts/alert_history.jsonl`, belum diteruskan ke email, Slack, atau Telegram.

Perbaikannya: tambahkan alert pada `up{job=...}` dan `absent(...)` untuk producer, consumer, dan scheduler; hitung freshness dari umur data terbaru; tambahkan penghitung kegagalan fetch; dan pasang penerima notifikasi eksternal bila diperlukan.

### 77. Bagaimana backup dan restore?

Skrip `scripts/backup.py` menulis *manifest* dan *checksum* untuk **238 file** proyek, secara default menyimpan versi terbaru. `scripts/restore.py` dapat dijalankan dalam mode *dry-run* maupun *restore* penuh ke folder terpisah. Pemulihan sudah diuji dua kali (dry-run dan restore penuh) lengkap dengan laporan buktinya.

### 78. Bagaimana keamanan akses API?

API memakai API key dengan tiga peran: `viewer`, `operator`, dan `admin`. Route membaca cukup untuk viewer, inferensi butuh operator, dan akses penuh untuk admin. Tanpa kunci menghasilkan 401, role tidak sesuai menghasilkan 403. CORS dibatasi untuk origin dashboard, dan request dicatat ke log audit. Yang masih perlu diperbaiki: kredensial role database di konfigurasi lokal masih statis dan perlu dipindah ke secret.

### 79. Apakah proyek ini menyimpan data pribadi?

Data yang dipakai adalah data pesawat yang disiarkan secara publik melalui OpenSky, seperti identitas ICAO24, callsign, posisi, ketinggian, kecepatan, dan arah. Tidak ada data penumpang atau data pribadi penumpang. Tetap saja, data ini tidak boleh dipakai untuk menuduh atau menghakimi pihak tertentu.

### 80. Bagaimana pengujian proyek?

Ada 26 test yang mencakup unit dan integrasi, dengan coverage sekitar 52% berdasarkan bukti tersimpan. Test mencakup pipeline, kualitas data, replay, RBAC 401/403, dan inferensi. Build dashboard dengan Vite juga berhasil. Yang belum tercakup adalah evaluasi model berlabel dan uji end-to-end kegagalan ingest.

---

## G. Pertanyaan kritis dan pengembangan lanjutan

### 81. Apa kelemahan terbesar proyek ini?

- Belum ada label tervalidasi, sehingga kualitas deteksi belum bisa diukur dengan precision, recall, atau F1.
- Evaluasi model masih in-sample, belum memakai data uji berbasis waktu.
- Alerting belum menangkap kegagalan ingest secara andal dan belum mengirim notifikasi ke pengguna.
- Versi model masih statis dan riwayat artefak belum masuk registry.
- Cakupan data bergantung pada OpenSky publik yang bisa terlambat atau terbatasi.

### 82. Kalau diberi waktu satu bulan, apa yang pertama diperbaiki?

Urutannya: validasi kandidat bersama ahli penerbangan untuk membuat skema label, evaluasi berbasis waktu dengan data uji terpisah, pembandingan model pada data uji yang sama, lalu penutupan celah alerting ingest dan versioning model. Setelah itu baru penambahan fitur konteks penerbangan.

### 83. Bagaimana membuat model lebih akurat?

Yang paling penting bukan mengganti algoritma, tetapi mendapatkan label yang benar. Setelah itu: pisahkan data latih dan uji berdasarkan waktu, laporkan precision, recall, F1, dan false-positive rate, bandingkan beberapa model pada data uji yang sama, tambahkan fitur konteks seperti fase penerbangan dan kualitas sinyal, serta pantau pergeseran distribusi fitur.

### 84. Apakah proyek ini scalable?

Untuk skala prototipe, ya. Redpanda memisahkan produsen dan konsumen, Parquet dan JSONL bisa tumbuh, dan batch membatasi jumlah transisi. Kalau data naik ke jutaan transisi per jam, bagian yang perlu ditingkatkan adalah pemrosesan batch dan penyimpanan lokal. Pilihan lanjutannya memakai Spark atau Flink untuk transformasi terdistribusi dan object storage.

### 85. Kenapa tidak memakai Spark atau Flink?

Karena volume proyek ini masih puluhan ribu transisi per batch dan satu mesin cukup. Menambahkan Spark atau Flink akan memperbesar kompleksitas operasional tanpa manfaat sebanding. Teknologi itu baru masuk akal kalau data sudah terlalu besar untuk satu proses Python.

### 86. Apakah proyek ini hanya CRUD dan dashboard?

Bukan. Ada stream broker, arsip append-only, replay idempoten, quality gate, DLQ, batch terjadwal, pelatihan model, artefak berversi, inferensi berotorisasi, observability, backup, dan dashboard. CRUD hanyalah sebagian kecil dari alur itu.

### 87. Apakah proyek ini bisa menggantikan sistem keselamatan penerbangan?

Tidak. Proyek ini alat bantu peninjauan pola dari data publik, bukan sistem keselamatan, bukan ATC, dan bukan penentu tindakan operasional. Kandidat yang dihasilkan harus ditinjau manusia dan belum punya label kebenaran acuan.

### 88. Apa nilai baru proyek ini dibanding penelitian yang sudah ada?

Proyek ini bukan mengklaim algoritma baru. Nilainya adalah implementasi platform data end-to-end yang menghubungkan stream, arsip berlapis, batch, model tanpa label, penjelasan statistik kandidat, API, dashboard, keamanan, dan operasional dalam satu proyek yang bisa dijalankan dan ditelusuri.

### 89. Bagaimana memastikan model tidak memburuk seiring waktu?

Perlu pemantauan pergeseran data dan distribusi fitur, evaluasi berkala dengan label baru, retraining terjadwal, serta registry versi model dan dataset. Fingerprint dataset sudah ada sebagai langkah awal, tetapi belum ada pemantauan drift otomatis.

### 90. Apakah OpenSky dapat diandalkan untuk sistem produksi?

OpenSky adalah sumber publik yang dikumpulkan dari jaringan sensor sukarela. Kualitas, keterlambatan, dan ketersediaannya bisa berubah, termasuk rate limit 429. Untuk prototipe akademik ini cukup, tetapi untuk produksi perlu sumber cadangan, perjanjian layanan, dan pemantauan kualitas yang lebih ketat.

---

## H. Jawaban singkat yang bisa dipakai saat waktu terbatas

- **Apa itu SkyPulse?** Platform data penerbangan Indonesia berbasis OpenSky dengan stream live, arsip Bronze/Silver/Gold, batch deteksi anomali, API, dan dashboard.
- **Bagaimana alur pipeline-nya secara singkat?** OpenSky ditarik Producer tiap 30 detik, disimpan mentah ke Bronze, lalu bercabang: jalur stream lewat Redpanda dan Consumer (validasi, dedup, DLQ) ke tampilan live; jalur batch membaca Bronze tiap 24 jam untuk membentuk transisi, 6 fitur, dan model Isolation Forest ke laporan Gold; semuanya dilayani FastAPI ke Dashboard (refresh 15 detik) dan dipantau Prometheus/Grafana/Alertmanager.
- **Kalau Redpanda atau Consumer mati, datanya hilang?** Tidak, karena event mentah sudah ditulis dulu ke Bronze sebelum dipublikasikan; saat pulih bisa di-replay secara idempoten.
- **Modelnya apa?** Isolation Forest tanpa label untuk menandai transisi lintasan yang jarang.
- **Kenapa Isolation Forest?** Karena tidak butuh label, cocok untuk titik yang sedikit dan berbeda, ringan, dan bisa diatur proporsi kandidatnya.
- **Berapa fiturnya?** Enam fitur: kecepatan turunan, kecepatan laporan, selisih kecepatan, laju ketinggian, laju vertikal laporan, dan laju belok.
- **Hasil terakhir?** 1.877.967 state, 24.144 transisi, 242 kandidat, 200 ditampilkan, sekitar 1% karena contamination.
- **Apakah 242 itu anomali nyata?** Belum tentu, itu kandidat statistik untuk ditinjau.
- **Apakah sudah ada akurasi?** Belum, karena belum ada label tervalidasi.
- **Kenapa tidak pakai supervised?** Karena belum ada label, dan membuat label sendiri akan membuat evaluasi melingkar.
- **Apa gunanya alasan fitur?** Memberi petunjuk fitur yang paling menyimpang dari median batch, bukan kontribusi resmi model.
- **Satu kalimat penutup:** SkyPulse menunjukkan alur data utuh dari sinyal mentah sampai kandidat yang bisa ditinjau serta observabilitasnya, dengan batas interpretasi yang jelas.

---

## I. Istilah yang perlu bisa dijelaskan

| Istilah | Penjelasan singkat |
|---|---|
| State vector | Satu potret keadaan pesawat pada waktu tertentu, misalnya posisi, ketinggian, kecepatan, dan arah. |
| Transisi | Pasangan state berurutan untuk pesawat yang sama; satuan analisis model. |
| Airborne | Pesawat sedang terbang, bukan di darat. |
| Geofence Indonesia | Batas wilayah Indonesia yang dipakai untuk menyaring posisi. |
| Stream | Pemrosesan data saat data mengalir masuk. |
| Batch | Pemrosesan data yang sudah terkumpul dalam satu waktu. |
| Bronze / Silver / Gold | Lapisan data mentah, data tervalidasi, dan data siap pakai. |
| Append-only | Pola penulisan data yang hanya menambah baris baru tanpa mengubah atau menghapus catatan lama. |
| Redpanda | Broker pesan yang kompatibel dengan Kafka. |
| DLQ | Dead Letter Queue, tempat data gagal yang dikarantina beserta alasannya. |
| Deduplikasi | Penyaringan event yang sudah pernah diproses berdasarkan `event_id`. |
| Idempoten | Menjalankan ulang proses tidak mengubah hasil atau menggandakan data. |
| Fitur | Angka masukan model; di proyek ini ada enam fitur per transisi. |
| Median | Nilai tengah data setelah diurutkan. |
| IQR | Rentang antara kuartil 1 dan kuartil 3, dipakai ukuran sebaran wajar. |
| Isolation Forest | Model pohon acak yang menilai kelangkaan titik dari cepat atau lambatnya titik terisolasi. |
| Contamination | Asumsi proporsi outlier yang dipakai untuk menentukan ambang model. |
| Decision score | Skor mentah model; negatif berarti kandidat, positif berarti dalam rentang lazim. |
| Anomaly score | Negasi decision score di laporan batch, sehingga makin besar makin tidak biasa. |
| Fingerprint dataset | Potongan hash matriks fitur untuk menandai versi data latih. |
| Artefak model | File model tersimpan beserta metadata versi, fitur, dan waktu latih. |
| Inferensi | Menjalankan model yang sudah dilatih pada satu input baru. |
| RBAC | Kontrol akses berdasarkan peran viewer, operator, dan admin. |
| Freshness | Seberapa baru data yang tersedia. |
| Lineage | Catatan asal dan tujuan data dari input sampai output. |
| Dead reckoning | Perkiraan posisi maju berdasarkan kecepatan dan arah terakhir untuk visualisasi peta. |
| Observability | Kemampuan memantau kesehatan pipeline lewat metrik, log, dasbor, dan peringatan dini. |

---

## J. Catatan yang perlu disiapkan sebelum sidang

1. **Samakan angka laporan dan slide.** Laporan masih memakai 22.872 transisi dan 229 kandidat, sedangkan slide dan laporan Gold terbaru memakai 24.144 dan 242. Pilih satu waktu acuan dan sebutkan tanggalnya.
2. **Siapkan jawaban jujur soal alerting ingest.** Kerangka monitoring ada (3 rule Prometheus/Alertmanager), tetapi belum semua kegagalan ingest memicu alert dan notifikasi hanya tercatat di webhook lokal.
3. **Siapkan jawaban soal versioning.** Versi model masih statis dan artefak lama belum masuk registry; fingerprint dataset sudah ada.
4. **Siapkan jawaban soal kredensial database.** Kredensial lokal di `config/init_db.sql` masih statis dan perlu dipindah ke secret.
5. **Jangan mengklaim akurasi atau keselamatan.** Tekankan bahwa 242 adalah kandidat, contamination 1% adalah asumsi, dan evaluasi berlabel belum tersedia.
