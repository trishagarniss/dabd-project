# Narasi Presentasi Final SkyPulse (DABD)

Disusun berdasarkan `PresentasiFinal_SkyPulse_DABD.pdf` (**13 slide**, tanggal sampul **21 Desember 2026**). Setiap slide memuat ringkasan poin tampilan dan naskah narasi lengkap Bahasa Indonesia yang siap dibacakan.

---

## Slide 1: Sampul - SKYPULSE

**Poin di slide:**
- Judul: `SKYPULSE`
- Keterangan: `KELOMPOK 4`, `21 DESEMBER 2026`, `DESAIN APLIKASI DAN BIG DATA`

**Narasi:**

> Selamat pagi/siang Bapak/Ibu dosen dan teman-teman sekalian. Kami dari Kelompok 4 akan mempresentasikan proyek akhir mata kuliah Desain Aplikasi dan Big Data yang kami beri nama **SkyPulse**. Secara garis besar, SkyPulse adalah platform data penerbangan untuk wilayah Indonesia yang menangani data dari penarikan langsung hingga penyajian dan pemantauannya. Mari kita masuk ke pengenalan tim dan gambaran inti proyek di slide berikutnya.

---

## Slide 2: Identitas Proyek dan Tim - SKYPULSE

**Poin di slide:**
- Subjudul: `PLATFORM DATA PENERBANGAN INDONESIA BERBASIS OPENSKY`
- `KEY FACT`: Dari *state* pesawat mentah sampai kandidat anomali lintasan yang bisa ditinjau: stream, arsip berlapis, batch terjadwal, dan dashboard.
- Anggota Kelompok 4:
  - Stefani Ayudya P (`L0224011`)
  - Trisha Garnis W (`L0224012`)
  - Alvian Damar B H (`L0224014`)
  - Talitha Sukma M (`L0224037`)

**Narasi:**

> SkyPulse adalah platform data penerbangan Indonesia berbasis **OpenSky**. Inti dari proyek ini bisa dilihat di kotak *Key Fact* sebelah kiri: kami mengolah catatan posisi pesawat yang masih mentah menjadi kandidat anomali lintasan yang siap ditinjau pengguna.
>
> Untuk mencapainya, sistem ini memadukan empat pilar utama, yaitu jalur *stream* untuk kondisi terkini, arsip data berlapis agar riwayat tetap terjaga, pemrosesan *batch* terjadwal untuk melatih model, dan dashboard untuk visualisasi. Proyek ini disusun oleh Kelompok 4 yang beranggotakan Stefani Ayudya, Trisha Garnis, Alvian Damar, dan Talitha Sukma. Berikutnya adalah agenda pembahasan kita hari ini.

---

## Slide 3: Agenda - YANG AKAN DIBAHAS

**Poin di slide:**
- `01 KONTEKS`: Masalah, tujuan, batasan
- `02 ARSITEKTUR`: Stream, batch, layer data
- `03 MODEL`: Fitur, model, hasil
- `04 PENYAJIAN`: API, dashboard
- `05 OPERASI`: Alert, mutu, roadmap

**Narasi:**

> Presentasi kami dibagi menjadi lima bagian. Pertama, **Konteks**, yang membahas masalah, tujuan, dan batasan proyek. Kedua, **Arsitektur**, yang menguraikan jalur *stream*, jalur *batch*, dan lapisan datanya. Ketiga, **Model**, mulai dari perancangan fitur, cara kerja Isolation Forest, hingga cara sistem menjelaskan kandidat anomali. Keempat, **Penyajian**, yang menampilkan hasil akhirnya lewat API dan dashboard. Kelima, **Operasi**, yang mencakup pemantauan kesehatan sistem, peringatan dini, serta mekanisme pencadangan dan pemulihan. Kita mulai dari bagian pertama, yaitu Konteks.

---

## Slide 4: Konteks - MASALAH, TUJUAN, DAN BATASAN

