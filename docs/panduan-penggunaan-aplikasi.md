# Panduan Penggunaan Aplikasi Lala Dentist

Panduan ini menjelaskan pekerjaan setiap pengguna, dari pasien membuat janji sampai klinik menyelesaikan perawatan dan pembayaran. Gunakan hanya akun milik sendiri. Menu yang terlihat dapat berbeda sesuai pekerjaan dan cabang Anda.

## Kenali peran dan tanggung jawab

| Pengguna | Tugas utama | Batas tanggung jawab |
|---|---|---|
| **Pasien** | Membuat janji, melihat antrean dan riwayat perawatan, serta memeriksa tagihan dan bukti pembayaran miliknya. | Tidak mengubah data klinik, rekam medis, antrean, tindakan, atau pembayaran. |
| **Admin Cabang** | Mengelola pendaftaran dan jadwal, menghubungi pasien, melakukan check-in, membantu antrean, membuat tagihan, menerima pembayaran, mencetak kwitansi, mengelola stok dan pengeluaran cabang. | Hanya bekerja untuk cabang yang menjadi tanggung jawabnya. Keputusan dan penyelesaian klinis dilakukan Dokter. |
| **Dokter** | Memeriksa pasien, mengisi rekam medis, mengatur dan menyelesaikan tindakan, serta mengawasi penggunaan bahan tindakan. | Menangani keputusan klinis. Tidak melakukan check-in atau menerima pembayaran pasien. |
| **Asisten Dokter** | Membantu persiapan pasien dan pelaksanaan tindakan, melihat antrean serta stok, dan mengusulkan perubahan resep bahan. | Tidak menggantikan Dokter untuk keputusan klinis atau penyelesaian tindakan biasa. Tidak menangani pembayaran pasien. |
| **Super Admin** | Mengawasi dan mengelola seluruh cabang, membantu operasional, mengatur data utama, jadwal, pegawai, penggajian, dan laporan. | Periksa pilihan cabang sebelum menyimpan data atau melakukan transaksi. Tetap serahkan keputusan klinis kepada Dokter. |
| **Owner** | Melihat ringkasan operasional seluruh cabang melalui dashboard Owner yang dapat dipasang sebagai PWA. | Hanya melihat ringkasan; tidak dapat mengelola data, melihat identitas pasien, atau membuka detail transaksi. |
| **OB** | Menggunakan Portal Pegawai untuk absensi, melihat jadwal, mengajukan cuti/izin, serta memeriksa informasi pribadi yang tersedia. | Tidak menangani data pasien, antrean, tindakan, tagihan, atau pembayaran. |

**Tidak ada pengguna khusus bernama Kasir.** Penerimaan pembayaran dilakukan Admin Cabang atau Super Admin yang sedang menjalankan tugas kasir. Dokter, Asisten Dokter, dan OB tidak menerima pembayaran pasien.

### Demo seluruh alur aplikasi

Pada halaman login, pilih **Coba Demo Semua Alur Aplikasi**. Demo memakai akun contoh untuk Admin Cabang, Dokter, dan Asisten Dokter beserta data mock aplikasi, sehingga menu dan alur tiap peran dapat dicoba tanpa akun operasional. Semua perubahan tersimpan di browser ini pada penyimpanan demo yang terpisah; demo tidak memakai database Supabase. URL akan diawali `/demo/` agar mode tetap aktif ketika berpindah menu atau memuat ulang halaman. Gunakan **Keluar Demo** untuk kembali ke login resmi. Menghapus data situs pada browser akan menghapus progres demo.

## Fungsi setiap menu berdasarkan pengguna

Menu di bawah adalah panduan untuk mengenali kegunaannya. Tidak semua menu tampil pada setiap akun. Jika nama menu tidak terlihat, lanjutkan pekerjaan hanya melalui menu yang tersedia untuk akun Anda.

### Pasien — Portal Pasien

| Menu | Fungsinya |
|---|---|
| **Beranda** | Melihat ringkasan janji, antrean, dan informasi penting akun pasien. |
| **Buat Janji** | Memilih cabang, Dokter, tanggal, dan jam untuk mengajukan kunjungan. |
| **Antrean** / **Antrean Saya** | Memeriksa status janji atau antrean milik sendiri. Ini bukan tombol untuk check-in di klinik. |
| **Riwayat** | Melihat kunjungan dan informasi perawatan atau pembayaran yang tersedia. |
| **Profil** | Melihat informasi profil pasien yang terhubung ke akun. Hubungi klinik jika data tidak cocok. |

### Admin Cabang — Web Admin

Semua data dan transaksi Admin Cabang terbatas pada cabang yang menjadi tanggung jawabnya. Laporan Keuangan dan Riwayat Keuangan hanya tersedia untuk Super Admin; gunakan **Ajukan Cek Selisih** bila transaksi perlu diperiksa.

| Kelompok/menu | Fungsinya |
|---|---|
| **Dashboard** | Ringkasan aktivitas cabang dan pintasan pekerjaan. |
| **Jadwal Pasien** | Mencari atau menambahkan pasien ke jadwal, membuat booking, mengubah jadwal, dan mencatat pasien Walk-In. |
| **Check-In Pasien** | Mencatat kedatangan pasien yang sudah hadir dan siap dilayani. Check-in menyiapkan kunjungan serta antrean; jangan digunakan dua kali untuk pasien yang sama. |
| **Antrean Klinik** | Memantau pasien yang menunggu, dipanggil, sedang dilayani, atau telah selesai. Admin membantu kelancaran operasional; keputusan klinis tetap milik Dokter. |
| **Daftar Treatment** | Melihat rencana tindakan, status pelaksanaan, dan tindakan yang siap ditagihkan. Rencana yang dibatalkan tidak masuk tagihan. |
| **Invoice & Tagihan** | Memeriksa tindakan yang selesai, mengembalikan catatan yang salah kepada Dokter, membuat satu invoice per kunjungan, dan menerima pembayaran. |
| **Riwayat Pembayaran & Kwitansi** | Mencari transaksi yang sudah diterima dan membuka, mencetak, mengunduh, atau mengirim kwitansinya. |
| **Pengeluaran** | Mencatat pengeluaran cabang berdasarkan bukti pembayaran, kategori, tanggal, dan akun kas/bank yang benar. |
| **Inventori Stok → Daftar Stok** | Melihat barang, jumlah tersedia, batas minimum, lokasi, dan status stok cabang. |
| **Inventori Stok → Tambah Barang** | Mendaftarkan barang baru atau mencatat stok masuk untuk barang yang sudah ada. Catatan ini untuk jumlah barang; biaya pembeliannya dicatat terpisah di **Pengeluaran**. |
| **Inventori Stok → Resep Bahan Tindakan** | Melihat resep bahan cabang dan mengajukan koreksi sesuai proses persetujuan yang tersedia. |
| **Inventori Stok → Riwayat Perubahan** | Memeriksa kapan stok bertambah atau terpakai, jumlahnya, dan tindakan terkait. |
| **Inventori Stok → Stok Menipis** | Menemukan barang yang jumlahnya sudah mencapai atau berada di bawah batas minimum. |
| **Konfirmasi Booking H-1** | Mencatat hasil menghubungi pasien sebelum jadwal, misalnya dikonfirmasi, perlu jadwal ulang, atau tidak merespons. |
| **Kontrol & Perawatan Lanjutan** | Menindaklanjuti pasien yang perlu diingatkan untuk kontrol atau perawatan berikutnya. |
| **Ajukan Cek Selisih** | Mengirim jenis transaksi, tanggal atau nomor referensi, nominal perkiraan selisih, dan keterangan ke inbox Super Admin. Admin cabang dapat melihat status dan tanggapan atas permintaan cabangnya. |
| **Profil Cabang** | Melihat atau mengubah informasi cabang sesuai hak yang diberikan. Periksa kembali sebelum menyimpan perubahan. |
| **Data Pasien** | Mencari, mendaftarkan, dan memeriksa data pasien cabang. Pastikan pasien belum terdaftar sebelum membuat data baru. |

