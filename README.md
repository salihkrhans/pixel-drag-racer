# Piksel Drag Yarışçısı (Pixel Drag Racer) — v1.4

**Pixel Car Racer** esintili, tarayıcı ve Android APK tabanlı 2D drag yarışı, otoyol sürüşü ve araç modifiye oyunu. Vite, React 19, TypeScript, Tailwind CSS v4, HTML5 2D Canvas, Web Audio API ve Capacitor ile geliştirilmiştir; **GitHub Pages** ve **Android APK** üzerinde doğrudan çalışır.

## Android APK İndir & Kur

Doğrudan telefonuna kurup oynamak için son imzalı APK dosyasını GitHub Releases üzerinden indirebilirsin:

- **Son Sürüm APK:** https://github.com/salihkrhans/pixel-drag-racer/releases/latest/download/PixelDragRacer-v1.4.apk
- **Kurulum:** APK dosyasını indir, Android cihazında *"Bilinmeyen kaynaklardan uygulama yükleme"* iznini ver ve kur. (Tam ekran yatay modda açılır; LAN/Hotspot çok oyunculu için `YARIŞ → LAN / HOTSPOT` bölümünden PC sunucu IP'sini gir.)

## Öne Çıkan Özellikler

- **HD Piksel Sanat Motoru (`1280×720` Sahneler & `960×324` Araç Sprite'ları):** 19 benzersiz araç sprite'ı, dinamik metalik boya/maskeleme, LRU önbellekli tint motoru, WebP arka planlar ve eksik varlık durumunda prosedürel vektör yedek çizimi.
- **5 Ana Ekran:**
  - **Garaj:** `Atölye` ve `Gece Buluşması` temaları, 6 boya rengi, 3 jant stili, süspansiyon yüksekliği ayarı, çoklu araç yönetimi, takma ad düzenleme ve `320×108` **Piksel Kaplama Editörü** (fırça, silgi, 12 renkli palet ve hazır şablonlar).
  - **Galeri (Sıfır & 2. El):** JDM / EU / US bölgelerinden **17 sıfır araç**, 3 yarışta bir yenilenen dinamik **2. El Pazarı**, araç satış ve takas (`%65` taban + `%50` takılı parça değeri).
  - **Drag Pisti:** **Hızlı Yarış**, **6 Kariyer Patronu** (pembe kağıt ile kalıcı araç ödülleri) ve **3 Turlu Turnuva**; `1/4 Mil (402m)`, `1/2 Mil (804m)`, `1 Mil (1609m)` mesafeleri ve `Gündüz (Kuru)`, `Gece (Kuru)`, `Yağmurlu Gece (Islak)` koşulları.
  - **Otoyol (Highway):** Akan trafikte yakın geçiş komboları ve `400m` **Rolling Sprint** kapışmalarıyla ekstra nakit kazanımı.
  - **Ayar & Dinamometre (Dyno):** 6 ileri vites ve son dişli (`Final Drive`) oranları, canlı vites-hız grafiği, 3 saniyelik dinamometre testi ve gerçek zamanlı **BG / Tork (Nm)** eğrisi.
- **Performans Parça Mağazası & Dinamik Sınıf Sistemi (`F` → `X`):** 6 kategoride (**Motor**, **Turbo**, **Egzoz**, **Lastik**, **Ağırlık**, **NOS**) 21 parça; görsel yükseltmeler (intercooler, titanyum egzoz, karbon kaput & GT kanat) araç üzerinde görünür.
- **Gerçekçi 60 Hz Fizik & Prosedürel Web Audio Motoru:** 12 noktalı tork enterpolasyonu, lastik sıcaklığı ve patinaj modeli, turbo `PSI`, `NOS` enjeksiyonu; harici ses dosyası olmadan sentezlenen motor devri, BOV, egzoz patlaması ve lastik sesi.
- **Otomatik Kayıt & Rekorlar:** `localStorage` (`pixel_drag_racer_save_v1`) üzerinden gecikmesiz/güvenli otomatik kayıt ve `REKORLAR` penceresi.

## Kontroller

| Eylem | Klavye Tuşları | Ekran Kontrolü |
| --- | --- | --- |
| Gaz | `W` veya `↑` (Basılı tut) | `GAZ` pedalı |
| Fren / Şerit (Otoyol) | `S` veya `↓` | `FREN` / Şerit kontrolü |
| Vites Yükselt | `E` veya `→` | `VİTES +` butonu |
| Vites Düşür | `Q` veya `←` | `VİTES -` butonu |
| Nitro (NOS) | `Boşluk (Space)` (Basılı tut) | `NOS` butonu |

> **İpucu (Lastik Isıtma):** Drag pistinde burnout aşamasında `GAZ + FREN` tuşlarına birlikte basılı tutarak lastiklerini ideal sıcaklık penceresine ısıt, ardından `ÇİZGİYE GEÇ` butonuna bas.

## Yerel Kurulum, Test ve Derleme

Node.js (v20 LTS+) kurulu olmalıdır.

```bash
# 1. Bağımlılıkları yükle
npm install

# 2. Birim testlerini çalıştır (Vitest)
npm test

# 3. Geliştirme sunucusunu başlat
npm run dev

# 4. Üretim (production) derlemesini al
npm run build

# 5. LAN / Hotspot Çok Oyunculu Sunucuyu Başlat (PC + Telefon/APK)
npm run host:build
```

## LAN / Hotspot 1v1 Drag Modu (İnternetsiz Yerel Ağ)

1. PC üzerinde `npm run host:build` (veya zaten build aldıysan `npm run host`) komutunu çalıştır.
2. Terminalde görünen **LAN IP** adresini ve **QR Kodu** paylaş (`http://<yerel-ip>:3001`).
3. Telefonlar aynı Wi-Fi veya Telefon Hotspot'una bağlıyken:
   - **Tarayıcıdan:** QR kodu okut veya `http://<yerel-ip>:3001` adresini aç.
   - **Android APK içinden:** `YARIŞ → LAN / HOTSPOT → LAN LOBİ AÇ` ekranından sunucu IP'sini (`<yerel-ip>:3001`) girip bağlan.
4. Bir oyuncu **ODA OLUŞTUR** diyerek 4 haneli kodu alır, diğer oyuncu **KATIL** ile odaya girer. Her iki taraf `ÇİZGİYE GEÇ (STAGE)` dediğinde kalkış ışıkları senkronize başlar.

## GitHub Pages Üzerinde Yayınlama

Proje `vite.config.ts` içinde `base: './'` ayarı ve `.github/workflows/deploy.yml` iş akışı ile otomatik yayına hazırdır:

1. Bu depoyu GitHub üzerinde bir repoya gönder (`main` dalına `git push`).
2. GitHub repo sayfasında **Settings → Pages** bölümüne git.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** olarak ayarla.
4. `main` dalına yapılan her gönderimde (veya **Actions → Deploy to GitHub Pages → Run workflow** ile manuel tetiklemede) proje otomatik olarak derlenip canlıya alınacaktır.
