# Bank Pertanyaan dan Jawaban Presentasi SkyPulse

Dokumen ini disusun untuk persiapan presentasi dan tanya jawab proyek SkyPulse. Jawaban mengacu pada kode, laporan batch, dan presentasi proyek. Gunakan jawaban sebagai bahan bicara, bukan untuk dihafal kata per kata.

## Catatan angka sebelum presentasi

- Angka yang dipakai di slide terbaru dan laporan Gold terbaru: **1.877.967 state**, **24.144 transisi valid**, **242 kandidat anomali**, dan **200 kandidat ditampilkan**.
- Versi model: `opensky-iforest-v1`. Fingerprint dataset batch terbaru: `a1212e45c2bede72`.
- Persentase kandidat 242 / 24.144 = 0,01002 atau sekitar **1,00%**.
- File `Laporan_Proyek_SkyPulse.docx` masih mencatat eksekusi 20 Desember 2026 sebesar 22.872 transisi dan 229 kandidat. Samakan angka laporan dengan slide sebelum sidang, atau jelaskan bahwa angka mengikuti waktu eksekusi batch.
- Batch terbaru di folder `data/gold/opensky_anomaly_report.json` tercatat dijalankan 21 Desember 2026 pukul 03.14 UTC (10.14 WIB).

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

Pengguna langsungnya adalah analis atau operator yang memantau data penerbangan dan meninjau kandidat anomali. Di proyek ini peran akses dibagi menjadi viewer untuk membaca data, operator untuk menjalankan inferensi, dan admin untuk akses penuh. Pengguna akhir yang lebih luas bisa memakai dashboard untuk melihat armada aktif dan hasil batch.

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
| When | Stream berjalan berkala, dashboard memuat ulang data tiap 15 detik, batch berjalan saat mulai dan diulang tiap 24 jam. |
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

## B. Arsitektur dan alur data

### 12. Jelaskan alur data dari OpenSky sampai dashboard.

1. Producer mengambil state OpenSky `/states/all` setiap interval yang dikonfigurasi (30 detik di konfigurasi proyek), lalu menyaring wilayah Indonesia.
2. Event mentah dan metadatanya ditulis append-only ke Bronze `flight_events_raw.jsonl`.
3. Event yang sama dikirim ke topik Redpanda.
4. Consumer memvalidasi event, membuang duplikat, menangani event terlambat, dan mengirim data gagal ke DLQ.
5. Keadaan terbaru per pesawat dan mart kepadatan udara ditulis ke Gold untuk jalur live.
6. Scheduler batch membaca arsip Bronze, membentuk transisi, melatih Isolation Forest, dan menulis laporan Gold.
7. FastAPI menyajikan data live dan hasil batch. Dashboard React menampilkannya dan memuat ulang tiap 15 detik.

### 13. Apa peran producer, Redpanda, dan consumer?

- **Producer** bertugas mengambil data dari OpenSky, menambah metadata seperti `event_id`, `event_time`, `ingest_time`, dan `partition_key`, lalu menyimpan ke Bronze dan mengirim ke broker.
- **Redpanda** adalah broker stream yang meneruskan event ke consumer. Perannya memisahkan pengambilan data dari pemrosesan data.
- **Consumer** bertugas memvalidasi event, menduplikasi berdasarkan `event_id`, menolak event terlambat, mengirim event gagal ke DLQ, lalu menulis data bersih dan mart live ke Gold.

### 14. Mengapa data mentah disimpan ke Bronze sebelum dikirim ke Redpanda?

Agar arsip aman meskipun broker atau consumer bermasalah. Kalau publish gagal, event tetap ada di Bronze dan bisa dikirim ulang. Model batch juga hanya membaca Bronze, jadi tidak perlu meminta ulang data ke OpenSky dan tidak bergantung pada ketersediaan API.

### 15. Apa perbedaan Bronze, Silver, dan Gold?

| Lapisan | Isi | Fungsi |
|---|---|---|
| Bronze | Event mentah dari stream, snapshot per jam, dan riwayat penerbangan | Arsip append-only untuk replay, audit, dan input batch |
| Silver | Data tervalidasi dan DLQ | Data bersih untuk analitik dan live serving, plus karantina data gagal |
| Gold | Laporan anomali, artefak model, mart live, dan ringkasan | Data siap dikonsumsi API dan dashboard |

### 16. Mengapa memakai Redpanda? Kenapa bukan Kafka?

Redpanda kompatibel dengan protokol Kafka, tetapi bisa dijalankan sebagai satu container dan lebih ringan untuk lingkungan proyek. Untuk kebutuhan satu topik stream dan satu grup consumer, Redpanda cukup dan tidak perlu mengelola cluster Kafka yang lebih besar.

### 17. Bagaimana consumer menangani duplikat dan event terlambat?

