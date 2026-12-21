# Narasi dan Audit Presentasi Final SkyPulse (DABD)

Dokumen ini disusun berdasarkan berkas `PresentasiFinal_SkyPulse_DABD.pdf` (**12 slide**, tanggal pada sampul **21 Desember 2026**). Setiap bagian berisi ringkasan isi slide, naskah narasi Bahasa Indonesia yang siap dibacakan (lengkap dengan penjelasan sebab-akibat di balik angka dan istilah teknis), serta temuan audit yang perlu diperhatikan sebelum presentasi.

---

## 1. Ringkasan Temuan Kunci (Audit Deck)

1. **Bagian `05 OPERASI` di agenda belum punya slide.** Slide 3 menjanjikan lima bagian sampai `05 OPERASI (Alert, mutu, roadmap)`, sedangkan slide berhenti di Slide 12 (`DASHBOARD`). Bagian `04 PENYAJIAN` juga hanya membahas dashboard dan belum memberi slide khusus untuk kontrak API.
2. **Nomor langkah ganda di Slide 7.** Pada bagian `JALUR BATCH`, langkah keempat (`LATIH & NILAI MODEL`) dan langkah kelima (`TULIS LAPORAN GOLD`) sama-sama bernomor `04`.
3. **Salah ketik dan tata letak minor.**
   - Slide 4 (`BATASAN`): kurang spasi pada `tindakan.Karena`.
   - Slide 5 (`ARSITEKTUR`): kurang spasi pada `30detik`.
   - Slide 6 (`ARSITEKTUR JALUR STREAM`): judul `ARSITEKTUR` bertumpuk dengan subjudul `JALUR STREAM`.
   - Slide 8 (`LAPISAN DATA`): kotak `PostgreSQL` berada tepat di bawah kolom `BRONZE`, padahal perannya menyimpan metadata pipeline dan tabel serving (bukan data mentah Bronze).
   - Slide 11 (`PENJELASAN KANDIDAT ANOMALI`): spasi sebelum titik dua pada `kandidat :`.
4. **Angka yang perlu dijembatani secara lisan:**
   - **Slide 7 vs Slide 10:** `24.144` transisi dengan `1%` kontaminasi menghasilkan `242` kandidat (pembulatan ke atas), lalu hanya `200` skor tertinggi yang disimpan di laporan.
   - **Slide 11:** Persentase `54%`, `43,5%`, dan `2,5%` berjumlah pas `100%` karena hanya menghitung **pemicu utama teratas** dari `200` kandidat di laporan (bukan total `242` kandidat, dan bukan gabungan tiga alasan).
   - **Slide 12:** Tangkapan layar dashboard memperlihatkan `Diperbarui 3264s lalu` (sekitar 54 menit). Presenter perlu siap menjelaskan bahwa itu kondisi jeda saat tangkapan layar diambil, sementara interval refresh UI adalah `15 detik`.

---

## 2. Narasi Lengkap Tiap Slide (Slide 1 - 12)

### Slide 1: Sampul - SKYPULSE

- **Tujuan slide:** Membuka presentasi, memperkenalkan nama platform, mata kuliah, kelompok, dan tanggal.
- **Elemen kunci:** Judul besar `SKYPULSE`, keterangan `KELOMPOK 4`, `21 DESEMBER 2026`, dan label `DESAIN APLIKASI DAN BIG DATA`.

**Naskah Narasi:**

> Selamat pagi/siang Bapak/Ibu dosen dan rekan-rekan sekalian. Perkenalkan, kami dari Kelompok 4. Pada kesempatan kali ini, kami akan mempresentasikan proyek akhir mata kuliah Desain Aplikasi dan Big Data yang kami beri nama **SkyPulse**. Fokus utama proyek ini adalah membangun platform data penerbangan di wilayah Indonesia dari hulu ke hilir, mulai dari penarikan data pergerakan pesawat secara langsung hingga penyajian hasil analisisnya. Mari kita masuk ke pengenalan tim dan gambaran inti proyek di slide berikutnya.

---

### Slide 2: Identitas Proyek dan Tim - SKYPULSE

- **Tujuan slide:** Menjelaskan ringkasan satu kalimat tentang apa yang dibangun SkyPulse serta memperkenalkan keempat anggota kelompok.
- **Elemen kunci:** Subjudul `PLATFORM DATA PENERBANGAN INDONESIA BERBASIS OPENSKY`; `KEY FACT`; anggota: Stefani Ayudya P (`L0224011`), Trisha Garnis W (`L0224012`), Alvian Damar B H (`L0224014`), Talitha Sukma M (`L0224037`).