### Dokter — Web Admin

| Menu | Fungsinya |
|---|---|
| **Antrean Dokter** | Melihat pasien yang menunggu Dokter, memeriksa urutan, memanggil pasien, dan mengikuti status kunjungan. |
| **Pasien & Rekam Medis** | Membuka data pasien dan mencatat pemeriksaan, diagnosis, rencana, serta informasi klinis lainnya. Cocokkan identitas sebelum mengisi. |
| **Treatment** | Menyusun rencana tindakan setelah persetujuan lisan pasien dan estimasi biaya dicatat, memulai serta menyelesaikan tindakan yang benar-benar dilakukan, membatalkan item yang belum dimulai atau yang belum dikerjakan/tidak memakai bahan setelah konfirmasi dan mengisi alasan, serta memperbaiki catatan yang dikembalikan kasir. Tarif cabang menjadi nilai awal; dokter penanggung jawab dapat menyesuaikan harga tiap tindakan. |
| **Persetujuan Resep Stok** | Menilai usulan perubahan resep bahan dari cabang yang menjadi wewenang Dokter. Resep baru digunakan setelah disetujui. |

### Asisten Dokter — Web Admin

| Menu | Fungsinya |
|---|---|
| **Antrean Klinik** | Melihat pasien dan perkembangan antrean pada cabang yang dapat diakses. |
| **Pasien** | Membuka informasi pasien yang diperlukan untuk membantu pelayanan. Gunakan hanya sesuai tugas dan jaga kerahasiaannya. |
| **Treatment** | Membantu persiapan dan memulai tindakan yang sudah direncanakan, membatalkan item yang belum dimulai atau yang belum dikerjakan/tidak memakai bahan setelah konfirmasi dan mengisi alasan, serta mencatat pekerjaan. Untuk tindakan biasa, Dokter yang memeriksa dan menyelesaikannya. |
| **Inventori Stok → Daftar Stok** | Memeriksa ketersediaan bahan dan perlengkapan. |
| **Inventori Stok → Usulan Resep Bahan** | Mengajukan perubahan resep bahan beserta alasan. Usulan tidak langsung mengubah resep aktif. |
| **Inventori Stok → Riwayat Perubahan Stok** | Memeriksa catatan barang masuk dan pemakaian. |
| **Inventori Stok → Stok Menipis** | Melihat barang yang perlu diperiksa atau dilaporkan kepada Admin Cabang. |

### Super Admin — Web Admin

Super Admin memiliki menu operasional lintas cabang dan menu pengelolaan klinik. Pastikan cabang yang dipilih benar sebelum membuat atau mengubah data.

| Kelompok/menu | Fungsinya |
|---|---|
| **Dashboard** | Ringkasan aktivitas seluruh klinik atau cabang yang dipilih. |
| **Jadwal Pasien, Check-In Pasien, Antrean Klinik, Daftar Treatment** | Membantu dan memantau alur pasien lintas cabang sesuai langkah kerja Admin Cabang. Keputusan dan penyelesaian klinis tetap tugas Dokter. |
| **Invoice & Tagihan, Riwayat Pembayaran & Kwitansi, Pengeluaran** | Membantu proses kasir dan memeriksa pemasukan/pengeluaran. Cocokkan cabang, transaksi, bukti, dan akun kas/bank. |
| **Inventori Stok → Daftar Stok, Tambah Barang, Resep Bahan Tindakan, Riwayat Perubahan, Stok Menipis** | Mengelola dan memeriksa stok cabang serta meninjau resep sesuai cabang yang dipilih. |
| **Konfirmasi Booking H-1, Kontrol & Perawatan Lanjutan** | Memantau atau membantu tindak lanjut pasien pada cabang yang dipilih. |
| **Media Promosi** | Mengelola materi promosi yang digunakan klinik. |
| **Kelola Website** | Mengatur informasi dan konten yang ditampilkan pada website klinik. |
| **Manajemen SDM → Jadwal Dokter** | Mengatur jadwal praktik Dokter dan penempatan cabangnya. |
| **Manajemen SDM → Jadwal Admin & Asisten** | Mengatur shift, pegawai, dan penempatan kerja. |
| **Manajemen SDM** | Mengelola data pegawai/Dokter dan membantu pengaturan akun sesuai kewenangan. Tab yang tersedia dapat mencakup data, jadwal, absensi, izin, dan lembur. |
| **Payroll** | Menyiapkan dan memeriksa penggajian pegawai. Honor Dokter pengganti eksternal yang dibayar pada hari itu dicatat Admin Cabang melalui menu Pengeluaran. |
| **Kompensasi Dokter** | Mengelola aturan dan perhitungan kompensasi Dokter sesuai kebijakan klinik. |
| **Laporan Keuangan** | Meninjau pemasukan, pengeluaran, saldo, dan laporan sesuai cabang serta periode. |
| **Inbox Cek Selisih** | Meninjau pengajuan admin cabang, memperbarui status pemeriksaan, dan mengirim tanggapan. |
| **Analisa Kunjungan** | Meninjau ringkasan kunjungan pasien untuk membantu evaluasi operasional. |
| **Identitas Dokumen** | Mengatur identitas klinik yang muncul pada dokumen seperti invoice atau kwitansi. |
| **Data Pasien** | Mengelola dan mencari data pasien lintas cabang. Pastikan identitas sebelum membuat atau mengubah data. |
| **Cabang Klinik** | Mengelola informasi cabang klinik. |
| **Dokter** | Mengelola data Dokter yang digunakan pada jadwal dan pelayanan. |
| **Layanan & Tindakan** | Mengelola daftar layanan atau tindakan yang dapat dipilih dalam pelayanan. |
| **Tarif Cabang** | Mengatur atau memeriksa harga layanan per cabang. Pastikan perubahan sesuai persetujuan klinik. |