Consumer memakai `event_id` sebagai kunci duplikasi. ID yang sudah pernah diproses dicatat di SQLite `dedup.sqlite3`, sehingga tetap dikenali setelah consumer restart. Event yang lebih tua dari batas keterlambatan, default 300 detik, dianggap terlambat dan dikirim ke DLQ. Data yang lolos quality gate disimpan ke Silver dan Gold.

### 18. Apa itu DLQ dan apa isinya?

DLQ adalah antrean data gagal (Dead Letter Queue). Di proyek ini data gagal tidak dibuang diam-diam, melainkan dicatat ke `silver/dlq_events` dan `dlq_events.jsonl` berisi `event_id`, alasan penolakan, payload mentah, waktu karantina, dan `run_id`. Consumer juga menambah metrik DLQ, walaupun alert khusus kenaikan DLQ belum dipasang.

### 19. Bagaimana kualitas data divalidasi?

Aturan ada di `config/quality_rules.json`. Data dicek kolom wajibnya, rentang nilai seperti latitude, longitude, ketinggian, dan kecepatan, keunikan `event_id`, dan posisi harus berada di dalam geofence Indonesia. Tingkat kelolosan dipantau dengan ambang 95%. Kalau di bawah ambang, status laporan kualitas menjadi `DEGRADED`. Data yang tidak lolos masuk DLQ.

### 20. Bagaimana batch bekerja?

Scheduler menjalankan batch saat mulai, lalu mengulang tiap 24 jam. Batch membaca `flight_events_raw.jsonl`, mengelompokkan state per `icao24`, membentuk pasangan state berurutan yang memenuhi syarat, menghitung enam fitur per transisi, melatih Isolation Forest, dan menulis laporan Gold beserta artefak model. Batch juga bisa dijalankan manual.

### 21. Apakah batch memanggil API OpenSky lagi?

Tidak. Batch anomali hanya membaca arsip Bronze. Snapshot posisi per jam dan riwayat kedatangan/keberangkatan adalah arsip tambahan yang diambil dari OpenSky, tetapi bukan sumber pelatihan model anomali. Ini penting supaya hasil batch bisa diulang dari data yang sama.

### 22. Kalau consumer mati atau broker bermasalah, apakah data hilang?

Tidak. Producer sudah menulis event mentah ke Bronze. Replay dari Bronze bisa membangun ulang Silver dan Gold tanpa lewat broker. Replay bersifat idempoten karena duplikat disaring berdasarkan `event_id`, sehingga replay kedua tidak menggandakan data.

### 23. Mengapa interval stream 30 detik dan batch 24 jam?

Interval 30 detik adalah kompromi antara kesegaran data dan beban ke API publik OpenSky yang punya batas permintaan. Batch harian dipilih karena analisis lintasan tidak perlu dihitung setiap detik dan satu eksekusi membaca data yang sudah terkumpul. Interval adalah jeda permintaan, bukan jaminan OpenSky membalas tepat waktu.

### 24. Apa fungsi PostgreSQL?

PostgreSQL dipakai untuk metadata pipeline, audit, dan tabel serving. Data mentah dan data analitik utama tetap tersimpan sebagai file JSONL dan Parquet di lapisan Bronze, Silver, dan Gold. Jadi proyek memisahkan penyimpanan data analitik dari basis data metadata/serving.

### 25. Apa peran arsip snapshot per jam dan riwayat penerbangan?

Keduanya produk samping yang disimpan terpisah di Bronze. Snapshot per jam mengarsipkan keadaan posisi dalam satu jam terakhir, sedangkan riwayat penerbangan mengambil kedatangan dan keberangkatan harian di bandara besar Indonesia. Keduanya bukan sumber training batch anomali dan tidak mengubah alur utama.

---

## C. Model dan machine learning

### 26. Model apa yang dipakai dan untuk apa?

Modelnya **Isolation Forest** dari scikit-learn. Fungsinya menilai setiap transisi lintasan dan memberi skor apakah transisi itu mirip pola umum di batch atau justru jarang. Model tidak memprediksi keterlambatan, tidak menentukan penyebab, dan tidak menilai bahaya.

### 27. Jelaskan cara kerja Isolation Forest secara singkat.

Isolation Forest membuat banyak pohon keputusan acak. Setiap pohon memilih satu fitur secara acak, lalu memotong rentang nilai secara acak berulang kali sampai satu titik terpisah dari titik lain. Titik yang tidak biasa akan terisolasi dalam beberapa langkah pendek, sedangkan titik yang mirip data umum butuh lebih banyak langkah. Skor model adalah fungsi dari panjang jalur rata-rata titik di semua pohon: jalur pendek berarti lebih jarang.

### 28. Kenapa disebut "tanpa label"? Apa artinya?

Artinya model tidak pernah diberi contoh transisi yang sudah ditandai "anomali" atau "normal". Model hanya belajar dari sebaran data: mana pola yang padat dan mana yang langka. Karena itu keluarannya disebut kandidat, bukan klasifikasi terverifikasi.

### 29. Kenapa memilih Isolation Forest, bukan model lain?