**Naskah Narasi:**

> Singkatnya, SkyPulse adalah platform data penerbangan khusus wilayah Indonesia yang mengambil data posisi pesawat dari OpenSky. Inti alurnya kami rangkum di kotak kiri: kami mengubah *state* atau catatan posisi pesawat yang masih mentah menjadi kandidat anomali lintasan yang siap ditinjau pengguna.
>
> Untuk mewujudkannya, kami menggabungkan empat komponen utama: jalur *stream* untuk memantau kondisi terkini, arsip data berlapis agar riwayat bisa diaudit dan diolah ulang, pemrosesan *batch* terjadwal untuk melatih model, dan dashboard interaktif untuk menyajikannya.
>
> Proyek ini dikerjakan oleh Kelompok 4 yang beranggotakan Stefani Ayudya, Trisha Garnis, Alvian Damar, dan Talitha Sukma. Selanjutnya, mari kita lihat peta bahasan presentasi hari ini.

---

### Slide 3: Agenda - YANG AKAN DIBAHAS

- **Tujuan slide:** Memberi gambaran alur pemaparan dari konteks sampai penyajian.
- **Elemen kunci:** `01 KONTEKS` (Masalah, tujuan, batasan), `02 ARSITEKTUR` (Stream, batch, layer data), `03 MODEL` (Fitur, model, hasil), `04 PENYAJIAN` (API, dashboard), `05 OPERASI` (Alert, mutu, roadmap).

**Naskah Narasi:**

> Pembahasan kami hari ini terbagi menjadi lima bagian utama. Pertama, **Konteks**, yang merangkum masalah di lapangan, tujuan sistem, serta batasan proyek agar lingkupnya jelas. Kedua, **Arsitektur**, yang menguraikan cara kerja jalur *stream*, jalur *batch*, dan pembagian lapisan data. Ketiga, **Model**, meliputi pemilihan enam fitur lintasan, cara kerja Isolation Forest, serta bagaimana sistem menjelaskan kandidat anomali. Keempat, **Penyajian**, yaitu bagaimana data dilayani lewat API dan ditampilkan pada dashboard. Terakhir, kami juga menyinggung aspek **Operasi** terkait pemantauan kualitas data dan rencana pengembangan ke depan. Kita mulai dari bagian pertama, yaitu Konteks.

*(Catatan presenter: Karena slide fisik berhenti di `DASHBOARD` dan belum memuat slide khusus `05 OPERASI`, sampaikan poin operasi/mutu secara singkat di akhir Slide 12 atau siapkan catatan tambahan saat tanya jawab.)*

---

### Slide 4: Konteks - MASALAH, TUJUAN, DAN BATASAN

- **Tujuan slide:** Menjelaskan alasan arsitektur dua jalur (stream + batch) dibutuhkan, target yang dicapai sistem, serta batasan klaim hasil model.
- **Elemen kunci:** 3 masalah (`Real-time`, `Stream saja tidak cukup`, `Anomali butuh penjelasan`); 4 tujuan; batasan geofence Indonesia, kandidat statistik tanpa label tervalidasi (`precision`, `recall`, `F1-score` belum dapat dihitung).

**Naskah Narasi:**

> Ada tiga masalah utama yang melatarbelakangi perancangan SkyPulse. Pertama, kebutuhan **real-time**: posisi, kecepatan, dan arah pesawat berubah setiap detik, sehingga pengguna membutuhkan tampilan keadaan udara yang terus segar. Kedua, **stream saja tidak cukup**: jika data hanya lewat di aliran langsung tanpa disimpan, kita tidak bisa menghitung ulang pola pergerakan atau mengaudit kejadian yang sudah berlalu. Ketiga, **anomali butuh penjelasan**: menandai satu pergerakan sebagai "aneh" saja tidak membantu peninjau; sistem harus menunjukkan fitur mana yang menyimpang dan seberapa jauh penyimpangannya.
>
> Untuk menjawab tiga masalah itu, kami menetapkan empat tujuan: membangun pipeline OpenSky dua jalur (*stream* dan *batch*) dari satu sumber arsip yang sama, menyusun lapisan data Bronze, Silver, dan Gold beserta API *read-only* (hanya baca), menerapkan model tanpa label untuk menandai transisi lintasan yang jarang beserta alasannya, serta menyajikan dashboard khusus Indonesia untuk memantau armada aktif, hasil *batch*, dan kualitas data.
>
> Kami juga menegaskan batasan proyek sejak awal. Cakupan analisis dibatasi pada pesawat di dalam *geofence* (batas wilayah geografis) Indonesia, dan hanya pada pasangan posisi berurutan yang atribut gerak serta lokasinya lengkap. Selain itu, model Isolation Forest di sini menghasilkan **kandidat anomali statistik**, bukan penentu penyebab kejadian, bukan penilai tingkat bahaya, dan bukan rekomendasi tindakan operasional. Karena belum tersedia dataset insiden berlabel yang tervalidasi, metrik klasik seperti *precision*, *recall*, dan *F1-score* belum dapat dihitung. Dengan konteks tersebut, mari kita masuk ke arsitektur sistemnya.