### OB, Admin Cabang, Asisten Dokter, dan Dokter — Portal Pegawai

Portal Pegawai dipakai untuk keperluan diri sendiri. Menu yang terlihat tidak sama untuk setiap jabatan. OB, Admin Cabang, dan Asisten Dokter umumnya melihat **Lembur Saya**; Dokter melihat **Jasa Medis** dan **Chat Grup** sebagai gantinya.

| Menu | Fungsinya |
|---|---|
| **Beranda** | Ringkasan absensi hari ini dan pintasan ke menu pegawai. |
| **Absensi** | Check-in saat mulai bekerja, check-out saat selesai, dan melihat riwayat absensi. Ikuti petunjuk foto dan lokasi yang tampil. |
| **Jadwal Saya** | Melihat jadwal praktik atau shift pribadi. |
| **Cuti & Izin** | Mengajukan sakit, cuti, atau izin serta memeriksa status dan catatan jawabannya. |
| **Lembur Saya** | Melihat informasi lembur pribadi yang tersedia pada akun. Pengajuan yang belum disetujui belum berarti lembur disahkan. Menu ini tidak ditampilkan untuk Dokter. |
| **Jasa Medis** | Melihat rincian jasa medis pribadi yang tersedia untuk Dokter. Menu ini hanya ditampilkan untuk Dokter. |
| **Gaji Saya** | Melihat slip gaji pribadi yang sudah disetujui atau dibayar. |
| **Chat Grup** | Komunikasi kerja dalam grup Dokter. Gunakan dengan sopan dan jangan membagikan informasi pasien yang tidak diperlukan. Menu ini khusus Dokter. |
| **Profil** | Melihat atau memperbarui informasi profil, foto, dan kata sandi pribadi. |

### OB — batas penggunaan

OB menggunakan **Portal Pegawai** untuk melihat ringkasan kerja, melakukan absensi, memeriksa jadwal, mengajukan cuti/izin, melihat lembur bila tersedia, serta memeriksa gaji dan profil sendiri. OB tidak menggunakan menu Web Admin untuk mengelola pasien, antrean, tindakan, stok, tagihan, atau pembayaran.

## Cara mulai menggunakan aplikasi

1. Masuk menggunakan akun pribadi yang diberikan klinik.
2. Pastikan nama akun dan cabang yang tampil sudah benar. Super Admin harus memilih cabang yang akan dikerjakan sebelum membuat atau mengubah data cabang.
3. Buka menu yang sesuai dengan tugas Anda. Bila menu tidak terlihat atau aplikasi menolak akses, jangan memakai akun orang lain; hubungi Admin Cabang atau Super Admin.
4. Setelah menyimpan, periksa pesan berhasil dan pastikan data terlihat pada daftar yang benar.
5. Setelah selesai, keluar dari akun terutama jika menggunakan perangkat bersama.

## Alur kerja Pasien

### Membuat janji dari Portal Pasien

1. Masuk ke **Portal Pasien**.
2. Buka **Buat Janji**.
3. Pilih cabang, Dokter, tanggal, dan jam yang masih tersedia.
4. Isi keluhan atau catatan bila diperlukan, lalu kirim permintaan.
5. Periksa kembali status janji di **Antrean Saya**. Permintaan yang menunggu konfirmasi belum berarti kunjungan telah dimulai.
6. Jika perlu mengubah atau membatalkan rencana, gunakan pilihan yang tersedia atau hubungi klinik. Jangan membuat janji kedua untuk waktu yang sama sebelum status janji sebelumnya jelas.

### Saat datang ke klinik

1. Sampaikan nama dan informasi pasien kepada petugas.
2. Admin Cabang akan mencocokkan data dan melakukan check-in saat Anda siap dilayani.
3. Tunggu panggilan petugas. Posisi antrean dapat berubah mengikuti kesiapan Dokter dan lama tindakan.
4. Sampaikan keluhan dan riwayat yang relevan langsung kepada Dokter.

### Melihat riwayat dan pembayaran

- Buka **Riwayat** untuk melihat kunjungan dan informasi tagihan atau pembayaran yang tersedia pada akun Anda.
- Kwitansi resmi dicetak atau dikirim oleh petugas klinik. Bila informasi akun belum terhubung dengan data pasien atau ada data yang tidak sesuai, minta bantuan petugas; jangan membuat akun atau data pasien duplikat.

## Alur kerja Admin Cabang

### 1. Cari atau daftarkan pasien

**Menu:** **Data Pasien** atau **Jadwal Pasien → Jadwal Baru**.

1. Cari pasien berdasarkan nama atau nomor rekam medis sebelum membuat data baru.
2. Cocokkan identitas agar tidak membuat data pasien ganda.
3. Jika pasien belum terdaftar, pilih **Tambah Pasien Baru** atau **+ Pasien Baru** dari formulir jadwal. NIK atau nomor paspor boleh dikosongkan jika pasien belum membawanya; lengkapi profil saat kunjungan berikutnya. Jika nomor identitas diisi, pastikan formatnya benar.
4. Untuk pasien lama, masukkan nomor rekam medis lama dengan teliti dan pilih cabang asal yang benar. Jika nomor ditolak atau tampak digunakan pasien lain, berhenti dan minta Super Admin memeriksa data sebelum menyimpan.
5. Pasien baru dapat memperoleh nomor rekam medis saat check-in pertamanya. Jangan membuat nomor baru sendiri jika sistem akan menerbitkannya.

### 2. Membuat, mengubah, dan mengonfirmasi jadwal

**Menu:** **Jadwal Pasien**.

