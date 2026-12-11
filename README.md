# Piksel Drag Yarışçısı (Pixel Drag Racer) — v1.8.0

**Pixel Car Racer** ve **Gran Turismo 7** esintili, tarayıcı ve Android APK tabanlı 2D drag yarışı, otoyol sürüşü ve araç modifiye oyunu. Vite, React 19, TypeScript, Tailwind CSS v4, HTML5 2D Canvas, Web Audio API ve Capacitor ile geliştirilmiştir; **GitHub Pages** ve **Android APK** üzerinde doğrudan çalışır.

## Android APK İndir & Kur

Doğrudan telefonuna kurup oynamak için **`v1.8.0`** Android APK dosyasını GitHub Releases üzerinden indirebilirsin (debug imzalıdır; cihazında daha önce imzası farklı bir sürüm (`v1.4` vb.) kuruluysa güncelleme öncesi eski uygulamayı kaldırman gerekebilir):

- **Android APK İndir (`v1.8.0`):** https://github.com/salihkrhans/pixel-drag-racer/releases/download/v1.8.0/PixelDragRacer-v1.8.0.apk
- **Tüm Sürümler & Alternatif İndirme Sayfası:** https://github.com/salihkrhans/pixel-drag-racer/releases
- **Kurulum:** APK dosyasını indir, Android cihazında *"Bilinmeyen kaynaklardan uygulama yükleme"* iznini ver ve kur. (Tam ekran yatay modda açılır; LAN/Hotspot çok oyunculu için sağ alttaki `LAN / HOTSPOT` butonundan veya `MENÜ → LAN / HOTSPOT` bölümünden PC sunucu IP'sini gir.)

## v1.8.0 Yenilikleri

- **Android WebView Cleartext & Ağ Güvenliği:** `network_security_config.xml`, `AndroidManifest.xml` (`android:networkSecurityConfig`) ve `capacitor.config.ts` (`androidScheme: 'http'`, `cleartext: true`) yapılandırmasıyla APK'dan yerel LAN/Hotspot (`ws://` ve `http://`) bağlantıları güvence altına alındı.
- **LAN Sunucu PNA / CORS & `/ws/` Yükseltme Düzeltmesi:** `server/lanServer.mjs` üzerine `Access-Control-Allow-Private-Network: true`, `Access-Control-Allow-Headers: Content-Type` başlıkları ve `/ws/` yol desteği eklendi.
- **Rakip Araç Çökme Koruması (`sanitizeLanCar`):** `LanRoomClient.ts` içinde eksik rakip araç verisine (`car.engine` / `redlineRpm`) karşı varsayılan doğrulama koruması, `8000ms` bağlantı zaman aşımı, `isConnectedTo()` hedef kontrolü ve kapalı soket uyarısı eklendi.
- **Oda Kurucu & Lobi Ergonomisi:** `roomManager.mjs` içinde kurucunun kendi odasına tekrar katılması (`ALREADY_IN_ROOM`) engellendi; `LanLobbyModal.tsx` içinde adres değiştirilince otomatik yeniden bağlanma ve `Enter` tuşu desteği eklendi.
- **Canlı Android Emülatör Doğrulaması:** PC ↔ Android APK eş zamanlı `ODA OLUŞTUR` ve `KATIL` akışı gerçek Android 14 emülatöründe test edildi.

## Öne Çıkan Özellikler (`v1.7.0`)

- **LAN / Hotspot Adres Düzeltmesi & HTTPS Koruması:** `SUNUCU ADRESİ (IP:PORT)` girişi artık `172.20.10.5:3001`, boşluklu/tırnaklı kopyalamalar ve `http(s)`/`ws(s)` adreslerini temiz şekilde doğrular; oyun **HTTPS** bir sayfadan açılıp yerel `ws://` sunucusu girildiğinde yanıltıcı `"Geçersiz sunucu adresi."` hatası yerine tek tıkla yerel `http://<IP>:3001` sunucusuna geçiş bağlantısı sunar.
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

## LAN / Hotspot 1v1 Drag Modu (PC ↔ APK ve APK ↔ APK)

1. Ana makinede (PC üzerinde) `npm run host:build` (veya zaten build aldıysan `npm run host`) komutunu çalıştır; terminalde aktif yerel IP (`ör. 172.20.10.5:3001` veya `192.168.x.x:3001`) ve **QR Kod** görünür.
2. Tüm cihazlar **aynı Wi-Fi ağına** veya aynı **Telefon Hotspot'una** bağlı olmalıdır.
3. **PC Tarayıcı ↔ Android APK:**
   - **PC:** Doğrudan `http://127.0.0.1:3001` (veya `http://<PC-IP>:3001`) adresini aç; `LAN / HOTSPOT` ekranında `<PC-IP>:3001` ile **`BAĞLAN`** de. *(Not: HTTPS GitHub Pages üzerinden yerel `ws://` sunucuya tarayıcı güvenlik gereği bağlanılamaz; PC ve mobil tarayıcı için HTTP adresini kullan.)*
   - **Android APK:** `MENÜ → LAN / HOTSPOT` veya sağ alt `LAN / HOTSPOT` butonundan `<PC-IP>:3001` adresini girip **`BAĞLAN`** de (veya mobil tarayıcıdan QR kodu okut).
4. **APK ↔ APK (İki Telefon Aynı Ağda):**
   - Her iki telefondaki `Pixel Drag Racer v1.7.0` APK'sından **`LAN / HOTSPOT`** menüsünü açıp aynı sunucu adresini (`<PC-IP>:3001`) gir ve **`BAĞLAN`** butonuna dokun.
5. Bir oyuncu **`ODA OLUŞTUR`** diyerek 4 haneli oda kodunu alır, ikinci oyuncu **`KATIL`** ile bu kodu girer. İki taraf da **`ÇİZGİYE GEÇ (STAGE)`** dediğinde kalkış ışıkları senkronize başlar.

## GitHub Pages Üzerinde Yayınlama

Proje `vite.config.ts` içinde `base: './'` ayarı ve `.github/workflows/deploy.yml` iş akışı ile otomatik yayına hazırdır:

1. Bu depoyu GitHub üzerinde bir repoya gönder (`main` dalına `git push`).
2. GitHub repo sayfasında **Settings → Pages** bölümüne git.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** olarak ayarla.
4. `main` dalına yapılan her gönderimde (veya **Actions → Deploy to GitHub Pages → Run workflow** ile manuel tetiklemede) proje otomatik olarak derlenip canlıya alınacaktır.