**Poin di slide:**
- **Masalah:** `01 REAL-TIME` (keadaan terkini tetap segar), `02 STREAM SAJA TIDAK CUKUP` (butuh arsip untuk hitung ulang dan audit), `03 ANOMALI BUTUH PENJELASAN` (perlu tahu fitur penyimpang dan jaraknya).
- **Tujuan:** `01` Pipeline OpenSky dua jalur dari arsip yang sama; `02` Lapisan Bronze, Silver, Gold dengan API *read-only*; `03` Model tanpa label beserta alasannya; `04` Dashboard Indonesia (armada live, hasil batch, kualitas data).
- **Batasan:** Geofence Indonesia, atribut posisi dan gerak memadai, keluaran berupa kandidat anomali statistik (bukan penentuan penyebab, tingkat bahaya, atau rekomendasi tindakan), serta belum ada label kejadian tervalidasi sehingga `precision`, `recall`, dan `F1-score` belum dapat dihitung.

**Narasi:**

> Ada tiga masalah utama yang ingin diselesaikan oleh SkyPulse. Pertama, sifat data penerbangan yang **real-time**: posisi, kecepatan, dan arah pesawat berubah setiap detik, sehingga sistem harus menjaga tampilan kondisi terkini tetap segar. Kedua, **stream saja tidak cukup**: apabila data hanya lewat di aliran langsung tanpa disimpan, kita tidak bisa mengaudit kejadian lama atau menghitung ulang pola pergerakan. Ketiga, **anomali butuh penjelasan**: menandai sebuah transisi sebagai "aneh" belum cukup membantu pengguna jika tidak disertai informasi fitur mana yang menyimpang dan seberapa jauh penyimpangannya.
>
> Dari masalah tersebut, kami menetapkan empat tujuan: membangun pipeline OpenSky dua jalur (*stream* dan *batch*) yang bertumpu pada arsip yang sama; menata penyimpanan menjadi lapisan Bronze, Silver, dan Gold yang dilayani lewat API *read-only* (hanya baca); menerapkan model tanpa label yang menandai transisi lintasan jarang beserta alasannya; dan menyediakan dashboard Indonesia yang memadukan armada live, hasil batch, dan kualitas data.
>
> Kami juga menetapkan batasan yang jelas. Analisis hanya mencakup pesawat di dalam *geofence* (batas wilayah geografis) Indonesia dan hanya memproses pasangan *state* dengan atribut posisi serta gerak yang lengkap. Model Isolation Forest di sini menghasilkan **kandidat anomali statistik**, bukan penentu penyebab, tingkat bahaya, ataupun rekomendasi tindakan. Karena belum tersedia label kejadian yang tervalidasi, metrik evaluasi klasik seperti *precision*, *recall*, dan *F1-score* belum dapat dihitung. Selanjutnya, mari kita masuk ke gambaran arsitektur sistemnya.

---

## Slide 5: Gambaran Umum - ARSITEKTUR

**Poin di slide:**
- **Jalur Stream (polling tiap `30 detik`):** OpenSky (`states/all`) -> Producer (`poll 30 detik, metadata`) -> Bronze (`JSONL, append-only`) -> Redpanda (`topik event`) -> Consumer (`validasi, dedup, DLQ`) -> Serving (`FastAPI + Dashboard`).
- **Jalur Batch (saat start, lalu tiap `24 jam`, dari Bronze):** Scheduler (`start + tiap 24 jam`) -> Fitur Transisi (`6 fitur per pasangan`) -> Isolation Forest (`tanpa label, 1%`) -> Gold Report (`JSON + model.pkl`).

**Narasi:**