1. Pilih **Jadwal Baru**, lalu cari pasien yang benar.
2. Pilih Dokter, tanggal, jam yang tersedia, dan sumber kedatangan yang sesuai: Online, WhatsApp, Front Desk, atau Walk-In.
3. Jika admin atau asisten berhasil mengajak pasien untuk kunjungan ini, cari dan pilih namanya pada **Referral**. Daftar memuat admin dan asisten aktif dari semua cabang; kosongkan jika tidak ada referral.
4. Insentif referral untuk staf yang dipilih dicatat satu kali per kunjungan setelah semua tindakan selesai dan seluruh invoice aktif lunas. Jika ada beberapa tindakan, yang dipakai adalah tarif insentif tindakan tertinggi yang diatur Super Admin, bukan jumlah tagihan pasien. Kunjungan berikutnya dapat memilih staf yang berbeda. Jadwal ulang membawa pilihan staf referral ke booking pengganti.
5. Isi catatan yang membantu petugas, lalu simpan.
6. Untuk pasien yang datang tanpa janji, pilih sumber **Walk-In** dan pilih slot yang kosong. Dokter eksternal hanya muncul untuk cabang dan tanggal hari ini bila ada penugasan pengganti yang sudah disetujui. Booking, check-in, tindakan, invoice, dan pembayaran tetap dicatat melalui alur pasien biasa; dokter eksternal tidak perlu memiliki akun aplikasi. Jika PIC tindakan eksternal belum ada, Super Admin atau Asisten Cabang terkait dapat memilih Asisten/Admin Cabang aktif sebelum tindakan dimulai. Saat tindakan eksternal diselesaikan, Super Admin atau Asisten Cabang terkait dapat mencatat harga final sesuai nominal dokter eksternal setelah pasien menyetujuinya; harga awal hanya estimasi dan harga final menjadi nilai pada tagihan. Jumlah tindakan untuk honor eksternal tetap dikonfirmasi terpisah di menu SDM dan tidak dihitung otomatis dari booking.
7. Sehari sebelum jadwal, buka **Konfirmasi Booking H-1** pada bagian **Follow Up & Tindak Lanjut**. Hubungi pasien dan catat hasilnya: dihubungi, dikonfirmasi, perlu jadwal ulang, tidak merespons, atau batal.
8. Jika pasien meminta waktu lain, buka jadwal pasien dan gunakan **Jadwal Ulang**. Pilih slot kosong; jangan sekadar mengubah catatan konfirmasi.
9. Jika pasien membatalkan, gunakan tindakan pembatalan yang tersedia dan isi alasan bila diminta.
10. Untuk membagikan agenda harian, buka tampilan kalender mingguan lalu pilih ikon unduh pada kolom tanggal yang diinginkan. PDF memuat jadwal aktif cabang pada tanggal tersebut, diurutkan berdasarkan jam, beserta nama pasien, rencana tindakan, dokter, dan status. Jadwal selesai, batal, dijadwalkan ulang, atau tidak hadir tidak disertakan. Unduh file lalu bagikan secara manual ke grup WhatsApp internal cabang; PDF tidak mencantumkan nomor telepon atau nomor rekam medis pasien.

Status konfirmasi sehari sebelumnya hanya catatan tindak lanjut. Pasien tetap perlu check-in saat benar-benar datang.

### 3. Check-in dan membantu alur antrean

**Menu:** **Check-In Pasien** dan **Antrean Klinik**.

1. Cari jadwal atau pasien yang datang pada cabang dan tanggal yang benar.
2. Pastikan pasien belum memiliki kunjungan aktif atau sedang berada di antrean. Jangan membuat check-in kedua.
3. Lakukan **Check-In** saat pasien hadir dan siap. Nomor antrean/kunjungan akan dibuat untuk cabang tersebut.
4. Pastikan identitas dan nomor rekam medis benar, lalu arahkan pasien menunggu panggilan.
5. Gunakan **Antrean Klinik** untuk memantau status. Panggilan dan dimulainya konsultasi mengikuti kesiapan Dokter atau Asisten sesuai tindakan yang tersedia pada layar.
6. Jika ada kunjungan yang tertahan atau pasien yang salah muncul, jangan membuat kunjungan pengganti sebelum status yang lama diperiksa.

### 4. Membantu penagihan dan pembayaran

**Menu:** **Invoice & Tagihan** serta **Riwayat Pembayaran & Kwitansi**.

1. Tunggu sampai seluruh tindakan dalam kunjungan berstatus selesai; tindakan tersebut otomatis siap ditagihkan.
2. Pada daftar tindakan yang siap ditagihkan, pilih pasien dan kunjungan yang benar.
3. Jika catatan tindakan perlu koreksi, pilih **Kembalikan ke Dokter** sebelum menerbitkan invoice dan tulis alasan dengan jelas. Tindakan yang menunggu revisi tidak dapat ditagihkan; pantau bagian **Menunggu Revisi Dokter**.
4. Pilih **Buat Invoice** setelah tindakan yang dikembalikan sudah dikoreksi Dokter dan kembali berstatus selesai. Periksa nama pasien, layanan, tarif, jumlah, diskon, dan pajak sebelum menerbitkannya.
5. Jelaskan jumlah tagihan kepada pasien. Invoice adalah tagihan, bukan bukti bahwa pasien sudah membayar.
6. Saat menerima pembayaran, pilih **Bayar**, pilih metode yang sesuai dengan uang yang benar-benar diterima, lalu masukkan jumlahnya. Pembayaran dapat dicatat bertahap jika pasien belum melunasi.
7. Periksa nominal, metode, dan nomor referensi bila ada sebelum menekan **Konfirmasi Pembayaran**.
8. Untuk mencetak bukti, buka **Riwayat Pembayaran & Kwitansi**, pilih transaksi yang tepat, lalu pilih **Kwitansi**. Cocokkan nama pasien, nomor kwitansi, invoice, jumlah yang diterima, metode, dan sisa tagihan.
9. Pilih **Cetak**, **Unduh PDF**, atau **Kirim WhatsApp**. Pastikan nomor tujuan benar sebelum mengirim.
10. Jika pembayaran dilakukan beberapa kali, setiap penerimaan memiliki bukti tersendiri. Cetak kwitansi dari transaksi yang sesuai.

Kwitansi lama yang belum menyimpan snapshot saldo akan menampilkan pemberitahuan bahwa saldo saat transaksi tidak tersedia. Sistem tidak menggantinya dengan saldo invoice terkini. Nama Dokter pada kwitansi hanya ditampilkan jika tersedia dari treatment pada kunjungan invoice tersebut.

Jangan mencatat pembayaran sebelum uang atau konfirmasi pembayaran benar-benar diterima. Jika dana pembayaran sudah dikembalikan kepada pasien, Admin dapat memilih **Batalkan / Balikkan Pembayaran** pada transaksi, mengisi alasan (5–500 karakter), lalu mengonfirmasi. Sistem mempertahankan kwitansi dan transaksi sebagai **REFUNDED**, menghitung ulang saldo invoice, serta membuat jurnal pembalik untuk jurnal pembayaran yang sudah diposting. Jangan gunakan alur ini hanya untuk memperbaiki transaksi yang sebenarnya tidak diterima; minta Super Admin menangani koreksi tersebut agar tidak tercatat sebagai pengembalian dana.