- Cocok untuk data tanpa label.
- Dirancang untuk mencari titik yang "sedikit dan berbeda", sesuai tujuan mencari transisi langka.
- Relatif ringan untuk 24.144 transisi dan enam fitur, cukup dengan scikit-learn.
- Tidak membutuhkan asumsi bentuk cluster seperti K-Means atau DBSCAN.
- Parameter `contamination` mudah diatur untuk mengatur seberapa banyak kandidat yang ditandai.
- Bisa memberi petunjuk fitur penyimpang walaupun bukan penjelasan resmi model.
- Reproducible dengan `random_state=42`.

### 30. Kenapa tidak memakai model supervised seperti Random Forest atau XGBoost?

Karena belum ada label tervalidasi. Supervised butuh contoh transisi normal dan anomali yang sudah disepakati ahli. Kalau label dibuat asal dari model lain atau dari aturan buatan sendiri, evaluasinya menjadi melingkar dan tidak bisa dipercaya. Supervised baru layak dipertimbangkan setelah ada label kejadian dari ahli penerbangan.

### 31. Kenapa tidak memakai autoencoder atau LSTM?

Autoencoder dan LSTM membutuhkan data yang lebih banyak, konfigurasi yang lebih rumit, dan waktu latih yang lebih lama. Untuk 24.144 transisi dengan enam fitur tabular dan tanpa label, Isolation Forest sudah cukup sebagai baseline. Deep learning bisa menjadi pembanding nanti, tetapi bukan pilihan pertama untuk prototipe ini.

### 32. Kenapa tidak memakai K-Means atau DBSCAN?

Keduanya metode pengelompokan, bukan penilai kelangkaan. K-Means memaksa data masuk ke sejumlah cluster dan tidak otomatis memberi label anomali. DBSCAN mengelompokkan berdasarkan kepadatan, tetapi hasilnya sangat bergantung pada parameter jarak dan sulit menangani data yang kepadatannya berbeda. Isolation Forest lebih langsung untuk pertanyaan "seberapa cepat titik ini terisolasi".

### 33. Kenapa tidak memakai One-Class SVM atau LOF?

Bisa dipakai, tetapi bukan pilihan utama di proyek ini. One-Class SVM sensitif terhadap skala fitur dan pilihan kernel, serta lebih berat untuk data yang lebih besar. LOF bergantung pada jumlah tetangga dan kepadatan lokal, serta lebih sensitif terhadap parameter. Isolation Forest lebih sederhana, cukup cepat, dan memberi skor yang mudah dipakai sebagai penapisan kandidat.

### 34. Apakah ini termasuk AI atau machine learning? Apakah deep learning atau reinforcement learning?

Ini termasuk machine learning klasik, yaitu bagian dari AI dalam arti luas. Modelnya bukan deep learning dan bukan reinforcement learning. Tidak ada neural network, tidak ada agen yang belajar dari hadiah, dan tidak ada LLM. Model belajar pola dari data tabular dengan pohon isolasi acak.

### 35. Data apa yang dipelajari model?

Model belajar dari **transisi**, bukan dari satu state pesawat tunggal. Satu transisi adalah pasangan state berurutan untuk pesawat yang sama. Setiap transisi diringkas menjadi satu baris berisi enam angka fitur. Pada batch terbaru ada 24.144 transisi yang dipakai.

### 36. Kapan dua state dianggap sebagai satu transisi?

Syaratnya:

- `icao24` sama, jadi berasal dari pesawat yang sama.
- Kedua state berstatus airborne, bukan di darat.
- Selang waktunya antara 5 dan 600 detik.
- Posisi state saat ini berada di dalam geofence Indonesia.
- Semua atribut yang dibutuhkan tersedia, yaitu posisi, ketinggian, kecepatan, arah, dan laju vertikal.

### 37. Kenapa selang waktunya 5 sampai 600 detik?

Selang di bawah 5 detik terlalu rapat dan bisa menghasilkan kecepatan turunan yang tidak stabil karena noise posisi. Selang di atas 600 detik terlalu jauh, sehingga pesawat sudah berubah arah atau ketinggian banyak dan pasangan state tidak lagi menggambarkan satu gerakan yang berurutan. Batas ini juga tercatat sebagai parameter di laporan.

### 38. Apa saja enam fitur model dan mengapa dipilih?

| Fitur | Arti | Satuan |
|---|---|---|
| `derived_speed_kmh` | Kecepatan dari jarak dua posisi dibagi selang waktu | km/jam |
| `reported_speed_kmh` | Kecepatan yang dilaporkan OpenSky | km/jam |
| `speed_gap_kmh` | Selisih mutlak dua kecepatan itu | km/jam |
| `altitude_rate_mps` | Laju perubahan ketinggian dari dua posisi | m/s |
| `reported_vertical_rate_mps` | Laju vertikal yang dilaporkan OpenSky | m/s |
| `turn_rate_deg_s` | Perubahan arah pesawat dibagi selang waktu | derajat/detik |