> Slide ini merangkum keseluruhan arsitektur SkyPulse dalam dua jalur yang berbagi satu sumber arsip.
>
> Di baris atas adalah **jalur stream**. Setiap 30 detik, Producer memanggil endpoint `states/all` milik OpenSky dan menambahkan metadata. Sebelum masuk ke antrean stream, data mentah langsung disimpan ke lapisan **Bronze** dalam format JSONL secara *append-only* (hanya menambah baris baru tanpa mengubah catatan lama). Setelah aman tersimpan, event dikirim ke broker **Redpanda**, lalu diproses oleh **Consumer** untuk validasi skema, deduplikasi (mencegah data ganda), serta pemisahan data gagal ke *Dead Letter Queue* (DLQ). Data bersihnya kemudian tersedia di lapisan **Serving** melalui FastAPI dan Dashboard.
>
> Di baris bawah adalah **jalur batch**. Jalur ini tidak memanggil ulang OpenSky, melainkan membaca arsip Bronze yang sudah terkumpul. Scheduler berjalan saat sistem mulai dan berulang setiap 24 jam untuk membentuk 6 fitur transisi per pasangan posisi, melatih model Isolation Forest tanpa label dengan ambang 1%, lalu menulis laporan Gold dalam bentuk JSON serta berkas model `.pkl`. Mari kita lihat detail masing-masing jalur, dimulai dari jalur *stream*.

---

## Slide 6: ARSITEKTUR JALUR STREAM

**Poin di slide:**
- `01 Poll OpenSky`: Ambil `/states/all` dalam kotak cakupan Indonesia, saring dengan geofence.
- `02 Simpan ke Bronze`: Event mentah + metadata ditulis *append-only* ke JSONL sebelum dipublikasikan.
- `03 Publish`: Event masuk topik stream Redpanda.
- `04 Consumer` (disorot): Validasi, dedup berdasarkan event ID, tangani event terlambat, kirim yang gagal ke DLQ.
- `05 Serving`: Keadaan terbaru per pesawat tersedia lewat API *read-only*.
- `06 Dashboard`: Polling API tiap `15 detik`; ikon pesawat tetap bergerak di antara pembaruan.

**Narasi:**

> Jalur *stream* mengalir melalui enam langkah terstruktur. Langkah pertama, **Poll OpenSky**: sistem menarik posisi pesawat dalam kotak koordinat Indonesia lalu menyaringnya sesuai batas *geofence*. Langkah kedua, **Simpan ke Bronze**: catatan mentah beserta metadata langsung ditulis ke arsip JSONL sebelum dipublikasikan ke broker pesan. Tujuannya agar bila komponen hilir mengalami gangguan, data mentah tetap aman untuk diputar ulang.
>
> Langkah ketiga, **Publish**: event masuk ke topik Redpanda untuk dibaca oleh Consumer. Langkah keempat yang kami soroti adalah **Consumer**, karena di tahap inilah gerbang mutu data berjalan. Consumer memvalidasi format data, menyaring duplikat berdasarkan ID event, menangani data yang datang terlambat, dan mengarahkan event yang gagal validasi ke DLQ agar tidak merusak data bersih.
>
> Langkah kelima, **Serving**: kondisi terkini setiap pesawat diekspos melalui API *read-only*. Terakhir pada langkah keenam, **Dashboard** mengambil pembaruan dari API setiap 15 detik, dan di antara jeda tersebut ikon pesawat tetap digerakkan secara halus agar pergerakan di peta terasa berkesinambungan. Setelah jalur *stream*, mari kita lihat bagaimana jalur *batch* bekerja.

---

## Slide 7: JALUR BATCH & Jadwal Eksekusi

**Poin di slide:**
- **Alur Jalur Batch:**
  - `BACA ARSIP BRONZE`: Memindai `1.877.967` state dari `flight_events_raw.jsonl` (bukan meminta ulang histori ke OpenSky).
  - `KELOMPOKKAN PER PESAWAT`: State diurutkan per `ICAO24`; pasangan berurutan dijadikan kandidat transisi.
  - `SARING TRANSISI VALID`: Keduanya *airborne* dan berjarak `5–600 detik`; terbentuk `24.144` transisi.
  - `LATIH & NILAI MODEL`: `6` fitur per transisi -> Isolation Forest -> `242` kandidat, `200` skor tertinggi disimpan.
  - `TULIS LAPORAN GOLD`: `opensky_anomaly_report.json`, artefak model `.pkl`, catat *lineage*, metrik, dan *snapshot*.