### 5. Mengelola stok bahan dan perlengkapan

**Menu:** **Inventori Stok**.

1. Periksa **Daftar Stok** dan **Stok Menipis** sebelum tindakan atau saat barang diterima.
2. Saat barang datang, pilih **Tambah Barang** untuk barang baru atau catat perubahan **Stok Masuk** untuk barang yang sudah terdaftar. Isi jumlah yang benar dan catatan/referensi penerimaan bila ada.
3. Pembelian barang tetap dicatat secara terpisah di **Pengeluaran** sesuai bukti pembelian. Mencatat stok masuk tidak otomatis mencatat biaya pembelian.
4. Pemakaian bahan untuk tindakan dicatat dari alur tindakan oleh tim klinis. Hindari mencatat pemakaian manual kedua kali untuk bahan yang sama dan tindakan yang sama.
5. Jika stok kurang ketika tindakan dicatat selesai, sistem mencatat sisa kebutuhan. Ketika stok barang yang sama masuk kemudian, bagian yang masih kurang akan dipotong otomatis dari stok masuk, dimulai dari kekurangan yang lebih dahulu tercatat. Stok untuk satu cabang tidak digunakan untuk menutup kekurangan cabang lain.
6. Periksa **Riwayat Perubahan** untuk melihat penerimaan dan pemakaian stok. Jika jumlah fisik tidak sesuai catatan, lakukan pemeriksaan bersama sebelum membuat koreksi.
7. Asisten dapat mengusulkan perubahan resep bahan. Dokter atau Super Admin meninjau dan menyetujui resep sebelum perubahan digunakan.

**Penting:** jangan mencatat pembelian sebagai stok masuk lebih dari sekali. Jangan memasukkan saldo awal berdasarkan perkiraan; hitung barang yang benar-benar tersedia.

### 6. Mencatat pengeluaran cabang

**Menu:** **Pengeluaran**.

1. Catat pengeluaran berdasarkan bukti pembayaran yang benar.
2. Pastikan tanggal, cabang, kategori pengeluaran, jumlah, dan akun kas/bank yang digunakan sesuai.
3. Simpan nomor bukti atau catatan transaksi bila tersedia.
4. Honor Dokter pengganti eksternal yang dibayarkan hari itu dicatat pada **Pengeluaran** dengan kategori **Beban Dokter Pengganti**. Masukkan jumlah yang benar-benar dibayarkan, cabang, akun kas/bank, dan nama Dokter pada keterangan. Jangan mencatat transaksi yang sama lagi di menu lain.
5. Pengeluaran rutin atau koreksi transaksi harus mengikuti persetujuan dan bukti yang berlaku di klinik.

### 7. Follow-up pasien

Gunakan **Kontrol & Perawatan Lanjutan** untuk menghubungi pasien yang perlu diingatkan mengenai kontrol atau perawatan selanjutnya. Periksa identitas pasien, tujuan, dan nomor kontak sebelum mengirim pesan. Catat hasil tindak lanjut dengan sopan dan seperlunya.

## Alur kerja Dokter

### Sebelum dan selama praktik

1. Buka **Portal Pegawai → Jadwal Saya** untuk memeriksa jadwal praktik. Absensi dilakukan melalui **Absensi** di Portal Pegawai, sesuai ketentuan klinik.
2. Buka **Antrean Dokter** dan pastikan pasien, cabang, serta urutan antrean sesuai.
3. Dari kartu pasien di Dashboard Dokter, pilih **Mulai Alur Pasien** untuk pasien berikutnya. Setelah pemeriksaan dimulai, jendela alur pasien terbuka; bila kunjungan sudah aktif, pilih **Lanjutkan Alur Pasien**. Pastikan identitas pasien dan antrean benar.
4. Saat pasien berstatus sedang diperiksa, pilih **Buka Rekam Medis** pada kartu pasien aktif di **Antrean Dokter** untuk membuka rekam medis kunjungan tersebut sebagai jendela di atas aplikasi. Tutup jendela untuk kembali ke Dashboard Dokter. **Pasien & Rekam Medis** tetap tersedia untuk mencari pasien atau kunjungan lain. Cocokkan identitas sebelum menulis catatan.
5. Catat hasil pemeriksaan, diagnosis, rencana, dan informasi klinis yang diperlukan secara jelas.
6. Pada kartu **Dokumen Kunjungan**, pilih **Resep**, **Surat Sakit**, atau **Rujukan** untuk pasien yang sedang diperiksa. Identitas pasien terisi dari profil; lengkapi instruksi obat atau rincian surat, lalu pilih **Simpan & Cetak**. Dokumen tersimpan permanen pada kunjungan dan dapat dibuka kembali dari riwayat dokumen pada rekam medis pasien. Untuk koreksi dokumen yang sudah disimpan, buat dokumen baru agar riwayat sebelumnya tetap terjaga.

### Membuat dan menyelesaikan tindakan

