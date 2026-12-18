# Manifest - Çevir ve Oku

Seçili metni istediğiniz dile çeviren ve sesli okuyan Manifest V3 tarayıcı eklentisi (Edge / Chrome).

## Özellikler

- **Sağ tık menüsü:** Sayfada seçtiğiniz metni çevirir ve okur.
- **Popup arayüz:** Eklenti simgesine tıklayınca açılan panelden:
  - Aç/kapat anahtarı (eklenti istenildiğinde kapatılabilir)
  - Ses seviyesi (ortadaki döner tekerlek)
  - Ses seçimi (sistemde yüklü sesler)
  - Kaynak / hedef dil seçimi
  - Okuma hızı ayarı
  - Metin girip çevirme ve okutma
- **Kısayollar:**
  - `Ctrl+Shift+Y`: Seçili metni çevir ve oku
  - `Ctrl+Shift+U`: Okumayı durdur
- **Ayarlar kaydedilir:** Seçtiğiniz ses, dil, hız ve ses seviyesi tarayıcıda saklanır.

## Kurulum (Geliştirici Modu)

1. Bu depoyu indirin veya klonlayın.
2. Edge için `edge://extensions` ya da Chrome için `chrome://extensions` sayfasını açın.
3. **Geliştirici modu**nu açın.
4. **Paketlenmemiş öğe yükle** / **Load unpacked** ile proje klasörünü seçin.
5. Bir sayfada metin seçip sağ tıklayın: **Seçili metni çevir ve oku**.

## Notlar

- Çeviri için `https://translate.googleapis.com` uç noktası kullanılır (internet bağlantısı gerekir).
- Çok sık çeviri yapıldığında servis **429 (çok yoğun)** dönebilir. Eklenti otomatik olarak birkaç kez yeniden dener ve sonuçları 30 dakika önbelleğe alır; yine olursa birkaç saniye bekleyip tekrar deneyin.
- Sesler, işletim sisteminizde ve tarayıcınızda yüklü TTS seslerine bağlıdır.
- Ses listesindeki "Kadın / Erkek" etiketi ses adına göre tahmini gösterilir.

## Dosya Yapısı

```text
.
├── manifest.json      # Eklenti yapılandırması (MV3)
├── background.js      # Arka plan (menü, çeviri, okuma)
├── popup.html         # Popup arayüzü
├── popup.css          # Popup stili
├── popup.js           # Popup mantığı
└── icons/             # Eklenti simgeleri
```

## Lisans

MIT