Fitur-fitur ini dipilih karena mewakili dinamika dasar gerak pesawat: kecepatan, konsistensi kecepatan dengan posisi, perubahan ketinggian, dan perubahan arah. Semuanya bisa dihitung dari state vector tanpa data tambahan.

### 39. Kenapa ada fitur selisih kecepatan?

Fitur ini membandingkan kecepatan yang dihitung dari perpindahan posisi dengan kecepatan yang dilaporkan OpenSky. Kalau keduanya jauh berbeda, ada indikasi posisi dan laporan kecepatan tidak konsisten. Bisa karena dinamika nyata, jarak polling yang renggang, atau ketidakakuratan pengamatan. Fitur ini yang paling sering menjadi pemicu pada batch terbaru.

### 40. Mengapa memakai kecepatan laporan OpenSky juga, bukan hanya hasil hitungan posisi?

Karena keduanya membawa informasi berbeda. Kecepatan dari posisi menunjukkan apa yang benar-benar terjadi di lintasan, sedangkan kecepatan laporan adalah nilai yang dikirim pesawat. Selisih keduanya justru menjadi sinyal penting. Kalau hanya memakai salah satu, ketidakkonsistenan antar-sumber tidak terlihat.

### 41. Bagaimana alur pelatihan model di batch?

1. Baca arsip Bronze baris per baris.
2. Simpan state terakhir per `icao24`.
3. Saat ada state baru untuk pesawat yang sama, bentuk transisi jika syaratnya terpenuhi.
4. Kumpulkan fitur transisi, maksimal 100.000 transisi terbaru.
5. Latih Isolation Forest pada matriks fitur.
6. Beri skor dan label prediksi pada transisi.
7. Ambil transisi berlabel kandidat, urutkan dari skor paling ekstrem, simpan maksimal 200 ke laporan.
8. Simpan artefak model beserta versi, fingerprint dataset, dan waktu latih.

### 42. Apa arti parameter model: 100 pohon, contamination 1%, max_samples 256, random_state 42?

- **100 pohon**: jumlah pohon isolasi yang dibuat. Lebih banyak pohon membuat skor lebih stabil.
- **contamination 0,01**: asumsi proporsi outlier sekitar 1%, sehingga ambang model ditetapkan untuk menandai sekitar 1% data.
- **max_samples 256**: setiap pohon mengambil sampel maksimal 256 titik. Subsampling membuat pohon lebih beragam dan mempercepat pelatihan.
- **random_state 42**: seed agar hasil pelatihan dan pemilihan acak bisa diulang.

### 43. Apakah contamination 1% berarti 1% data pasti anomali?

Bukan. Itu asumsi konfigurasi, bukan hasil pengukuran. Karena nilai itu yang dipakai, model memang cenderung menandai sekitar 1% transisi. Angka 242 kandidat bukan bukti bahwa 1% penerbangan benar-benar anomali, dan bukan ukuran akurasi.

### 44. Berapa data yang dipakai untuk melatih model?

Batch terbaru membaca 1.877.967 state dan membentuk 24.144 transisi valid. Kode membatasi maksimal 100.000 transisi terbaru dalam satu eksekusi, dan minimal 100 transisi agar model bisa dilatih. Dengan 24.144 transisi, semuanya masih di bawah batas maksimum.

### 45. Apakah model dilatih ulang setiap batch?

Ya. Setiap eksekusi batch melatih model baru dari arsip Bronze saat itu, lalu menimpa artefak `opensky_isolation_forest.pkl` beserta metadata versi dataset dan waktu latih. API memuat ulang artefak jika file model berubah.

### 46. Bagaimana versioning model dan dataset dilakukan?

Artefak menyimpan `model_version`, `dataset_version`, daftar fitur, dan `trained_at`. `dataset_version` adalah potongan hash SHA-256 dari matriks fitur, jadi berubah kalau datanya berubah. Versi model saat ini masih statis `opensky-iforest-v1`. Riwayat artefak lama belum disimpan sebagai registry, sehingga pemeliharaan versi model menjadi salah satu pengembangan lanjutan.

### 47. Apakah model yang dipakai batch sama dengan yang dipakai API inferensi?

Ya. Batch menulis artefak `.pkl`, lalu endpoint inferensi membaca artefak yang sama. Jadi inferensi satu transisi memakai model, daftar fitur, dan versi dataset yang sama dengan hasil batch terakhir.

### 48. Apakah model bisa menjelaskan kenapa sebuah transisi ditandai?

Model tidak memberi penjelasan resmi seperti SHAP. Sebagai gantinya, sistem menghitung petunjuk statistik: untuk setiap fitur, jarak nilai transisi dari median batch dibagi IQR fitur tersebut (atau simpangan baku bila IQR nol). Tiga fitur dengan simpangan terbesar disimpan sebagai alasan kandidat. Petunjuk ini membantu peninjau, tetapi bukan kontribusi resmi fitur terhadap skor.