---

### Slide 5: Gambaran Umum - ARSITEKTUR

- **Tujuan slide:** Memperlihatkan hubungan antara jalur *stream* dan jalur *batch* yang bertumpu pada arsip Bronze yang sama.
- **Elemen kunci:** Jalur Stream (poll `30 detik`, OpenSky `/states/all` -> Producer -> Bronze JSONL append-only -> Redpanda -> Consumer validasi/dedup/DLQ -> Serving FastAPI + Dashboard); Jalur Batch (saat start + tiap `24 jam`, bercabang dari Bronze -> Scheduler -> Fitur Transisi `6` fitur -> Isolation Forest tanpa label `1%` -> Gold Report JSON + `model.pkl`).

**Naskah Narasi:**

> Slide ini menunjukkan arsitektur SkyPulse secara utuh dalam satu pandangan. Prinsip utamanya adalah **satu sumber arsip melayani dua jalur pemrosesan**.
>
> Pada **jalur stream** di baris atas, Producer menarik data *states/all* dari OpenSky setiap 30 detik. Sebelum dikirim ke jalur antrean, data mentah langsung dicatat ke lapisan **Bronze** dalam format JSONL secara *append-only* (hanya menambah baris baru tanpa menimpa data lama). Setelah itu, event dikirim ke broker pesan **Redpanda**, lalu diproses oleh **Consumer** untuk validasi, *deduplikasi* (penyaringan data ganda), dan pemisahan data rusak ke DLQ (*Dead Letter Queue* atau antrean karantina). Data bersihnya langsung diteruskan ke lapisan **Serving**, yaitu FastAPI dan Dashboard.
>
> Sementara itu, pada **jalur batch** di baris bawah, proses tidak meminta ulang data ke OpenSky, melainkan membaca langsung arsip Bronze yang sudah terkumpul. Scheduler berjalan saat sistem mulai dan berulang setiap 24 jam untuk membentuk 6 fitur transisi, melatih model Isolation Forest tanpa label dengan ambang kontaminasi 1%, lalu menghasilkan laporan Gold beserta berkas model `.pkl`. Mari kita bedah masing-masing jalur lebih dekat, dimulai dari jalur *stream*.

---

### Slide 6: ARSITEKTUR JALUR STREAM

- **Tujuan slide:** Menjelaskan enam tahapan di jalur *stream* dari penarikan OpenSky sampai animasi pesawat di dashboard, termasuk mekanisme menjaga kualitas data di Consumer.
- **Elemen kunci:** `01 Poll OpenSky`, `02 Simpan ke Bronze`, `03 Publish`, `04 Consumer` (disorot kuning), `05 Serving`, `06 Dashboard` (`15 detik`).

**Naskah Narasi:**

> Jalur *stream* bekerja melalui enam langkah berurutan untuk memastikan data tetap segar sekaligus aman dari data rusak.
>
> Langkah pertama, **Poll OpenSky**: sistem mengambil titik posisi terkini dari `/states/all` dalam kotak koordinat Indonesia, lalu menyaringnya agar hanya pesawat di dalam *geofence* yang masuk. Langkah kedua, **Simpan ke Bronze**: setiap event mentah ditambah metadata langsung ditulis ke berkas JSONL sebelum dipublikasikan. Mengapa disimpan dulu sebelum dipublikasikan? Agar jika jalur *stream* di hilir bermasalah, rekaman mentahnya tidak hilang dan tetap bisa diputar ulang.
>
> Langkah ketiga, **Publish**: event dikirim ke topik Redpanda. Langkah keempat yang kami soroti adalah **Consumer**, karena di sinilah gerbang mutu data berada. Consumer memvalidasi kelengkapan isi data, melakukan deduplikasi berdasarkan ID event agar catatan yang sama tidak dihitung dua kali, menangani data yang datang terlambat, dan mengirim event yang gagal validasi ke DLQ agar tidak mencemari data utama.
>
> Langkah kelima, **Serving**: keadaan terbaru tiap pesawat disediakan melalui API *read-only*. Terakhir, pada langkah keenam, **Dashboard** melakukan *polling* API setiap 15 detik, dan di antara jeda pembaruan tersebut ikon pesawat tetap bergerak secara halus berdasarkan arah dan kecepatannya. Berikutnya, kita lihat bagaimana jalur *batch* mengolah arsip Bronze yang sama.