1. Rencana dan tindakan dapat dikelola di jendela **Alur Pasien** dari Dashboard Dokter, tanpa berpindah ke tab Treatment. Pastikan pasien dan kunjungan yang ditampilkan benar.
2. Susun rencana dengan memilih satu atau beberapa tindakan. Tarif cabang terisi sebagai harga awal; dokter penanggung jawab dapat menyesuaikan harga setiap item sesuai kondisi atau luas tindakan.
3. Jelaskan rencana dan estimasi biaya terbaru kepada pasien sebelum menyimpan. Catat persetujuan lisan hanya setelah pasien menyetujuinya; tanda tangan atau persetujuan tertulis tidak diwajibkan oleh alur aplikasi. Persetujuan dan waktu pencatatannya tersimpan pada rencana.
4. Rencana belum berarti tindakan sudah dilakukan. Mulai tindakan hanya setelah pasien menyetujui rencana dan biaya. Tindakan dalam satu kunjungan tampil sebagai satu rencana; mulai dan selesaikan item yang memenuhi syarat bersama-sama. Status, durasi, dan pemakaian bahan tetap tercatat per item.
5. PIC Asisten terisi otomatis mengikuti shift pada waktu booking. Saat Dokter memulai tindakan, pilihan default tersebut tersimpan otomatis tanpa konfirmasi tambahan. Jika perlu, Dokter dapat memilih **Ubah PIC** sebelum tindakan dimulai. Absensi membantu pemeriksaan, tetapi tidak menghalangi tindakan jika datanya belum tersedia. PIC berlaku untuk seluruh tindakan dalam kunjungan dan dikunci setelah tindakan dimulai; koreksi setelah tindakan selesai hanya dapat dilakukan Super Admin sebelum insentif terkait masuk payroll atau memiliki jurnal.
6. PIC hanya untuk atribusi insentif; tidak mengubah alur pasien, booking, pembayaran, atau kuitansi. Untuk tindakan biasa, Dokter memulai tindakan dan bertanggung jawab memeriksa hasilnya. Asisten dapat membantu pelaksanaan; untuk tindakan Dokter pengganti eksternal, ikuti penugasan dan arahan khusus yang tersedia.
7. Sebelum menyelesaikan, periksa bahan resep dan pilihan bahan khusus yang tampil pada tindakan.
8. Pilih **Selesaikan** setelah tindakan benar-benar selesai. Aplikasi mencatat pemakaian bahan yang tersedia dan memberi tahu bila masih ada kekurangan.
9. Bila bahan kurang, beri tahu Admin Cabang agar pengadaan dicatat. Kekurangan yang tertinggal akan dipotong otomatis saat stok barang tersebut masuk.
10. Jika pasien membatalkan sebagian tindakan, pilih **Batalkan item** serta tulis alasannya. Item yang belum dimulai dapat dibatalkan. Item yang sudah berstatus berjalan hanya dapat dibatalkan jika belum dikerjakan dan belum memakai bahan; centang konfirmasi yang tersedia. Sistem menolak pembatalan jika pemakaian bahan atau aktivitas tindakan selain mulai sudah tercatat. Setelah invoice terbit, item hanya dapat dibatalkan jika tidak tercantum pada invoice aktif; invoice lama dengan item yang tidak terhubung ke tindakan memerlukan pemeriksaan Admin. Item yang dibatalkan tidak ditagihkan; tindakan lain yang selesai tetap dapat masuk satu invoice kunjungan.
11. Setelah semua rencana selesai atau dibatalkan, pilih **Akhiri Pemeriksaan** di bagian bawah jendela Alur Pasien. Konsultasi tanpa tindakan juga dapat diakhiri; invoice dan pembayaran tetap diproses Admin/Kasir sesuai alur klinik.
12. Hanya Dokter yang tercatat sebagai penanggung jawab tindakan yang dapat menyelesaikannya. Jika perlu diganti, minta penugasan Dokter pengganti terlebih dahulu. Untuk tindakan Dokter pengganti eksternal, Asisten atau Super Admin hanya dapat melanjutkan langkah yang memang tersedia dan ditugaskan untuk tindakan tersebut.
13. Jika kasir mengembalikan tindakan sebelum invoice diterbitkan, buka filter **Perlu Revisi**, baca alasan koreksi, perbarui jenis tindakan dan catatan bila diperlukan, lalu pilih **Simpan Koreksi**. Tarif resmi cabang diterapkan otomatis. Tindakan kembali siap ditagihkan. Koreksi tidak mengulang pencatatan stok atau akrual kompensasi; selisih harus disesuaikan manual oleh Admin.

### Meninjau resep bahan

**Menu:** **Persetujuan Resep Stok**.

1. Tinjau usulan perubahan resep untuk cabang yang menjadi wewenang Anda.
2. Pastikan kode barang dan jumlah sesuai pemakaian klinis nyata.
3. Setujui atau tolak usulan dengan catatan yang jelas. Resep baru digunakan setelah disetujui.
4. Perubahan resep berlaku untuk cabang terkait; periksa cabang sebelum menilai usulan.

### Jasa medis dan data pegawai

- **Portal Pegawai → Jasa Medis** menampilkan rincian jasa medis yang tersedia untuk Dokter.
- **Portal Pegawai → Gaji Saya** menampilkan slip yang sudah disetujui atau dibayar.
- **Portal Pegawai → Cuti & Izin** digunakan untuk mengajukan sakit, cuti, atau izin. Tunggu keputusan sebelum menganggap pengajuan disetujui.

## Alur kerja Asisten Dokter

1. Buka **Antrean Klinik** untuk melihat pasien dan status antrean di cabang.
2. Bantu persiapan dan panggilan pasien sesuai arahan Dokter dan tindakan yang tampil pada menu.
3. Buka **Treatment** untuk melihat tugas tindakan yang ditugaskan. Pastikan pasien dan tindakan sesuai sebelum membantu prosesnya.
4. Untuk tindakan biasa, Dokter yang memulai, memeriksa hasil, dan menyelesaikan tindakan. Asisten membantu pelaksanaan sesuai arahan. Asisten hanya dapat memulai atau melanjutkan tindakan Dokter pengganti eksternal bila ditugaskan secara khusus dan aplikasi menyediakan langkah tersebut.
5. Gunakan **Daftar Stok**, **Riwayat Perubahan Stok**, dan **Stok Menipis** untuk memeriksa bahan cabang. Catat pemakaian melalui tindakan, bukan dengan pengeluaran manual ganda.
6. Untuk mengusulkan perubahan bahan, buka **Usulan Resep Bahan**, pilih layanan, masukkan barang dan jumlah yang benar, lalu sertakan alasan.
7. Usulan belum berlaku sampai disetujui Dokter atau Super Admin.
8. Periksa **Portal Pegawai → Jadwal Saya**, **Absensi**, dan **Cuti & Izin** untuk kebutuhan kepegawaian.

Asisten tidak melakukan check-in pasien, menentukan diagnosis, menandatangani penyelesaian klinis biasa, membuat invoice, atau menerima pembayaran.

Insentif flat tindakan asisten hanya diberikan satu kali per kunjungan kepada Asisten PIC, setelah semua tindakan selesai dan seluruh invoice aktif lunas. Jika ada beberapa tindakan, gunakan tarif insentif tertinggi yang diatur Super Admin; nominal yang dibayar pasien tidak menjadi dasar perhitungan. Insentif ini terpisah dari insentif referral.

## Alur kerja Super Admin

Super Admin memiliki menu lintas cabang. Sebelum menyimpan atau memproses transaksi, pastikan cabang yang dipilih benar.

### Operasional pasien