### 49. Apakah alasan fitur itu sama dengan kontribusi fitur terhadap skor?

Tidak. Alasan fitur adalah ukuran jarak statistik dari kebiasaan batch, bukan decomposed contribution seperti SHAP. Isolation Forest tidak dijalankan ulang dengan fitur dihapus untuk mengukur kontribusi. Karena itu slide dan laporan menyebutnya petunjuk statistik.

### 50. Kenapa tangkapan "anomali" tidak disebut prediksi yang akurat?

Karena tidak ada label pembanding. Akurasi, precision, recall, dan F1 membutuhkan kebenaran acuan. Yang bisa dikatakan adalah model menandai transisi yang jarang menurut pola batch. Istilah yang dipakai adalah kandidat anomali atau penanda pola, bukan terbukti anomali.

### 51. Apakah sudah ada pembagian data latih dan data uji?

Belum. Batch saat ini melatih dan menilai data yang sama. Untuk evaluasi yang layak, data perlu dipisah berdasarkan waktu atau kelompok pesawat, supaya tidak ada kebocoran dari masa depan atau dari pesawat yang sama. Pemisahan berbasis waktu menjadi saran pengembangan.

### 52. Apakah 242 kandidat itu berarti 242 anomali nyata?

Belum tentu. Itu 242 transisi yang diberi label kandidat oleh model, dan beberapa di antaranya bisa berasal dari pesawat yang sama. Sebagian bisa jadi pola nyata yang tidak biasa, sebagian bisa jadi artefak data seperti posisi yang tertunda atau jarak polling yang tidak seragam. Semuanya perlu ditinjau.

### 53. Apakah skor model bisa dianggap probabilitas?

Tidak. `decision_score` adalah skor jarak relatif dari Isolation Forest, bukan probabilitas. Di laporan batch, `anomaly_score` adalah negasi skor keputusan, sehingga makin besar nilainya makin tidak biasa. Di API, `decision_score` masih skor mentah: nilai negatif menandakan kandidat, nilai positif menandakan dalam rentang lazim.

### 54. Apakah satu kandidat sama dengan satu pesawat atau satu kejadian?

Tidak. Satu kandidat adalah satu transisi, yaitu pasangan state untuk satu pesawat pada selang waktu tertentu. Satu pesawat bisa memiliki lebih dari satu transisi kandidat. Kandidat juga bukan satu insiden yang sudah terverifikasi.

---

## D. Hasil, contoh, dan cara membaca angka

### 55. Berapa hasil batch terakhir?

Batch terbaru:

- 1.877.967 state dipindai dari arsip Bronze.
- 24.144 transisi valid terbentuk.
- 242 transisi ditandai sebagai kandidat, sekitar 1,00% dari transisi.
- 200 kandidat disimpan di laporan, diambil dari skor paling ekstrem.
- Model `opensky-iforest-v1`, fingerprint dataset `a1212e45c2bede72`.

### 56. Mengapa kandidat yang ditampilkan 200, bukan 242?

Karena laporan membatasi 200 kandidat teratas agar ukuran laporan dan dashboard tetap wajar. Angka 242 tetap tercatat sebagai `anomaly_count`. Sisa 42 kandidat tidak disimpan detailnya di laporan, tetapi ikut dihitung.

### 57. Fitur apa yang paling sering menjadi pemicu utama?

Pada 200 kandidat yang ditampilkan:

| Pemicu utama | Jumlah | Persentase |
|---|---:|---:|
| Selisih kecepatan | 108 | 54% |
| Laju perubahan arah | 87 | 43,5% |
| Laju perubahan ketinggian | 5 | 2,5% |

Angka ini menghitung pemicu teratas tiap kandidat. Karena 108 + 87 + 5 = 200, persentasenya genap 100%. Meskipun kode menyimpan tiga alasan per kandidat, grafik slide memakai alasan pertama saja.

### 58. Apa arti dominasi selisih kecepatan dan laju perubahan arah?

Artinya mayoritas kandidat muncul karena posisi yang dilaporkan tidak cocok dengan kecepatan laporannya, atau karena arah pesawat berubah jauh lebih cepat dari kebiasaan batch. Itu petunjuk untuk meninjau kualitas data dan dinamika lintasan, bukan bukti pelanggaran atau bahaya.

### 59. Jelaskan contoh kandidat T7MEL.

T7MEL adalah kandidat dengan skor tertinggi di batch 20 Desember pada slide. Dalam transisi 8 detik, laju perubahan arahnya tercatat 3,995 derajat per detik, jauh di atas median batch 0,009 derajat per detik, sekitar 45,9 kali IQR. Laju ketinggian dari posisi juga turun tajam, sekitar -38,1 m/s, sementara laju vertikal yang dilaporkan sekitar -10,4 m/s. Model menandai polanya; penyebabnya bisa dinamika nyata, jarak polling, atau ketidakakuratan pengamatan, sehingga perlu ditinjau manusia.