---

### Slide 7: JALUR BATCH & Jadwal Eksekusi

- **Tujuan slide:** Menunjukkan alur pemrosesan arsip historis menjadi kandidat anomali dan membuktikan angka eksekusi batch aktual.
- **Elemen kunci:** `1.877.967` state di `flight_events_raw.jsonl`; `24.144` transisi valid (`airborne`, `5–600 detik`); `242` kandidat dari Isolation Forest dan `200` skor tertinggi disimpan; batch terakhir `20 Des 2026`, `22.33.29` - `22.34.38 WIB` (`± 69 detik`), interval `86.400 dtk (24 jam)`, status `READY`.

**Naskah Narasi:**

> Berbeda dengan jalur *stream* yang fokus pada posisi terkini, jalur *batch* melihat riwayat pergerakan dari waktu ke waktu melalui lima tahap.
>
> Pertama, scheduler membaca arsip Bronze dari berkas `flight_events_raw.jsonl` yang sudah berisi **1.877.967 catatan posisi** (*state*), tanpa perlu meminta ulang histori ke server OpenSky. Kedua, semua catatan tersebut dikelompokkan dan diurutkan per pesawat berdasarkan kode unik **ICAO24**, lalu dua catatan yang berurutan dipasangkan sebagai kandidat transisi.
>
> Ketiga, pasangan itu disaring: kedua titik harus dalam kondisi mengudara (*airborne*) dan selang waktunya berada di rentang **5 hingga 600 detik**. Mengapa dibatasi 5 sampai 600 detik? Jika terlalu rapat di bawah 5 detik, selisih pembulatan koordinat bisa memicu lonjakan kecepatan semu; sedangkan jika lewat dari 10 menit, kita kehilangan konteks pergerakan yang berkesinambungan. Dari hampir 1,88 juta catatan mentah tadi, penyaringan ini menghasilkan **24.144 transisi valid** yang siap dianalisis.
>
> Keempat, enam fitur dihitung untuk tiap transisi dan dimasukkan ke model Isolation Forest. Dengan target kontaminasi 1%, model menandai **242 kandidat anomali**, lalu **200 kandidat dengan skor tertinggi** disimpan ke laporan agar fokus peninjauan tetap terarah. Kelima, seluruh hasil ditulis ke laporan Gold (`opensky_anomaly_report.json`), artefak model `.pkl`, catatan *lineage* (jejak asal-usul data), metrik, dan *snapshot*.
>
> Di panel kanan terlihat catatan eksekusi batch terakhir pada **20 Desember 2026** pukul **22.33.29 WIB** hingga **22.34.38 WIB**, dengan durasi sekitar **69 detik**, status **READY**, serta jadwal rutin tiap **24 jam** yang juga bisa dipicu manual lewat perintah scheduler. Sekarang mari kita lihat bagaimana seluruh berkas hasil *stream* dan *batch* tersebut ditata dalam lapisan data.

*(Catatan presenter: Langkah terakhir tertulis nomor `04` lagi di slide, tapi tetap bacakan sebagai langkah "kelima" agar alur lisan tetap benar.)*

---

### Slide 8: LAPISAN DATA (Bronze, Silver, Gold)

- **Tujuan slide:** Membedakan peran penyimpanan mentah, data tervalidasi, dan produk analitik siap konsumsi beserta tata kelolanya.
- **Elemen kunci:**
  - `BRONZE`: `flight_events_raw.jsonl`, `opensky_states_hourly.jsonl`, `opensky_flights_indonesia.jsonl`.
  - `SILVER`: `flight_states_clean` (Parquet berversi), `dlq_events.parquet`, `dedup.sqlite3`.
  - `GOLD`: `opensky_anomaly_report.json`, `opensky_isolation_forest.pkl`, `gold marts (.parquet)`.
  - Tata kelola bawah: `PostgreSQL` (metadata pipeline & tabel serving), `Lineage` (input -> output tiap run), `Retensi` (maks. `5` versi snapshot per dataset).

**Naskah Narasi:**