- **Jadwal & Eksekusi:** Batch terakhir `20 Des 2026`, mulai `22.33.29 WIB`, selesai `22.34.38 WIB`, durasi `± 69 detik`, interval `86.400 dtk (24 jam)`, status `READY`, serta perintah eksekusi manual via `docker compose exec scheduler`.

**Narasi:**

> Jalur *batch* mengolah arsip historis melalui lima tahapan utama. Pertama, sistem memindai **1.877.967 catatan posisi** (*state*) langsung dari berkas `flight_events_raw.jsonl` di Bronze, tanpa membebani server OpenSky untuk meminta ulang data lama. Kedua, seluruh catatan diurutkan per pesawat berdasarkan kode unik **ICAO24**, lalu dua titik yang berurutan dipasangkan menjadi kandidat transisi.
>
> Ketiga, pasangan tersebut disaring agar hanya menyisakan transisi yang valid secara fisik: kedua titik harus berada di udara (*airborne*) dan berselang waktu antara **5 hingga 600 detik**. Rentang ini penting supaya selang yang terlalu sempit tidak memicu lonjakan kecepatan semu akibat pembulatan posisi, sementara selang di atas 10 menit tidak membandingkan dua segmen terbang yang terputus. Dari hampir 1,88 juta catatan mentah, penyaringan menghasilkan **24.144 transisi valid**.
>
> Keempat, enam fitur dihitung untuk tiap transisi dan dinilai oleh Isolation Forest. Model menandai **242 kandidat anomali** (sekitar 1% dari transisi valid), lalu **200 kandidat dengan skor tertinggi** disimpan agar peninjauan tetap fokus. Kelima, sistem menulis laporan Gold (`opensky_anomaly_report.json`), menyimpan berkas model `.pkl`, serta mencatat *lineage* (jejak asal-usul data), metrik eksekusi, dan *snapshot*.
>
> Pada panel **Jadwal & Eksekusi** di kanan terlihat hasil run batch terakhir pada **20 Desember 2026** dari pukul **22.33.29** hingga **22.34.38 WIB** dengan durasi sekitar **69 detik** dan status **READY**. Secara bawaan, batch berjalan otomatis setiap **24 jam** (`86.400 detik`) dan juga dapat dipicu manual lewat perintah scheduler yang tertera. Berikutnya, mari kita lihat penataan seluruh berkas ini dalam tiga lapisan data.

---

## Slide 8: LAPISAN DATA

**Poin di slide:**
- **BRONZE (Arsip Mentah):** `flight_events_raw.jsonl` (stream append-only), `opensky_states_hourly.jsonl` (snapshot per jam), `opensky_flights_indonesia.jsonl` (riwayat kedatangan & keberangkatan). Sumber replay, audit, dan input batch.
- **SILVER (Data Tervalidasi):** `flight_states_clean` (Parquet berversi per pesawat), `dlq_events.parquet` (karantina gagal validasi), `dedup.sqlite3` (penanda event yang sudah diproses). Dipakai jalur live dan siap untuk analitik.
- **GOLD (Siap Dikonsumsi):** `opensky_anomaly_report.json` (ringkasan batch + kandidat + alasan), `opensky_isolation_forest.pkl` (model, fitur, versi dataset), `gold marts (.parquet)` (kepadatan udara, bandara, penerbangan aktif). Dibaca API dan dashboard.
- **Tata Kelola Bawah:** `PostgreSQL` (metadata pipeline & tabel serving), `Lineage` (input -> output tiap run tercatat), `Retensi` (snapshot disimpan maksimal `5` versi per dataset).

**Narasi:**