### 60. Apakah kandidat berarti pesawat berbahaya atau melanggar aturan?

Tidak. Model tidak punya label keselamatan, regulasi, atau insiden. Hasilnya adalah kandidat statistik untuk ditinjau. Jangan pernah menyebut kandidat sebagai pesawat bermasalah atau pelanggaran.

### 61. Mengapa hasil batch 20 Desember dan laporan file bisa berbeda?

Karena batch dihitung ulang dari arsip Bronze yang terus bertambah. Setiap eksekusi bisa membaca jumlah state dan transisi yang berbeda, sehingga jumlah kandidat ikut berubah. Yang penting saat presentasi adalah menyebut tanggal eksekusi dan memastikan angka di slide, laporan, dan file Gold sama.

---

## E. Inferensi API dan dashboard

### 62. Bagaimana cara memakai endpoint inferensi?

Kirim `POST /api/v1/ml/anomaly-inference` dengan header `x-api-key` milik role operator. Body berisi `icao24`, `callsign` opsional, koordinat `latitude` dan `longitude`, lalu enam fitur: `derived_speed_kmh`, `reported_speed_kmh`, `speed_gap_kmh`, `altitude_rate_mps`, `reported_vertical_rate_mps`, dan `turn_rate_deg_s`.

### 63. Apa saja validasi di endpoint inferensi?

- `icao24` harus enam karakter heksadesimal.
- Koordinat harus dalam cakupan Indonesia, baik lewat rentang awal maupun pengecekan polygon geofence.
- Kecepatan 0 sampai 1600 km/jam.
- Laju ketinggian dan laju vertikal -100 sampai 100 m/s.
- Laju belok 0 sampai 360 derajat per detik.
- Pemanggil harus punya role operator. Tanpa kunci ditolak 401, role salah ditolak 403.
- Kalau artefak model belum tersedia, API mengembalikan 503.

### 64. Apa saja isi respons inferensi?

Respons memuat `icao24`, `callsign`, `scope`, `model_version`, `dataset_version`, `model_trained_at`, `inferred_at`, `anomaly` berupa boolean, `decision_score`, `status`, dan catatan bahwa hasilnya adalah penanda pola statistik, bukan bukti bahaya. Statusnya `ANOMALY_CANDIDATE` atau `WITHIN_TYPICAL_RANGE`.

### 65. Apakah inferensi langsung mengubah model atau menambah data latih?

Tidak. Inferensi hanya menilai satu transisi memakai artefak yang sudah ada. Model hanya dilatih ulang saat batch berjalan. Inferensi juga tidak otomatis memasukkan input ke data latih.

### 66. Apa saja yang ditampilkan dashboard?

Dashboard menampilkan peta Leaflet armada aktif, daftar pesawat dengan pencarian dan filter, informasi kualitas data, ringkasan hasil batch, kandidat anomali beserta alasan fitur, arsip posisi, dan tab penjelasan model serta arsitektur. Data live dan batch dimuat ulang tiap 15 detik.

### 67. Kenapa pergerakan pesawat di peta terlihat mulus?

Dashboard memakai dead reckoning: posisi pesawat dihitung maju tiap frame berdasarkan kecepatan dan arah terakhir, dibatasi maksimal 45 detik. Saat data baru masuk, posisi lama dibaurkan sekitar 1,2 detik agar tidak melompat. Ini hanya visualisasi; data yang disimpan tetap data asli dari stream.

### 68. Apakah dashboard real-time?

Lebih tepatnya near real-time. Producer mengambil data tiap 30 detik, consumer memprosesnya, lalu dashboard memuat ulang tiap 15 detik. Keterlambatan OpenSky atau rate limit bisa membuat data tidak langsung sampai.

### 69. Bagaimana dashboard memastikan hanya menampilkan wilayah Indonesia?

Filter geofence dilakukan di beberapa tempat: producer menyaring data OpenSky, quality gate menolak posisi di luar Indonesia, dan API juga memfilter data live berdasarkan polygon Indonesia sebelum disajikan. Dengan begitu cakupan Indonesia konsisten di jalur data dan tampilan.

---

## F. Operasional, keamanan, dan pengujian

### 70. Bagaimana sistem dipantau?

Ada Prometheus untuk mengumpulkan metrik, Grafana untuk menampilkan dasbor operasi, dan Alertmanager untuk mengirim alert ke webhook lokal. Metrik mencakup event, jumlah baris job, durasi job, lag stream, freshness, rasio kualitas, error API, jumlah inferensi, penggunaan CPU/memori, serta model yang dimuat. Log terstruktur disimpan dalam format JSON, dan log audit mencatat akses API.

### 71. Tiga alert apa saja yang tersedia?