> Untuk menjaga agar data mentah tidak tercampur dengan hasil olahan, SkyPulse menerapkan arsitektur tiga lapis: Bronze, Silver, dan Gold.
>
> Lapisan **Bronze** adalah arsip mentah tempat semua data masuk dicatat apa adanya. Di sini ada arsip stream `flight_events_raw.jsonl`, cuplikan posisi per jam, serta riwayat kedatangan dan keberangkatan. Fungsinya sebagai sumber *replay* (pemutaran ulang), audit, dan bahan baku jalur *batch*.
>
> Lapisan **Silver** berisi data yang sudah lolos validasi dan pembersihan. Data bersih disimpan dalam format Parquet per pesawat di `flight_states_clean` agar pembacaan analitik jauh lebih cepat dibanding JSON mentah. Sementara itu, catatan yang gagal validasi dikarantina di `dlq_events.parquet`, dan daftar ID event yang sudah pernah diproses dicatat di `dedup.sqlite3` untuk mencegah duplikasi.
>
> Lapisan **Gold** adalah hasil matang yang langsung dikonsumsi oleh API dan dashboard, yaitu laporan anomali `opensky_anomaly_report.json`, model terlatih `opensky_isolation_forest.pkl`, serta *gold marts* berisi ringkasan kepadatan udara, bandara, dan penerbangan aktif.
>
> Di bagian bawah, sistem ini ditopang oleh **PostgreSQL** untuk menyimpan metadata pipeline dan tabel *serving*, pencatatan **Lineage** agar setiap run bisa ditelusuri dari input hingga outputnya, serta kebijakan **Retensi** yang menjaga maksimal 5 versi *snapshot* per dataset supaya penyimpanan tetap terkendali. Setelah melihat wadah datanya, mari kita masuk ke bagian ketiga: bagaimana fitur dan model bekerja.

---

### Slide 9: 6 FITUR

- **Tujuan slide:** Menjelaskan syarat pemilihan data latih dan arti enam fitur numerik yang menjadi masukan model.
- **Elemen kunci:** Syarat state: ICAO24 sama, `on_ground = false`, selang `5–600 detik`, dalam geofence Indonesia, minimal `100` dan maksimal `100.000` transisi. Enam fitur: `derived_speed_kmh`, `reported_speed_kmh`, `speed_gap_kmh` (`km/jam`), `altitude_rate_mps`, `reported_vertical_rate_mps` (`m/s`), dan `turn_rate_deg_s` (`°/detik`).

**Naskah Narasi:**

> Model tidak membaca koordinat mentah secara langsung, melainkan membaca perubahan gerak antar dua titik berurutan. Di kotak kiri tercantum lima syarat ketat sebelum sepasang *state* dijadikan satu baris data latih: berasal dari pesawat yang sama, keduanya sedang mengudara (*on_ground = false*), berjarak 5 sampai 600 detik, berada di dalam *geofence* Indonesia, dan jumlah datanya minimal 100 hingga maksimal 100.000 transisi agar pelatihan tetap stabil dan ringan.
>
> Dari setiap transisi valid, kami mengekstrak **enam fitur** yang tertera di tabel kanan. Tiga fitur pertama mengukur kecepatan dalam satuan km/jam: `derived_speed_kmh` adalah kecepatan yang dihitung dari jarak perpindahan posisi dibagi waktu; `reported_speed_kmh` adalah kecepatan yang dilaporkan oleh sinyal OpenSky; dan `speed_gap_kmh` adalah selisih mutlak keduanya. Fitur selisih kecepatan ini sangat penting karena langsung mendeteksi jika lompatan posisi di peta tidak masuk akal dibanding kecepatan yang dilaporkan pesawat.
>
> Dua fitur berikutnya mengukur perubahan vertikal dalam meter per detik, yaitu laju perubahan ketinggian dari posisi dan laju vertikal laporan OpenSky. Fitur keenam adalah `turn_rate_deg_s` atau laju belok dalam derajat per detik untuk menangkap perubahan arah yang mendadak. Keenam angka inilah yang menjadi input utama model Isolation Forest di slide berikutnya.

---

### Slide 10: ISOLATION FOREST

- **Tujuan slide:** Menjelaskan logika kerja Isolation Forest, konfigurasi parameter, dan alasan hasil model disimpan sebagai artefak berversi tanpa label.
- **Elemen kunci:** 3 langkah (`Pisahkan secara acak`, `Hitung panjang jalur`, `Terapkan ambang 1%`); parameter: `100` pohon (`n_estimators`), `1%` (`contamination = 0,01`), `256` sampel per pohon (`max_samples`), `42` (`random_state`); artefak `opensky-isolation-forest-v1`, sidik dataset `a1212e45c2bede72`; mode `tanpa label`.