> Penyimpanan SkyPulse ditata dalam arsitektur tiga lapis: Bronze, Silver, dan Gold, agar data mentah, data bersih, dan hasil analisis tidak saling bercampur.
>
> Lapisan **Bronze** menyimpan arsip mentah apa adanya dalam format JSONL, mencakup rekaman stream `flight_events_raw.jsonl`, *snapshot* posisi per jam, serta riwayat kedatangan dan keberangkatan di Indonesia. Lapisan ini menjadi sumber *replay*, audit, dan input jalur *batch*.
>
> Lapisan **Silver** berisi data yang sudah lolos validasi dan pembersihan. Catatan posisi bersih disimpan sebagai berkas Parquet berversi per pesawat di `flight_states_clean` agar pembacaan analitik cepat, event yang gagal validasi dikarantina di `dlq_events.parquet`, dan daftar event yang sudah diproses dicatat di `dedup.sqlite3` untuk mencegah pemrosesan ganda.
>
> Lapisan **Gold** merupakan produk siap konsumsi untuk API dan dashboard, berisi laporan anomali JSON, model terlatih `.pkl`, serta *gold marts* berbentuk Parquet untuk ringkasan kepadatan udara, bandara, dan penerbangan aktif.
>
> Seluruh lapisan ini ditopang tiga komponen tata kelola di bagian bawah: **PostgreSQL** untuk metadata pipeline dan tabel *serving*, pencatatan **Lineage** yang merekam hubungan input ke output pada setiap eksekusi, serta aturan **Retensi** yang membatasi penyimpanan maksimal 5 versi *snapshot* per dataset agar kapasitas disk tetap terjaga. Dari struktur data ini, kita masuk ke bagian ketiga, yaitu perancangan 6 fitur untuk model.

---

## Slide 9: 6 FITUR

**Poin di slide:**
- **Syarat pemakaian state:** pesawat sama (`ICAO24` sama), keduanya *airborne* (`on_ground = false`), selang `5–600 detik`, di dalam *geofence* Indonesia, minimal `100` dan maksimal `100.000` transisi untuk melatih model. Output: satu baris berisi `6` angka + skor anomali.
- **Tabel 6 fitur:**
  1. `derived_speed_kmh` (`km/jam`): kecepatan dari jarak posisi dibagi selang waktu.
  2. `reported_speed_kmh` (`km/jam`): kecepatan yang dilaporkan OpenSky.
  3. `speed_gap_kmh` (`km/jam`): selisih mutlak keduanya.
  4. `altitude_rate_mps` (`m/s`): laju perubahan ketinggian dari posisi.
  5. `reported_vertical_rate_mps` (`m/s`): laju vertikal yang dilaporkan OpenSky.
  6. `turn_rate_deg_s` (`°/detik`): laju perubahan arah (*heading*) pesawat.

**Narasi:**

> Sebelum melatih model, sepasang catatan posisi harus memenuhi lima syarat di kotak kiri: berasal dari pesawat dengan `ICAO24` yang sama, kedua titik sedang mengudara (`on_ground = false`), berjarak waktu 5 hingga 600 detik, berada di wilayah *geofence* Indonesia, serta tersedia minimal 100 dan maksimal 100.000 transisi dalam satu pelatihan agar model stabil dan tetap ringan.
>
> Dari setiap transisi yang lolos, sistem mengekstrak **enam fitur** numerik di tabel kanan. Tiga fitur pertama berfokus pada kecepatan dalam km/jam: `derived_speed_kmh` menghitung kecepatan nyata dari perpindahan jarak dibagi waktu; `reported_speed_kmh` mengambil kecepatan yang dilaporkan langsung oleh pesawat; dan `speed_gap_kmh` mengukur selisih mutlak antara keduanya. Jika posisi di peta melompat tidak wajar dibanding kecepatan laporan, nilai *speed gap* ini langsung melonjak.
>
> Dua fitur berikutnya mengukur gerak naik-turun dalam meter per detik, yaitu `altitude_rate_mps` dari selisih ketinggian posisi dan `reported_vertical_rate_mps` dari laporan OpenSky. Fitur keenam adalah `turn_rate_deg_s` atau laju belok dalam derajat per detik untuk menangkap perubahan arah yang tajam. Setiap transisi lalu direpresentasikan sebagai enam angka ini beserta skor anomalinya di model Isolation Forest.