- `BatchJobFailed`: job batch berstatus FAILED dalam 10 menit, bertahan 1 menit.
- `StreamLagOrFreshnessHigh`: lag stream di atas 120 detik atau freshness di atas 300 detik selama 2 menit.
- `ServiceResourceUnhealthy`: CPU di atas 90%, memori di atas 1500 MB, atau API mati selama 3 menit.

### 72. Kalau ingest gagal, apakah ada alert?

Kerangkanya ada, tetapi belum menangkap semua kegagalan ingest. Saat ini:

- Producer yang gagal mengambil data OpenSky hanya mencatat log error, tidak menaikkan metrik gagal.
- Aturan `ServiceResourceUnhealthy` hanya memeriksa API, belum producer atau consumer.
- Metrik freshness selalu direset ke 0 saat flush berhasil dan tidak pernah menua, sementara lag direset ke 0 saat tidak ada pesan. Jadi stream yang berhenti justru terlihat normal.
- `BatchJobFailed` menghitung baris berstatus FAILED. Kalau job gagal sebelum ada baris terproses, nilainya tetap 0 sehingga alert tidak menyala.
- Alert dikirim ke webhook lokal dan hanya dicatat di `evidence/alerts/alert_history.jsonl`, belum diteruskan ke email, Slack, atau Telegram.

Perbaikannya: tambahkan alert pada `up{job=...}` dan `absent(...)` untuk producer, consumer, dan scheduler; hitung freshness dari umur data terbaru; tambahkan penghitung kegagalan fetch; dan pasang penerima notifikasi eksternal bila diperlukan.

### 73. Bagaimana backup dan restore?

Skrip `scripts/backup.py` membuat manifest dan checksum untuk file proyek, defaultnya menyimpan versi terbaru. `scripts/restore.py` bisa dijalankan sebagai dry-run atau restore penuh ke folder terpisah. Restore sudah diuji dan buktinya tersimpan, termasuk laporan dry-run dan restore penuh.

### 74. Bagaimana keamanan akses API?

API memakai API key dengan tiga peran: viewer, operator, dan admin. Route membaca cukup untuk viewer, inferensi butuh operator, dan akses penuh untuk admin. Tanpa kunci menghasilkan 401, role tidak sesuai menghasilkan 403. CORS dibatasi untuk origin dashboard, dan request dicatat ke logs audit. Yang masih perlu diperbaiki: kredensial role database di konfigurasi lokal masih statis dan perlu dipindah ke secret.

### 75. Apakah proyek ini menyimpan data pribadi?

Data yang dipakai adalah data pesawat yang disiarkan secara publik melalui OpenSky, seperti identitas ICAO24, callsign, posisi, ketinggian, kecepatan, dan arah. Tidak ada data penumpang atau data pribadi penumpang. Tetap saja, data ini tidak boleh dipakai untuk menuduh atau menghakimi pihak tertentu.

### 76. Bagaimana pengujian proyek?

Ada 26 test yang mencakup unit dan integrasi, dengan coverage sekitar 52% berdasarkan bukti tersimpan. Test mencakup pipeline, kualitas data, replay, RBAC 401/403, dan inferensi. Build dashboard dengan Vite juga berhasil. Yang belum tercakup adalah evaluasi model berlabel dan uji end-to-end kegagalan ingest.

---

## G. Pertanyaan kritis dan pengembangan lanjutan

### 77. Apa kelemahan terbesar proyek ini?

- Belum ada label tervalidasi, sehingga kualitas deteksi belum bisa diukur dengan precision, recall, atau F1.
- Evaluasi model masih in-sample, belum memakai data uji berbasis waktu.
- Alerting belum menangkap kegagalan ingest secara andal dan belum mengirim notifikasi ke pengguna.
- Versi model masih statis dan riwayat artefak belum masuk registry.
- Cakupan data bergantung pada OpenSky publik yang bisa terlambat atau terbatasi.

### 78. Kalau diberi waktu satu bulan, apa yang pertama diperbaiki?

Urutannya: validasi kandidat bersama ahli penerbangan untuk membuat skema label, evaluasi berbasis waktu dengan data uji terpisah, pembandingan model pada data uji yang sama, lalu penutupan celah alerting ingest dan versioning model. Setelah itu baru penambahan fitur konteks penerbangan.

### 79. Bagaimana membuat model lebih akurat?

Yang paling penting bukan mengganti algoritma, tetapi mendapatkan label yang benar. Setelah itu: pisahkan data latih dan uji berdasarkan waktu, laporkan precision, recall, F1, dan false-positive rate, bandingkan beberapa model pada data uji yang sama, tambahkan fitur konteks seperti fase penerbangan dan kualitas sinyal, serta pantau pergeseran distribusi fitur.

### 80. Apakah proyek ini scalable?

Untuk skala prototipe, ya. Redpanda memisahkan produsen dan konsumen, Parquet dan JSONL bisa tumbuh, dan batch membatasi jumlah transisi. Kalau data naik ke jutaan transisi per jam, bagian yang perlu ditingkatkan adalah pemrosesan batch dan penyimpanan lokal. Pilihan lanjutannya memakai Spark atau Flink untuk transformasi terdistribusi dan object storage.