**Naskah Narasi:**

> Mengapa kami memilih **Isolation Forest**? Karena data penerbangan OpenSky tidak memiliki label "normal" atau "anomali", sehingga pendekatan *unsupervised* (tanpa label) berbasis kepadatan pola adalah pilihan yang paling tepat dan cepat untuk data tabular.
>
> Cara kerjanya terdiri atas tiga langkah sederhana. Pertama, algoritma memotong data secara acak berdasarkan salah satu dari enam fitur tadi berulang kali membentuk pohon keputusan. Kedua, algoritma menghitung berapa kali potongan dibutuhkan untuk mengisolasi satu titik transisi. Logikanya: titik yang sifatnya wajar dan bergerombol membutuhkan banyak potongan untuk dipisahkan, sedangkan titik yang menyimpang jauh dari kerumunan akan langsung terisolasi dalam sedikit langkah. Ketiga, kami menerapkan ambang kontaminasi **1%**, yang berarti sekitar 1% transisi dengan jalur isolasi terpendek ditandai sebagai kandidat anomali. Pada batch terbaru dengan 24.144 transisi, angka 1% tersebut menghasilkan 242 kandidat.
>
> Untuk menjaga konsistensi, model dilatih dengan konfigurasi baku: **100** pohon keputusan, kontaminasi **0,01**, maksimal **256** sampel per pohon agar komputasi tetap ringan, dan *random state* **42** supaya hasilnya dapat diulang secara persis. Hasil pelatihan disimpan sebagai artefak `opensky-isolation-forest-v1` lengkap dengan sidik dataset `a1212e45c2bede72`, waktu latih, dan daftar fiturnya. Sekali lagi, keluaran model ini adalah **kandidat untuk ditinjau manusia**, bukan vonis pelanggaran penerbangan. Lalu, bagaimana sistem menjelaskan alasan di balik kandidat tersebut? Mari kita lihat di Slide 11.

---

### Slide 11: PENJELASAN KANDIDAT ANOMALI

- **Tujuan slide:** Menerangkan metode statistik di balik alasan tiap kandidat serta temuan distribusi fitur pemicunya.
- **Elemen kunci:** 3 langkah pasca-model (`1. Ukur simpangan tiap fitur` dari median batch dibagi IQR atau simpangan baku jika IQR nol; `2. Ambil tiga yang terjauh`; `3. Simpan angkanya` ke laporan); fitur pemicu utama: `Selisih kecepatan (54%)`, `Laju perubahan arah (43,5%)`, `Laju perubahan ketinggian (2,5%)`.

**Naskah Narasi:**

> Isolation Forest hanya menghasilkan skor anomali, bukan penjelasan mengapa sebuah transisi dipilih. Oleh karena itu, setelah model memilih kandidat, SkyPulse menjalankan tiga langkah perhitungan statistik untuk menghasilkan alasan yang bisa dibaca manusia.
>
> Pertama, **ukur simpangan tiap fitur**: sistem menghitung jarak nilai suatu fitur dari **median batch** (nilai tengah data di batch tersebut), lalu membaginya dengan **IQR** atau rentang wajar antarkuartil. Kami memakai median dan IQR agar patokan "wajar" tidak mudah rusak oleh angka ekstrem; jika IQR kebetulan bernilai nol, sistem beralih menggunakan simpangan baku. Kedua, dari enam fitur yang ada, sistem mengambil **tiga fitur dengan simpangan terbesar** sebagai alasan kandidat. Ketiga, label fitur, nilai aktual, median batch, dan jarak penyimpangannya ikut dicatat ke dalam laporan Gold.
>
> Penting kami tegaskan di sini bahwa alasan tersebut adalah **petunjuk statistik berbasis sebaran batch**, bukan kontribusi bobot resmi di dalam pohon Isolation Forest.
>
> Di sebelah kanan terlihat pola pemicu utama teratas dari **200 kandidat** yang tersimpan di laporan: **selisih kecepatan** mendominasi sebesar **54%**, diikuti **laju perubahan arah** sebesar **43,5%**, dan **laju perubahan ketinggian** hanya **2,5%**. Artinya, **97,5%** kandidat muncul karena ketidakkonsistenan antara perpindahan posisi dan kecepatan atau perubahan arah yang jauh lebih tajam dari kebiasaan armada, bukan karena pergerakan naik-turun pesawat. Setelah memahami hasil modelnya, mari kita lihat bagaimana seluruh data ini disajikan ke pengguna di dashboard.