---

## Slide 10: ISOLATION FOREST

**Poin di slide:**
- **Cara kerja 3 langkah:** `01 Pisahkan secara acak` (potong data berulang pada satu fitur), `02 Hitung panjang jalur` (titik yang terisolasi dalam sedikit langkah dianggap tidak biasa), `03 Terapkan ambang` (kontaminasi `1%`).
- **Parameter model dan data:** `100` pohon keputusan (`n_estimators`), `1%` kontaminasi (`contamination = 0,01`), `256` maks. sampel per pohon (`max_samples`), `42` *random state*.
- **Artefak:** `opensky-isolation-forest-v1`, sidik dataset `a1212e45c2bede72`, waktu latih dan daftar fitur ikut disimpan.
- **Tanpa label:** Belajar dari kepadatan pola, bukan dari contoh 'anomali'; keluarannya kandidat untuk ditinjau manusia.

**Narasi:**

> Kami memilih **Isolation Forest** karena data posisi OpenSky tidak memiliki label "normal" maupun "anomali", sehingga metode *unsupervised* (tanpa label) yang memisahkan pola jarang dari kerumunan data menjadi pendekatan yang paling sesuai.
>
> Cara kerjanya berlangsung dalam tiga langkah. Pertama, algoritma memotong data secara acak berdasarkan salah satu dari enam fitur berulang kali hingga membentuk hutan pohon keputusan. Kedua, sistem menghitung panjang jalur atau jumlah potongan yang dibutuhkan untuk mengisolasi satu transisi. Titik yang berada di tengah kerumunan pola wajar memerlukan banyak potongan untuk dipisahkan, sedangkan titik yang menyimpang jauh akan langsung terisolasi dalam sedikit langkah. Ketiga, kami menerapkan ambang kontaminasi **1%**, artinya sekitar 1% transisi dengan jalur isolasi terpendek ditandai sebagai kandidat anomali.
>
> Untuk menjamin hasil yang konsisten, pelatihan memakai parameter tetap: **100** pohon keputusan, tingkat kontaminasi **0,01**, maksimal **256** sampel per pohon agar proses tetap cepat, dan *random state* **42** supaya pelatihan dapat direproduksi ulang. Artefaknya disimpan sebagai `opensky-isolation-forest-v1` lengkap dengan sidik dataset `a1212e45c2bede72`, waktu latih, dan daftar fitur. Sesuai sifatnya yang tanpa label, keluaran model ini adalah **kandidat untuk ditinjau manusia**, bukan keputusan final. Di slide berikutnya, kita bahas bagaimana sistem menyusun alasan bagi setiap kandidat tersebut.

---

## Slide 11: PENJELASAN KANDIDAT ANOMALI

**Poin di slide:**
- **Tiga langkah pasca-model:**
  1. `Ukur simpangan tiap fitur`: selisih nilai fitur dari median batch, dibagi rentang wajar (`IQR`; jika nol, pakai simpangan baku).
  2. `Ambil tiga yang terjauh`: fitur dengan simpangan terbesar disimpan sebagai alasan kandidat.
  3. `Simpan angkanya`: label fitur, nilai, median batch, dan jarak dari rentang wajar ikut ditulis di laporan.
- **Fitur pemicu utama yang paling sering muncul:**
  - `SELISIH KECEPATAN (54%)`
  - `LAJU PERUBAHAN ARAH (43,5%)`
  - `LAJU PERUBAHAN KETINGGIAN (2,5%)`