- Dapat membantu **Data Pasien**, **Jadwal Pasien**, konfirmasi H-1, check-in, antrean, dan pemantauan tindakan.
- Ikuti langkah yang sama dengan Admin Cabang. Jangan mengambil alih keputusan klinis atau menyelesaikan tindakan biasa sebagai pengganti Dokter.
- Bila membantu pembayaran, terapkan pemeriksaan kasir: cocokkan invoice, jumlah uang diterima, metode, cabang, dan kwitansi.
- Untuk memperbaiki PIC yang salah pada tindakan selesai, buka **Daftar Treatment → Detail → Ubah PIC**. Koreksi berlaku untuk semua tindakan aktif pada kunjungan, wajib disertai alasan, dan akan menghitung ulang insentif yang memenuhi syarat. Sistem menolak koreksi jika akrual sudah masuk rincian payroll (termasuk DRAFT/REVIEW) atau memiliki jurnal; selesaikan koreksi finansial lebih dahulu.

### Data utama, jadwal, dan pegawai

**Menu:** **Manajemen SDM**, **Jadwal Dokter**, **Jadwal Admin & Asisten**, dan **Pengaturan Sistem**.

- Kelola data Dokter, pegawai, cabang, layanan, tarif, jadwal, dan pengaturan klinik sesuai kewenangan.
- Pastikan pegawai ditempatkan di cabang dan jabatan yang benar sebelum membuat akun masuk.
- Untuk pegawai magang baru, aktifkan **Staff baru ini berstatus magang** dan isi cabang serta tanggal mulai/selesai. Untuk pegawai tetap yang magang di cabang lain, buka data staff tersebut lalu tambahkan **Penugasan Magang** pada cabang dan periode tujuan; profil dan cabang utama staff tetap dipertahankan.
- Selama penugasan magang, staff tidak memperoleh insentif referral maupun lembur di cabang tersebut. Untuk staff tetap yang magang lintas cabang, gaji cabang utama tetap berjalan; atur nominal kompensasi magang sebagai aturan **Gaji Pokok** untuk staff, cabang tujuan, dan periode penugasan di **Kompensasi**. Payroll cabang tujuan dibuat terpisah dari payroll cabang utama; insentif yang tampil di Portal Pegawai digabungkan ke payroll cabang utama agar tidak dibayar dua kali.
- Setelah penugasan dibuat, atur shift staff di cabang tujuan. Pegawai dapat melakukan absensi di cabang tersebut melalui Portal Pegawai selama penugasan magang dan jadwal shift masih berlaku.
- Saat mengubah jadwal atau shift, periksa tanggal, cabang, jam, serta pegawai yang ditugaskan.
- Tinjau permohonan cuti/izin dan lembur yang memerlukan keputusan Super Admin sebelum disetujui atau ditolak.
- Untuk penggantian Dokter di beberapa cabang, proses pengajuan tiap cabang secara terpisah. Pada pengajuan Dokter, Super Admin dapat memilih Dokter eksternal untuk cabang terkait, termasuk mengganti pilihan internal pemohon bila Dokter tersebut tidak dapat bertugas. Pilihan eksternal berlaku untuk semua tanggal dalam rentang pengajuan; ajukan rentang terpisah jika dokter pengganti berbeda per hari. Pilihan internal yang tetap digunakan harus disetujui Dokter tersebut.
- Jika pengajuan cuti Dokter terlanjur disetujui tanpa pengganti, buka **Riwayat Pengajuan**, pilih **Koreksi penugasan dokter pengganti**, tinjau jadwal yang ditampilkan, pilih Dokter eksternal aktif, isi alasan, lalu simpan. Koreksi mempertahankan status cuti dan terbatas pada cabang di pengajuan; pengajuan lintas cabang harus dikoreksi per cabang.
- Koreksi nama atau nomor telepon Dokter eksternal melalui tombol **Edit** di bagian **Dokter Eksternal** pada tab **Cuti, Izin & Sakit**.
- Jangan membagikan kata sandi atau akun Super Admin. Buat akses pribadi sesuai tugas pengguna.

### Penggajian

**Menu:** **Payroll**.

- Periksa periode, nama pegawai, cabang, komponen gaji, potongan, dan total sebelum menyetujui penggajian.
- Untuk Branch Admin dan Asisten, slip pada cabang utama memuat total empat jenis insentif yang terlihat di Portal Pegawai dari seluruh cabang pada bulan WIB yang sama. Rincian tetap tersimpan per akrual, tetapi diringkas menjadi satu baris **Total Insentif** pada slip.
- Draft tidak dibuat otomatis saat menu dibuka. Super Admin dapat menyiapkan draft periode sebelumnya dengan tombol **Siapkan draft periode sebelumnya**; payroll Dokter hanya disiapkan untuk cabang dengan penempatan aktif dan jadwal praktik pada periode tersebut.
- Penggajian bulanan perlu disetujui. Transfer atau pembayaran tetap dilakukan petugas secara nyata; menandai pembayaran di aplikasi bukan pengganti transfer.
- Gunakan **Payroll** untuk penggajian pegawai yang diproses sesuai jadwal pembayaran klinik.
- Honor Dokter pengganti eksternal yang dibayar pada hari praktik dicatat langsung oleh Admin Cabang di **Pengeluaran**, memakai kategori **Beban Dokter Pengganti**. Simpan bukti pembayaran dan jangan mencatatnya lagi di Payroll.

### Laporan dan pengawasan

- **Laporan Keuangan** hanya tersedia untuk Super Admin. Admin Cabang dapat mengirim permintaan pemeriksaan melalui **Ajukan Cek Selisih** dan memantau status serta tanggapan untuk cabangnya.
- Super Admin meninjau permintaan melalui **Inbox Cek Selisih**, lalu memperbarui status dan memberi tanggapan.
- Gunakan **Analisa Kunjungan** untuk meninjau aktivitas kunjungan pasien.
- Untuk salah catat atau transaksi yang perlu dibatalkan, ikuti proses koreksi resmi yang tersedia. Jangan menghapus jejak transaksi atau mencoba memperbaiki dengan transaksi tambahan tanpa pemeriksaan.

### Owner — Dashboard lintas cabang

Owner masuk memakai username dan kata sandi khusus melalui alamat aplikasi yang sama dengan tambahan `/owner` (contoh: `https://klinik.laladentist.id/owner`). Super Admin membuat, menonaktifkan, atau memperbarui kredensial akun melalui **Manajemen SDM → Akun Owner**. Jangan memakai atau membagikan akun Super Admin untuk keperluan pemantauan.

Dashboard Owner menampilkan ringkasan gabungan dan perbandingan cabang untuk **hari ini**, **7 hari terakhir**, atau **bulan ini**. Booking, kunjungan, pembayaran, dan invoice mengikuti periode tersebut:

- Booking dan kunjungan.
- Pembayaran yang berhasil diterima selama periode pilihan dan saldo tersisa pada invoice yang dibuat selama periode tersebut. Nilai sisa invoice adalah saldo saat ini, bukan jumlah pembayaran periode.

