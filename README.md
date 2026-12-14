# 📥 Panduan Instalasi: Load Unpacked Extension (Mode Developer)

Karena ekstensi ini masih dalam tahap pengembangan (belum dipublikasikan ke Chrome Web Store), maka metode instalasi yang digunakan adalah **Load Unpacked**. Metode ini memungkinkan Anda untuk memuat ekstensi langsung dari folder proyek (*source code*).

## 🛠️ Prasyarat
*   Browser berbasis Chromium (Google Chrome, Microsoft Edge, Brave, Opera, dll).
*   Kode sumber ekstensi (bisa diunduh dari repositori GitHub ini dalam bentuk `.zip` atau melalui `git clone`).

## 🚀 Langkah-Langkah Instalasi

### 1. Unduh & Ekstrak Kode Sumber
*   Jika Anda mengunduh dari GitHub: Klik tombol **Code** -> **Download ZIP**.
*   Ekstrak file `.zip` tersebut ke dalam folder di komputer Anda (misalnya: `C:\Projects\scraper-extension`). Pastikan Anda mengingat letak folder ini.

### 2. Buka Halaman Pengaturan Ekstensi
*   Buka browser Chrome Anda.
*   Ketik `chrome://extensions/` di *address bar*, lalu tekan **Enter**.

### 3. Aktifkan Developer Mode
*   Di pojok kanan atas halaman ekstensi, aktifkan toggle **Developer mode** (Mode Pengembang). Jika berhasil, akan muncul menu tambahan di pojok kiri atas.

### 4. Load Unpacked (Muat Ekstensi)
*   Klik tombol **Load unpacked** (Muat yang belum dikemas) yang muncul di pojok kiri atas.
*   Jendela *file explorer* akan terbuka. Arahkan ke folder proyek yang sudah Anda ekstrak di Langkah 1.
*   **PENTING:** Pilih folder utama yang berisi file `manifest.json` (jangan masuk terlalu dalam ke folder `popup` atau `content`). Klik **Select Folder** (Pilih Folder).

### 5. Ekstensi Berhasil Terpasang
*   Jika berhasil, ekstensi akan muncul di daftar dengan nama **IG/FB Scraper**.
*   Anda bisa menyematkan (pin) ikon ekstensi di *toolbar* browser agar mudah diakses.

---

## 🔄 Cara Memperbarui Ekstensi (Update)
Jika ada pembaruan kode dari repositori GitHub:
1. Unduh kode terbaru (Pull atau Download ZIP) dan timpa folder lama Anda.
2. Buka kembali `chrome://extensions/`.
3. Klik ikon **Refresh** (🔄) pada kartu ekstensi **IG/FB Scraper**.
4. **Wajib:** Buka tab Instagram yang sedang aktif, lalu lakukan **Hard Refresh** (`Ctrl + Shift + R` atau `Cmd + Shift + R`) agar *content script* terbaru termuat.

## ⚠️ Catatan Penting
*   **Jangan Hapus Folder:** Jangan menghapus atau memindahkan folder proyek setelah di-*load*. Jika folder dipindah/dihapus, ekstensi akan *error* dan harus di-*load* ulang.
*   **Content Script:** Setiap kali Anda melakukan *update* kode atau *refresh* ekstensi, Anda **wajib** melakukan *Hard Refresh* pada halaman Instagram agar perubahan pada `scraper.js` dapat berjalan.