**Narasi:**

> Karena Isolation Forest hanya memberikan skor tanpa menjelaskan alasannya, SkyPulse menambahkan tiga langkah perhitungan statistik setelah kandidat terpilih agar hasilnya mudah dipahami oleh peninjau.
>
> Pertama, sistem **mengukur simpangan setiap fitur** terhadap **median batch** (nilai tengah pada batch tersebut), lalu membaginya dengan **IQR** atau rentang wajar antarkuartil. Median dan IQR dipilih karena lebih tahan terhadap angka ekstrem; apabila IQR bernilai nol, sistem otomatis memakai simpangan baku sebagai pembagi. Kedua, sistem **mengambil tiga fitur dengan simpangan terjauh** sebagai alasan utama kandidat. Ketiga, nama fitur, nilai aktual, median batch, dan jarak penyimpangannya ikut dicatat ke laporan Gold. Perlu dicatat bahwa alasan ini adalah petunjuk statistik dari sebaran batch, bukan bobot kontribusi langsung di dalam pohon model.
>
> Pada kotak sebelah kanan terlihat ringkasan fitur pemicu utama yang paling sering muncul pada laporan kandidat: **selisih kecepatan** mendominasi di angka **54%**, disusul **laju perubahan arah** sebesar **43,5%**, dan **laju perubahan ketinggian** hanya **2,5%**. Artinya, sebagian besar kandidat ditandai karena posisi yang tercatat tidak sejalan dengan kecepatan laporannya atau arah pesawat berubah jauh lebih cepat dibanding kebiasaan armada di batch yang sama, bukan karena perubahan naik-turunnya pesawat. Sekarang mari kita lihat bagaimana seluruh hasil ini disajikan ke pengguna pada dashboard.

---

## Slide 12: DASHBOARD

**Poin di slide:**
- **Tangkapan layar lokal (`20 Desember 2026`):** `745` pesawat dalam cakupan Indonesia (`551 km/j`, `4.650 m`, umur data `3264s`).
- **Yang tampil di dashboard:**
  - `Peta Leaflet`: ikon tiap pesawat aktif berputar sesuai arah, dirender di *canvas* agar ribuan marker tetap ringan.
  - `Flight Strip & Filter`: cari *callsign* / `ICAO24`, saring negara dan kondisi, urutkan hasil.
  - `Tab Analisis`: `Live`, `Arsip posisi`, `Model`, `Arsitektur`, `Kualitas` beserta *lineage*.
  - `Refresh 15 detik`: data *live* dan *batch* dimuat ulang otomatis.

**Narasi:**

> Bagian keempat adalah penyajian hasil melalui dashboard web SkyPulse yang memfokuskan tampilan pada ruang udara Indonesia. Pada tangkapan layar bertanggal **20 Desember 2026** ini, terpantau **745 pesawat** berada dalam cakupan Indonesia.
>
> Di area tengah terdapat **Peta Leaflet** yang merender ikon setiap pesawat menggunakan *canvas* dan memutarnya sesuai arah terbang, sehingga peta tetap ringan digeser maupun diperbesar meski menampilkan ratusan hingga ribuan pesawat sekaligus. Di sebelah kiri dan kanan tersedia **Flight Strip dan Filter** untuk mencari pesawat berdasarkan *callsign* atau `ICAO24`, menyaring menurut negara asal dan kondisi terbang, serta mengurutkan daftar pesawat.
>
> Di bilah atas, dashboard dibagi ke dalam lima tab, yaitu **Live** untuk pantauan terkini, serta empat tab analisis: **Arsip posisi**, **Model**, **Arsitektur**, dan **Kualitas** yang juga memperlihatkan jejak *lineage* data. Seluruh data *live* dan *batch* diperbarui otomatis oleh dashboard setiap **15 detik**. Setelah melihat sisi penyajian untuk pengguna, mari kita tutup dengan bagian kelima mengenai **Observability** dan kesiapan operasi sistem.

