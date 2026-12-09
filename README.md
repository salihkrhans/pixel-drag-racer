# Piksel Drag Yarışçısı (Pixel Drag Racer) — v1.5.0

**Pixel Car Racer** esintili, tarayıcı ve Android APK tabanlı 2D drag yarışı, otoyol sürüşü ve araç modifiye oyunu. Vite, React 19, TypeScript, Tailwind CSS v4, HTML5 2D Canvas, Web Audio API ve Capacitor ile geliştirilmiştir; **GitHub Pages** ve **Android APK** üzerinde doğrudan çalışır.

## Android APK İndir & Kur

Doğrudan telefonuna kurup oynamak için tüm sürümlere ve mevcut imzalı APK dosyasına GitHub Releases üzerinden ulaşabilirsin:

- **Tüm Sürümler & APK İndirme Sayfası:** https://github.com/salihkrhans/pixel-drag-racer/releases
- **Mevcut İmzalı Android APK (`v1.4`):** https://github.com/salihkrhans/pixel-drag-racer/releases/download/v1.4/PixelDragRacer-v1.4.apk
- **Kurulum:** APK dosyasını indir, Android cihazında *"Bilinmeyen kaynaklardan uygulama yükleme"* iznini ver ve kur. (Tam ekran yatay modda açılır; LAN/Hotspot çok oyunculu için sağ alttaki `LAN / HOTSPOT` butonundan veya `MENÜ → LAN / HOTSPOT` bölümünden PC sunucu IP'sini gir.)

## Öne Çıkan Özellikler

- **HD Piksel Sanat Motoru (`1280×720` Sahneler & `960×324` Araç Sprite'ları):** Dinamik metalik boya/maskeleme, atölye–pist–otoban tekerlek/jant/kaliper eşitliği, genişletilmiş LRU önbellekli (`48`) tint motoru, 20 araç için tek tek kalibre edilmiş far/stop ve havada süzülen ince sis huzmesi, WebP arka planlar ve prosedürel vektör yedek çizimi.
- **5 Ana Ekran:**
  - **Garaj & GT7 Performans Atölyesi:** Koyu fırçalanmış titanyum temalı `SPOR`, `KULÜP SPOR`, `YARI YARIŞ`, `YARIŞ`, `EKSTREM`, `ULTİMATE` sekmeleri, gerçekçi `.webp` stüdyo parça görselleri, sağ panelde anlık `PP / BG / Nm / kg / RPM` önizlemesi, **2. El Parça Mağazası** (indirimli dönen stok, `ÇIKMA` / `AZ KULLANILMIŞ` / `REVİZYONLU` kondisyonları, `REVİZYON YAP`, `PARÇAYI SAT`), `GT AUTO (GÖRSEL)` (boya, jant, süspansiyon yüksekliği, `320×108` Piksel Kaplama Editörü) ve çoklu araç yönetimi.
  - **Galeri (Sıfır & 2. El):** JDM / EU / US bölgelerinden sıfır araçlar, 3 yarışta bir yenilenen dinamik **2. El & Proje Pazarı**, araç satış ve takas (`%65` taban + `%50` takılı parça değeri).
  - **Drag Pisti:** **Hızlı Yarış**, **6 Kariyer Patronu** (pembe kağıt ile kalıcı araç ödülleri), **3 Turlu Turnuva** ve **LAN / Hotspot 1v1**; `1/4 Mil (402m)`, `1/2 Mil (804m)`, `1 Mil (1609m)` mesafeleri ve `Gündüz (Kuru)`, `Gece (Kuru)`, `Yağmurlu Gece (Islak)` koşulları.
  - **Otoban (`OTOBAN`):** 3 şeride ayrılmış 14 gerçek HD trafik aracı, Y-sıralaması, sinyalli şerit değişimi, fren stop tepkisi, `SELEKTÖR (F)` ile öndeki yavaş araçtan yol isteme, ağırlık transferi (squat/dive), `HAVA KORİDORU` (slipstream), ileri görüş kamerası, yakın geçiş komboları, köprü derzleri ve `400m` **Rolling Sprint** kapışmaları.
  - **Mühendislik (`MÜHENDİSLİK`):** Kademeli **ECU Yazılımı** (`BG` artışı ve gaza göre yoğunlaşan `siyah duman` egzoz efekti), 6 ileri vites ve son dişli (`Final Drive`) oranları, canlı vites-hız grafiği, 3 saniyelik dinamometre testi ve gerçek zamanlı **BG / Tork (Nm)** eğrisi.
- **Gerçekçi 60 Hz Fizik & Prosedürel Web Audio Motoru:** 12 noktalı tork enterpolasyonu, lastik sıcaklığı ve patinaj modeli, turbo `PSI`, `NOS` enjeksiyonu; harici ses dosyası olmadan sentezlenen motor devri, BOV, egzoz patlaması, vites düşürme rev-match, köprü derzi ve Doppler yakın geçiş sesi.
- **Otomatik Kayıt & Rekorlar:** `localStorage` (`pixel_drag_racer_save_v1`) üzerinden gecikmesiz/güvenli otomatik kayıt, 2. El Parça stok kalıcılığı ve `REKORLAR` penceresi.

## Kontroller

| Eylem | Klavye Tuşları | Ekran Kontrolü |
| --- | --- | --- |
| Gaz | `W` veya `↑` (Basılı tut) | `GAZ` pedalı |
| Fren / Şerit (Otoban) | `S` veya `↓` | `FREN` / Şerit kontrolü |
| Vites Yükselt | `E` veya `→` | `VİTES +` butonu |
| Vites Düşür | `Q` veya `←` | `VİTES -` butonu |
| Nitro (NOS) | `Boşluk (Space)` (Basılı tut) | `NOS` butonu |
| Selektör / Roll Yarış (Otoban) | `F` | `SELEKTÖR` butonu |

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