---

### Slide 12: DASHBOARD

- **Tujuan slide:** Memperlihatkan antarmuka web SkyPulse yang menyatukan pantauan armada *live* dan hasil analisis *batch* Indonesia.
- **Elemen kunci:** Tangkapan layar `20 Desember 2026` dengan `745` pesawat di cakupan Indonesia (`551 km/j` rata-rata kecepatan, `4.650 m` rata-rata ketinggian, umur data `3264s`); Peta Leaflet (canvas rendering); Flight Strip (`40 baris teratas`) & Filter (`callsign/ICAO24`, negara, kondisi, urutkan); 5 tab (`Live`, `Arsip posisi`, `Model`, `Arsitektur`, `Kualitas`); refresh otomatis `15 detik`.

**Naskah Narasi:**

> Slide terakhir ini menampilkan wujud penyajian utama SkyPulse, yaitu dashboard web yang memantau ruang udara Indonesia. Pada tangkapan layar bertanggal **20 Desember 2026**, terlihat sebanyak **745 pesawat** terdeteksi dalam cakupan Indonesia.
>
> Di bagian utama terdapat **Peta Leaflet** yang merender ikon setiap pesawat secara langsung di atas *canvas* dan memutar arahnya sesuai *heading*, sehingga ratusan hingga ribuan marker tetap ringan digeser maupun diperbesar. Di sisi kiri dan kanan tersedia **Flight Strip dan Filter** untuk mencari kode *callsign* atau *ICAO24*, menyaring negara asal dan kondisi terbang, serta mengurutkan pesawat berdasarkan ketinggian atau parameter lain.
>
> Di bagian atas, dashboard dibagi menjadi lima tab: tab **Live** yang sedang tampil, lalu tab analisis **Arsip posisi**, **Model**, **Arsitektur**, dan **Kualitas** yang juga memuat jejak *lineage* data. Seluruh data *live* dan *batch* di antarmuka ini diperbarui secara otomatis setiap **15 detik** lewat API *read-only*.
>
> Sebagai catatan pada tangkapan layar ini, terlihat indikator umur data `3264s` atau sekitar 54 menit karena tangkapan layar diambil saat proses *polling* lokal sedang jeda, bukan saat *stream* berjalan terus-menerus.
>
> Dengan demikian, seluruh alur SkyPulse dari penarikan data OpenSky, pengarsipan Bronze-Silver-Gold, deteksi dan penjelasan anomali Isolation Forest, hingga penyajian di dashboard telah terhubung dalam satu platform yang dapat diaudit. Sekian presentasi dari Kelompok 4, terima kasih atas perhatian Bapak/Ibu dan teman-teman, kami persilakan jika ada pertanyaan.

---

## 3. Tabel Audit Lengkap & Perbaikan Konkret