Antrean aktif dan treatment yang belum selesai merupakan status saat ini, tidak dibatasi oleh periode pilihan. Jumlah barang aktif yang stoknya sudah mencapai atau berada di bawah batas minimum juga merupakan snapshot saat dashboard dimuat.

Dashboard hanya menampilkan angka agregat dan nama cabang, tanpa identitas pasien atau rincian transaksi. Dashboard memerlukan koneksi internet untuk memuat data; saat offline, aplikasi hanya menampilkan pemberitahuan offline dan tidak menyimpan ringkasan sensitif untuk dibuka kembali.
Untuk memasang sebagai aplikasi, buka halaman tersebut di browser pada ponsel atau komputer lalu pilih **Tambahkan ke layar utama** atau **Install app** dari menu browser.

## Alur kerja OB dan pegawai lain di Portal Pegawai

**Portal Pegawai** berbeda dari menu Web Admin. Gunakan tautan Portal Pegawai yang diberikan klinik dan masuk dengan akun pribadi. Menu yang tersedia bergantung pada jabatan.

### Absensi masuk dan pulang

1. Buka **Absensi** dan periksa cabang serta catatan hari ini.
2. Izinkan penggunaan lokasi pada perangkat dan pastikan berada di area cabang.
3. Pilih **Foto & Check-In**, ambil foto bukti yang jelas, lalu kirim.
4. Saat selesai bekerja, buka kembali **Absensi**, pilih **Foto & Check-Out**, dan ambil foto bukti.
5. Pastikan pesan berhasil tampil. Jika lokasi tidak sesuai, foto gagal, atau tombol tidak bisa digunakan, jangan mengirim berkali-kali tanpa memeriksa status. Hubungi Admin Cabang.

### Jadwal, cuti/izin, dan lembur

- **Jadwal Saya:** periksa cabang, tanggal, dan jam kerja/praktik. Jika jadwal berbeda dari arahan atasan, konfirmasikan sebelum bertugas.
- **Cuti & Izin:** ajukan jenis permohonan, tanggal, dan alasan. Pantau status sampai disetujui atau ditolak; pengajuan yang masih menunggu belum menjadi izin.
- **Lembur Saya:** periksa catatan lembur yang ditampilkan. Dokter melihat menu ini sesuai ketersediaan pada akunnya; permohonan lembur yang perlu persetujuan harus menunggu keputusan atasan.

### Gaji, jasa medis, dan profil

- **Gaji Saya:** periksa slip dan rincian yang sudah disetujui atau dibayar. Hubungi Super Admin jika ada perbedaan.
- **Jasa Medis:** tersedia untuk Dokter yang memiliki catatan jasa medis.
- **Profil:** periksa data akun dan ubah kata sandi bila diperlukan. Jangan membagikan kode atau kata sandi kepada orang lain.
- **Chat Grup:** gunakan untuk komunikasi kerja yang sesuai dan hindari mengirim data pribadi pasien yang tidak diperlukan.

OB menggunakan Portal Pegawai untuk kebutuhan pribadi dan kehadiran saja. OB tidak mengelola pasien atau bertransaksi di Web Admin.

## Catatan tentang antrean, tindakan, dan stok

- Satu Dokter menangani satu kunjungan aktif pada satu waktu. Pasien berikutnya mungkin perlu menunggu sampai kunjungan sebelumnya selesai.
- Jangan melakukan check-in ulang jika pasien sudah memiliki kunjungan atau antrean aktif.
- Dokter menyelesaikan tindakan dan menyerahkan tagihan. Admin Cabang menangani invoice dan pembayaran.
- Pemakaian bahan resep tetap dicatat saat Dokter menyelesaikan tindakan meskipun stok kurang; saldo barang dapat menjadi minus. Pengeluaran manual dari menu stok tetap tidak dapat membuat stok minus.
- Stok masuk berikutnya menaikkan saldo minus secara alami. Kekurangan untuk kode barang yang belum terdaftar direkonsiliasi setelah barang tersedia, dari catatan tertua untuk cabang yang sama.
- Pembelian barang tetap harus dicatat sebagai pengeluaran berdasarkan bukti pembelian; penerimaan stok tidak mencatat biaya pembelian secara otomatis.
- Jangan mencatat ulang pemakaian tindakan yang sama melalui menu stok jika pemakaian tersebut sudah dicatat dari Treatment.

## Jika terjadi masalah

1. Jangan mengulang pembayaran, check-in, atau penyelesaian tindakan sebelum memeriksa apakah transaksi pertama sudah tercatat.
2. Catat nama pasien/pegawai, cabang, tanggal, menu, dan pesan yang muncul. Jangan mencatat atau mengirim kata sandi.
3. Hubungi penanggung jawab yang sesuai:
   - Jadwal, pasien, pembayaran, dan stok: **Admin Cabang**.
   - Keputusan klinis, rekam medis, dan resep bahan: **Dokter**.
   - Akses akun, data pegawai, penggajian, transaksi yang perlu dikoreksi, atau masalah lintas cabang: **Super Admin**.
4. Untuk keadaan darurat medis, utamakan penanganan langsung oleh tenaga klinis; jangan menunggu aplikasi.

## Daftar periksa sebelum menutup pekerjaan

### Admin Cabang

- Pasien dan cabang benar; tidak ada check-in atau antrean ganda.
- Semua tindakan dalam kunjungan sudah selesai sebelum invoice diterbitkan.
- Pembayaran sesuai uang yang diterima dan kwitansi cocok dengan transaksinya.
- Penerimaan serta pemakaian stok tercatat; pembelian juga dicatat sebagai pengeluaran dengan bukti.

### Dokter dan Asisten Dokter

- Pasien dan kunjungan benar sebelum membuka atau mengubah catatan.
- Hasil pemeriksaan dan tindakan tercatat dengan benar.
- Kekurangan stok disampaikan kepada Admin Cabang dan tidak dicatat dua kali.
- Dokter sudah menyelesaikan tindakan dan menyerahkan pasien yang siap ditagihkan.

### Super Admin

- Cabang dan periode yang dipilih benar.
- Data jadwal, penggajian, honor pengganti, dan pengeluaran sudah diperiksa.
- Koreksi disertai alasan dan mengikuti proses persetujuan yang berlaku.

### Pasien

- Janji, cabang, Dokter, dan waktu sudah benar.
- Sampaikan perubahan atau pembatalan kepada klinik.
- Periksa tagihan dan bukti pembayaran sebelum meninggalkan klinik.