### 81. Kenapa tidak memakai Spark atau Flink?

Karena volume proyek ini masih puluhan ribu transisi per batch dan satu mesin cukup. Menambahkan Spark atau Flink akan memperbesar kompleksitas operasional tanpa manfaat sebanding. Teknologi itu baru masuk akal kalau data sudah terlalu besar untuk satu proses Python.

### 82. Apakah proyek ini hanya CRUD dan dashboard?

Bukan. Ada stream broker, arsip append-only, replay idempoten, quality gate, DLQ, batch terjadwal, pelatihan model, artefak berversi, inferensi berotorisasi, observability, backup, dan dashboard. CRUD hanyalah sebagian kecil dari alur itu.

### 83. Apakah proyek ini bisa menggantikan sistem keselamatan penerbangan?

Tidak. Proyek ini alat bantu peninjauan pola dari data publik, bukan sistem keselamatan, bukan ATC, dan bukan penentu tindakan operasional. Kandidat yang dihasilkan harus ditinjau manusia dan belum punya label kebenaran acuan.

### 84. Apa nilai baru proyek ini dibanding penelitian yang sudah ada?

Proyek ini bukan mengklaim algoritma baru. Nilainya adalah implementasi platform data end-to-end yang menghubungkan stream, arsip berlapis, batch, model tanpa label, penjelasan statistik kandidat, API, dashboard, keamanan, dan operasional dalam satu proyek yang bisa dijalankan dan ditelusuri.

### 85. Bagaimana memastikan model tidak memburuk seiring waktu?

Perlu pemantauan pergeseran data dan distribusi fitur, evaluasi berkala dengan label baru, retraining terjadwal, serta registry versi model dan dataset. Fingerprint dataset sudah ada sebagai langkah awal, tetapi belum ada pemantauan drift otomatis.

### 86. Apakah OpenSky dapat diandalkan untuk sistem produksi?

OpenSky adalah sumber publik yang dikumpulkan dari jaringan sensor sukarela. Kualitas, keterlambatan, dan ketersediaannya bisa berubah, termasuk rate limit 429. Untuk prototipe akademik ini cukup, tetapi untuk produksi perlu sumber cadangan, perjanjian layanan, dan pemantauan kualitas yang lebih ketat.

---

## H. Jawaban singkat yang bisa dipakai saat waktu terbatas

- **Apa itu SkyPulse?** Platform data penerbangan Indonesia berbasis OpenSky dengan stream live, arsip Bronze/Silver/Gold, batch deteksi anomali, API, dan dashboard.
- **Modelnya apa?** Isolation Forest tanpa label untuk menandai transisi lintasan yang jarang.
- **Kenapa Isolation Forest?** Karena tidak butuh label, cocok untuk titik yang sedikit dan berbeda, ringan, dan bisa diatur proporsi kandidatnya.
- **Berapa fiturnya?** Enam fitur: kecepatan turunan, kecepatan laporan, selisih kecepatan, laju ketinggian, laju vertikal laporan, dan laju belok.
- **Hasil terakhir?** 1.877.967 state, 24.144 transisi, 242 kandidat, 200 ditampilkan, sekitar 1% karena contamination.
- **Apakah 242 itu anomali nyata?** Belum tentu, itu kandidat statistik untuk ditinjau.
- **Apakah sudah ada akurasi?** Belum, karena belum ada label tervalidasi.
- **Kenapa tidak pakai supervised?** Karena belum ada label, dan membuat label sendiri akan membuat evaluasi melingkar.
- **Apa gunanya alasan fitur?** Memberi petunjuk fitur yang paling menyimpang dari median batch, bukan kontribusi resmi model.
- **Satu kalimat penutup:** SkyPulse menunjukkan alur data dari sinyal mentah sampai kandidat yang bisa ditinjau, dengan batas interpretasi yang jelas.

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

---

## J. Catatan yang perlu disiapkan sebelum sidang

1. **Samakan angka laporan dan slide.** Laporan masih memakai 22.872 transisi dan 229 kandidat, sedangkan slide dan laporan Gold terbaru memakai 24.144 dan 242. Pilih satu waktu acuan dan sebutkan tanggalnya.
2. **Siapkan jawaban jujur soal alerting ingest.** Kerangka monitoring ada, tetapi belum semua kegagalan ingest memicu alert dan notifikasi hanya tercatat di webhook lokal.
3. **Siapkan jawaban soal versioning.** Versi model masih statis dan artefak lama belum masuk registry; fingerprint dataset sudah ada.
4. **Siapkan jawaban soal kredensial database.** Kredensial lokal di `config/init_db.sql` masih statis dan perlu dipindah ke secret.
5. **Jangan mengklaim akurasi atau keselamatan.** Tekankan bahwa 242 adalah kandidat, contamination 1% adalah asumsi, dan evaluasi berlabel belum tersedia.