---

## Slide 13: OBSERVABILITY

**Poin di slide:**
- **3 Aturan Alert:**
  - `BatchJobFailed` (`CRITICAL`): job batch berstatus `FAILED` > `0` dalam `10 menit`, bertahan `1 menit` -> owner `data-engineering`, rerun job dengan `--retry 2` (idempoten).
  - `StreamLagOrFreshnessHigh` (`WARNING`): lag stream `> 120 detik` atau freshness `> 300 detik` selama `2 menit` -> owner `streaming`, cek producer dan grup konsumen, lalu replay dari Bronze.
  - `ServiceResourceUnhealthy` (`CRITICAL`): CPU `> 90%`, memori `> 1.500 MB`, atau API mati selama `3 menit` -> owner `platform`, restart komponen, cek *healthcheck* dan batas *resource*.
- **Metrik & Log:** Prometheus mengumpulkan metrik pipeline & API; Grafana menampilkan dashboard operasi; Alertmanager mengirim notifikasi ke *webhook receiver*. Log terstruktur (`JSON`) dan log audit dicatat terpisah; metrik tersedia di `GET /api/v1/metrics`.
- **Backup & Restore:** Skrip backup menulis *manifest* dan *checksum* untuk `238 file` (menyimpan versi terbaru secara default). Restore sudah diuji `2` kali: *dry-run* dan restore penuh ke folder terpisah lengkap dengan laporan bukti.

**Narasi:**

> Pada bagian terakhir ini, kami memaparkan sisi operasi atau **Observability** agar platform tidak hanya berjalan saat demo, tetapi juga terpantau ketika terjadi gangguan.
>
> Di baris atas terdapat tiga aturan peringatan (*alert*) lengkap dengan penanggung jawab dan langkah penanganannya. Pertama, **BatchJobFailed** berstatus *critical*: menyala apabila ada job batch berstatus gagal dalam 10 menit dan bertahan 1 menit; tim *data-engineering* menanganinya dengan menjalankan ulang job menggunakan `--retry 2` secara idempoten (aman diulang tanpa menggandakan hasil). Kedua, **StreamLagOrFreshnessHigh** berstatus *warning*: menyala jika antrean stream tertinggal lebih dari 120 detik atau kesegaran data melewati 300 detik selama 2 menit; tim *streaming* memeriksa producer dan grup konsumen lalu melakukan *replay* dari arsip Bronze. Ketiga, **ServiceResourceUnhealthy** berstatus *critical*: menyala saat CPU di atas 90%, memori melampaui 1.500 MB, atau API mati selama 3 menit; tim *platform* merestart komponen serta mengecek *healthcheck* dan batas sumber daya.
>
> Di baris bawah kiri, pemantauan **Metrik dan Log** disatukan melalui **Prometheus** yang mengambil metrik dari `GET /api/v1/metrics`, **Grafana** untuk dashboard operasi, serta **Alertmanager** yang mengirim notifikasi ke *webhook receiver*, sementara log terstruktur berbentuk JSON dan log audit dicatat secara terpisah. Di sebelah kanan, prosedur **Backup dan Restore** tidak berhenti di skrip saja, melainkan sudah diuji nyata: proses backup mencatat *manifest* dan *checksum* untuk **238 file**, dan proses *restore* telah diuji dua kali melalui simulasi *dry-run* serta pemulihan penuh ke folder terpisah lengkap dengan laporan buktinya.
>
> Dengan demikian, seluruh ekosistem SkyPulse, mulai dari jalur stream dan batch, lapisan Bronze-Silver-Gold, model Isolation Forest beserta penjelasannya, dashboard Indonesia, hingga observabilitas dan pemulihan data sudah terintegrasi dan siap diaudit. Sekian presentasi dari Kelompok 4, terima kasih atas perhatian Bapak/Ibu dosen dan teman-teman, kami buka sesi tanya jawab.
