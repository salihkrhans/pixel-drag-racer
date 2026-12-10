# Piksel Drag Yarışçısı (Pixel Drag Racer) — v1.6.0

**Pixel Car Racer** ve **Gran Turismo 7** esintili, tarayıcı ve Android APK tabanlı 2D drag yarışı, otoyol sürüşü ve araç modifiye oyunu. Vite, React 19, TypeScript, Tailwind CSS v4, HTML5 2D Canvas, Web Audio API ve Capacitor ile geliştirilmiştir; **GitHub Pages** ve **Android APK** üzerinde doğrudan çalışır.

## Android APK İndir & Kur

Doğrudan telefonuna kurup oynamak için **`v1.6.0`** Android APK dosyasını GitHub Releases üzerinden indirebilirsin (debug imzalıdır; cihazında daha önce imzası farklı bir sürüm (`v1.4` vb.) kuruluysa güncelleme öncesi eski uygulamayı kaldırman gerekebilir):

- **Android APK İndir (`v1.6.0`):** https://github.com/salihkrhans/pixel-drag-racer/releases/download/v1.6.0/PixelDragRacer-v1.6.0.apk
- **Tüm Sürümler & Alternatif İndirme Sayfası:** https://github.com/salihkrhans/pixel-drag-racer/releases
- **Kurulum:** APK dosyasını indir, Android cihazında *"Bilinmeyen kaynaklardan uygulama yükleme"* iznini ver ve kur. (Tam ekran yatay modda açılır; LAN/Hotspot çok oyunculu için sağ alttaki `LAN / HOTSPOT` butonundan veya `MENÜ → LAN / HOTSPOT` bölümünden PC sunucu IP'sini gir.)

## Öne Çıkan Özellikler (`v1.6.0`)

- **Mobil Yatay (`landscape-sm`) Galeri & Performans Atölyesi Düzeni:** Kısa yatay ekranlarda (`740×360`, `844×390`, `932×430`) **Galeri** (`SIFIR ARAÇLAR` ve `İKİNCİ EL & PROJE PAZARI`) yan yana vitrin + kesintisiz araç sahnesi, kaydırmasız `TAKASLA`/`SATIN AL` paneli ve kenar taşmasız alt araç şeridiyle yenilendi; **Performans Atölyesi** (`SPOR`–`ULTİMATE` ve `2. EL PARÇA`) kompakt 3 sütunlu parça kartları ve anında erişilebilir `SATIN AL & TAK` butonuyla düzenlenirken masaüstünde (`1280×720+`) 4 sütunlu düzen korundu.

- **HD Piksel Sanat Motoru (`1280×720` Sahneler & `960×324` Araç Sprite'ları):** Dinamik metalik boya/maskeleme, atölye–pist–otoban tekerlek/jant/kaliper eşitliği, genişletilmiş LRU önbellekli (`48`) tint motoru, 20 araç için tek tek kalibre edilmiş far/stop ve havada süzülen ince sis huzmesi, WebP arka planlar ve prosedürel vektör yedek çizimi.
- **5 Ana Ekran & Sadeleştirilmiş Navigasyon:**
  - **Garaj & GT7 Performans Atölyesi:** Koyu fırçalanmış titanyum temalı `SPOR`, `KULÜP SPOR`, `YARI YARIŞ`, `YARIŞ`, `EKSTREM`, `ULTİMATE` sekmeleri, gerçekçi `.webp` stüdyo parça görselleri, sağ panelde anlık `PP / BG / Nm / kg / RPM` önizlemesi, **2. El Parça Mağazası** (indirimli dönen stok, `ÇIKMA` / `AZ KULLANILMIŞ` / `REVİZYONLU` kondisyonları, `REVİZYON YAP`, `PARÇAYI SAT`), `GT AUTO (GÖRSEL)` (boya, jant, süspansiyon yüksekliği, `320×108` Piksel Kaplama Editörü) ve çoklu araç yönetimi.
  - **Galeri (Sıfır & 2. El):** JDM / EU / US bölgelerinden **17 sıfır araç**, 3 yarışta bir yenilenen dinamik **2. El & Proje Pazarı**, araç satış ve takas (`%65` taban + `%50` takılı parça değeri).
  - **Drag Pisti:** **Serbest Yarış**, **Kariyer Patronları** (pembe kağıt ile kalıcı araç ödülleri), **3 Turlu Turnuva** ve **LAN / Hotspot 1v1**; `1/4 Mil (402m)`, `1/2 Mil (804m)`, `1 Mil (1609m)` mesafeleri ve `Gündüz (Kuru)`, `Gece (Kuru)`, `Yağmurlu Gece (Islak)` koşulları.
  - **Otoban (`OTOBAN`):** 3 şeride ayrılmış 14 gerçek HD trafik aracı, Y-sıralaması, sinyalli şerit değişimi, fren stop tepkisi, `SELEKTÖR (F)` ile öndeki yavaş araçtan yol isteme, ağırlık transferi (squat/dive), `HAVA KORİDORU` (slipstream), ileri görüş kamerası, yakın geçiş komboları, köprü derzleri ve `400m` **Rolling Sprint** kapışmaları.
  - **Mühendislik (`MÜHENDİSLİK`):** Kademeli **ECU Yazılımı** (`BG` artışı ve gaza göre yoğunlaşan `siyah duman` egzoz efekti), 6 ileri vites ve son dişli (`Final Drive`) oranları, canlı vites-hız grafiği, 3 saniyelik dinamometre testi ve gerçek zamanlı **BG / Tork (Nm)** eğrisi.
- **Hızlı Erişim & Mobil Uyum (`100dvh`):** Sağ alt aksiyon grubunda `[• LAN / HOTSPOT] [OTOBAN] [• PİSTE ÇIK →]`, üst `MENÜ` içinde `LAN / HOTSPOT`, `GARAJ`, `KONTROLLER`, `REKORLAR` ve dokunmatik cihazlar için tam ekran kenar kontrolleri.
- **Gerçekçi 60 Hz Fizik & Prosedürel Web Audio Motoru:** 12 noktalı tork enterpolasyonu, lastik sıcaklığı ve patinaj modeli, turbo `PSI`, `NOS` enjeksiyonu; harici ses dosyası olmadan sentezlenen motor devri, BOV, egzoz patlaması, vites düşürme rev-match, köprü derzi ve Doppler yakın geçiş sesi.
- **Otomatik Kayıt & Rekorlar:** `localStorage` (`pixel_drag_racer_save_v1`) üzerinden gecikmesiz/güvenli otomatik kayıt (`250ms` debounce + `pagehide`/`beforeunload` kaydı), 2. El Parça stok kalıcılığı ve `REKORLAR` penceresi.

## Kontroller

| Eylem | Klavye Tuşları | Ekran Kontrolü |
| --- | --- | --- |
| Gaz | `W` veya `↑` (Pist) · `D` veya `→` (Otoban) | `GAZ` pedalı |
| Fren | `S` veya `↓` (Pist) · `A` veya `←` (Otoban) | `FREN` pedalı |
| Şerit Değiştir (Otoban) | `W / ↑` (Sol) · `S / ↓` (Sağ) | `▲ SOL` / `▼ SAĞ` |
| Vites Yükselt / Düşür | `E` (Vites +) · `Q` (Vites -) | `V+` / `V-` |
| Nitro (NOS) | `Boşluk (Space)` (Basılı tut) | `NOS` butonu |
| Selektör / Roll Yarış (Otoban) | `F` | `SELEKTÖR` butonu |

> **İpucu (Lastik Isıtma):** Drag pistinde burnout aşamasında `GAZ + FREN` tuşlarına birlikte basılı tutarak lastiklerini ideal sıcaklık penceresine ısıt, ardından `ÇİZGİYE GEÇ (STAGE)` butonuna bas.

## Yerel Kurulum, Test, Derleme ve Android APK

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

# 6. Android APK Derlemesi (Java JDK + Android SDK kurulu makinede)
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease   # (veya imzasız test için: ./gradlew assembleDebug)
```

## LAN / Hotspot 1v1 Drag Modu (İnternetsiz Yerel Ağ)

1. PC üzerinde `npm run host:build` (veya zaten build aldıysan `npm run host`) komutunu çalıştır.
2. Terminalde görünen **LAN IP** adresini ve **QR Kodu** paylaş (`http://<yerel-ip>:3001`).
3. Telefonlar aynı Wi-Fi veya Telefon Hotspot'una bağlıyken:
   - **Tarayıcıdan:** QR kodu okut veya `http://<yerel-ip>:3001` adresini aç.
   - **Android APK içinden:** `MENÜ → LAN / HOTSPOT` veya sağ alt `LAN / HOTSPOT` butonundan sunucu IP'sini (`<yerel-ip>:3001`) girip bağlan.
4. Bir oyuncu **ODA OLUŞTUR** diyerek 4 haneli kodu alır, diğer oyuncu **KATIL** ile odaya girer. Her iki taraf `ÇİZGİYE GEÇ (STAGE)` dediğinde kalkış ışıkları senkronize başlar.

## GitHub Pages Üzerinde Yayınlama

Proje `vite.config.ts` içinde `base: './'` ayarı ve `.github/workflows/deploy.yml` iş akışı ile otomatik yayına hazırdır:

1. Bu depoyu GitHub üzerinde bir repoya gönder (`main` dalına `git push`).
2. GitHub repo sayfasında **Settings → Pages** bölümüne git.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** olarak ayarla.
4. `main` dalına yapılan her gönderimde (veya **Actions → Deploy to GitHub Pages → Run workflow** ile manuel tetiklemede) proje otomatik olarak derlenip canlıya alınacaktır.
