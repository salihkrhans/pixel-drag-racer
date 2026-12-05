# Piksel Drag Yarışçısı (Pixel Drag Racer)

**Pixel Car Racer** esintili, tarayıcı tabanlı, 16-bit/32-bit piksel sanatlı 2D drag yarışı ve araç modifiye oyunu. Vite, React, TypeScript, Tailwind CSS ve HTML5 2D Canvas ile geliştirilmiştir ve doğrudan **GitHub Pages** üzerinde çalışacak şekilde yapılandırılmıştır.

## Öne Çıkan Özellikler

- **Keskin Piksel Sanat Motoru (`480×270`):** Tüm sahnelerde `imageSmoothingEnabled = false` ve `image-rendering: pixelated` kuralları ile her ekran çözünürlüğünde jilet gibi net piksel görünümü.
- **Garaj & Görünüm Özelleştirme:**
  - 6 farklı otomotiv boya rengi (`Şampanya Beyazı`, `Gece Moru`, `Körfez Mavisi`, `Milano Kırmızısı`, `Güneş Sarısı`, `Füme Gri`), gerçek zamanlı süspansiyon yüksekliği ayarı, 3 farklı jant tasarımı ve karbon arka kanat seçeneği.
  - **Özel Piksel Kaplama Editörü:** Yakınlaştırılmış piksel ızgarası, `1x1` / `2x2` fırça ve silgi araçları, 12 renkli palet ve 3 tek tıkla hazır şablon (`Yarış Şeritleri`, `Sokak Alevleri`, `Kapı Numarası (#86)`). Kaplamalar yalnızca gövde panellerine kırpılır; camlar, farlar ve tekerlekler bozulmaz.
  - **Çoklu Araç Garajı & İsim Değiştirme:** Pembe kağıtla kazanılan araçlar arasında geçiş yapabilir, her araca özel Türkçe takma ad verebilir ve her birini ayrı ayrı modifiye edebilirsin.
- **Performans Parça Mağazası & Dinamik Sınıf Sistemi (`D` → `R2`):**
  - 6 kategori: **Motor & ECU**, **Aşırı Besleme (Turbo)**, **Egzoz Sistemi**, **Lastikler**, **Ağırlık Azaltma** ve **Nitro (NOS)**.
  - Takılan parçalar araç üzerinde görsel olarak belirir (ön tampon intercooler, büyük titanyum düz boru egzoz, karbon kaput & GT kanat) ve sınıf derecesini (`D 120` → `R2 800+`) anlık günceller.
- **Şanzıman Ayarı & Etkileşimli Dinamometre (Dyno):**
  - `1. Vites`–`6. Vites` ve `Son Dişli (Final Drive)` sürgüleri ile canlı **Vites – Hız Grafiği**.
  - Dönen çelik dinamometre tamburları üzerinde 3 saniyelik canlı **Dyno Testi**, redline egzoz alevi ve gerçek zamanlı **Beygir (BG) & Tork (Nm) Eğrisi**.
- **Gerçekçi Drag Fizik Motoru, Hava Durumu & Çoklu Mesafe:**
  - 12 noktalı tork eğrisi, aerodinamik sürüklenme, lastik sıcaklığı (`30°C` başlangıç, ideal tutuş penceresi), patinaj, vites gecikmesi, turbo `PSI` basıncı ve mavi alevli `NOS` enjeksiyonu.
  - **3 Yarış Mesafesi:** `1/4 MİL (402m)`, `1/2 MİL (804m)` ve `1 MİL (1609m)`.
  - **3 Pist Koşulu:** `Gündüz (Kuru)`, `Gece (Kuru)` (far huzmeleri & stadyum ışıkları) ve `Yağmurlu Gece (Islak)` (piksel yağmur, su sıçraması ve `%78` ıslak zemin tutuşu).
- **Kariyer Patronları (Boss Savaşları) & Pembe Kağıt Ödülleri:**
  - 4 aşamalı sokak patronu (**Kaan "Tork" Yılmaz**, **Selin "Apex" Kaya**, **Burak "Büyük Turbo" Demir**, **Emre "Gece İmparatoru" Arslan**). Burak ve Emre’yi yenerek **1995 Supra RZ** ve **1999 Skyline GT-R** araçlarını kalıcı olarak garajına ekleyebilirsin.
- **Prosedürel Web Audio Ses Motoru:** Harici ses dosyasına ihtiyaç duymadan motor devri (RPM) sentezi, devir kesici, turbo BOV çuf sesi, egzoz patlamaları, lastik ciyaklaması, NOS tıslaması ve kalkış ağacı bip sesleri.
- **Otomatik Kayıt & Rekorlar:** Tüm ilerleme otomatik olarak tarayıcı `localStorage` (`pixel_drag_racer_save_v1`) içine kaydedilir; üst menüdeki `REKORLAR` ve `Kayıt Sıfırla` butonlarıyla yönetilebilir.

## Kontroller

| Eylem | Klavye Tuşları | Ekran Kontrolü |
| --- | --- | --- |
| Gaz | `W` veya `↑` (Basılı tut) | `GAZ` pedalı |
| Fren | `S` veya `↓` (Basılı tut) | `FREN` pedalı |
| Vites Yükselt | `E` veya `→` | `VİTES +` butonu |
| Vites Düşür | `Q` veya `←` | `VİTES -` butonu |
| Nitro (NOS) | `Boşluk (Space)` (Basılı tut) | `NOS` butonu |

> **İpucu (Lastik Isıtma):** Aşama 1'de `GAZ + FREN` tuşlarına aynı anda basılı tutarak lastiklerini ideal sıcaklık penceresine ısıt, ardından `ÇİZGİYE GEÇ (STAGE)` butonuna bas.

## Yerel Kurulum ve Çalıştırma

Node.js (v18+ veya v20 LTS) kurulu olmalıdır.

```bash
# 1. Bağımlılıkları yükle
npm install

# 2. Geliştirme sunucusunu başlat
npm run dev

# 3. Üretim (production) derlemesini al
npm run build
```

## GitHub Pages Üzerinde Yayınlama

Proje `vite.config.ts` içinde `base: './'` ayarı ve `.github/workflows/deploy.yml` iş akışı ile otomatik yayına hazırdır:

1. Bu depoyu GitHub üzerinde bir repoya gönder (`main` dalına `git push`).
2. GitHub repo sayfasında **Settings → Pages** bölümüne git.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** olarak ayarla.
4. `main` dalına yapılan her gönderimde (veya **Actions → Deploy to GitHub Pages → Run workflow** ile manuel tetiklemede) proje otomatik olarak derlenip canlıya alınacaktır.