| Slide | Jenis Temuan | Masalah | Perbaikan Konkret |
|---|---|---|---|
| **Slide 3** | Konten / Struktur Hilang | Agenda menjanjikan `05 OPERASI (Alert, mutu, roadmap)` dan `04 PENYAJIAN (API, dashboard)`, tetapi slide fisik berhenti di Slide 12 (`DASHBOARD`). Tidak ada slide untuk bagian `05 OPERASI` maupun penjelasan terperinci API. | Tambahkan 1 slide untuk **Kontrak API & Serving** (setelah atau sebelum Slide 12) dan 1 slide untuk **05 Operasi: Kualitas, Alerting, & Roadmap**, plus 1 slide penutup; atau hapus `05 OPERASI` dari agenda Slide 3 jika memang tidak akan dipaparkan. |
| **Slide 3** | Tata Letak / Alur Baca | Alur garis dari `01 -> 02 -> 03` berbelok turun ke kanan ke `04`, lalu ke kiri ke `05`. Urutan kanan-ke-kiri di baris bawah bisa membingungkan mata pembaca. | Susun baris bawah agar tetap mengalir atau beri nomor urut dan tanda panah antar titik yang lebih jelas. |
| **Slide 4** | Typo / Spasi | Pada kotak `BATASAN`, kalimat terakhir tertulis `tindakan.Karena belum ada` (kurang spasi setelah titik). | Ubah menjadi `tindakan. Karena belum ada`. |
| **Slide 5** | Typo / Spasi | Label garis atas tertulis `Polling tiap 30detik` (kurang spasi), tidak konsisten dengan `30 detik` di kotak `PRODUCER`. | Ubah menjadi `Polling tiap 30 detik`. |
| **Slide 6** | Tata Letak / Visual | Judul besar `ARSITEKTUR` bertumpuk dengan subjudul `JALUR STREAM`. | Turunkan posisi `JALUR STREAM` atau kecilkan ukuran `ARSITEKTUR` agar tidak saling menimpa. |
| **Slide 7** | Penomoran Ganda | Di daftar `JALUR BATCH`, langkah keempat (`LATIH & NILAI MODEL`) dan kelima (`TULIS LAPORAN GOLD`) sama-sama bernomor `04`. | Ubah nomor langkah `TULIS LAPORAN GOLD` dari `04` menjadi `05`. |
| **Slide 7 & 10** | Kejelasan Angka | Di Slide 7 muncul `24.144` transisi, `242` kandidat, dan `200` skor tertinggi; hubungan `1%` kontaminasi di Slide 10 (`1% × 24.144 ≈ 242`) tidak ditulis eksplisit sehingga audiens bisa bingung asal angka `242` dan `200`. | Tambahkan catatan singkat di Slide 7 atau Slide 10: `1% dari 24.144 = 242 kandidat; 200 skor tertinggi disimpan ke laporan`. |
| **Slide 8** | Tata Letak / Makna | Kotak `PostgreSQL (metadata pipeline & tabel serving)` sejajar persis di bawah kolom `BRONZE`, sehingga terkesan bagian dari Bronze. | Letakkan `PostgreSQL` membentang di bawah Silver-Gold atau beri label/garis penghubung lintas lapisan agar perannya tidak keliru dibaca. |
| **Slide 11** | Typo / Spasi | Kalimat pengantar tertulis `Tiga langkah setelah model memilih kandidat :` (ada spasi sebelum titik dua). | Hapus spasi sebelum titik dua menjadi `kandidat:`. |
| **Slide 11** | Kejelasan Metodologi & Angka | 1) Tidak disebut bahwa persentase `54%`, `43,5%`, `2,5%` dihitung dari pemicu teratas pada `200` kandidat laporan (bukan `242`).<br>2) `Laju perubahan ketinggian (2,5%)` tidak merinci apakah itu `altitude_rate_mps`, `reported_vertical_rate_mps`, atau gabungan.<br>3) Tidak ada catatan penegas bahwa simpangan median/IQR adalah petunjuk statistik pasca-model, bukan bobot kontribusi fitur milik Isolation Forest. | Tambahkan sub-catatan singkat di bawah kotak kanan: `Dihitung dari pemicu teratas pada 200 kandidat laporan; merupakan petunjuk statistik pasca-model (bukan bobot skor Isolation Forest)` serta perjelas label fitur ketinggian yang dimaksud. |
| **Slide 12** | Konsistensi Tangkapan Layar | Di kanan tertulis pembaruan tiap `15 detik`, namun di tangkapan layar terlihat `Diperbarui 3264s lalu` (±54 menit). | Ambil ulang tangkapan layar saat pipeline *stream* aktif agar umur data di bawah 30 detik, atau tambahkan keterangan kecil bahwa tangkapan layar diambil saat jeda pengumpulan lokal. |

---

## 4. Saran Pembagian Presenter (4 Orang, @ 3 Slide)

Jika ingin dibagi rata kepada 4 anggota Kelompok 4 (masing-masing memegang 3 slide yang berurutan topiknya):

| Presenter | Bagian & Slide | Kalimat Serah Terima ke Presenter Berikutnya |
|---|---|---|
| **1. Stefani Ayudya P** | **Slide 1 - 3** (Sampul, Identitas Tim, Agenda) | *"Untuk masuk ke latar belakang masalah, tujuan, serta gambaran arsitektur sistemnya, akan dilanjutkan oleh Trisha."* |
| **2. Trisha Garnis W** | **Slide 4 - 6** (Konteks, Arsitektur Umum, Jalur Stream) | *"Setelah memahami jalur stream, bagaimana data arsip diolah lewat jalur batch dan ditata dalam tiga lapisan akan dijelaskan oleh Alvian."* |
| **3. Alvian Damar B H** | **Slide 7 - 9** (Jalur Batch, Lapisan Data, 6 Fitur) | *"Keenam fitur tadi selanjutnya diproses oleh model Isolation Forest dan hasilnya disajikan di dashboard, yang akan dijelaskan oleh Talitha."* |
| **4. Talitha Sukma M** | **Slide 10 - 12** (Isolation Forest, Penjelasan Kandidat, Dashboard & Penutup) | *(Menutup presentasi dan membuka sesi tanya jawab.)* |
