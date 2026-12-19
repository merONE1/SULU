# SULU - Çevir ve Oku

Seçili metni istediğiniz dile çeviren ve sesli okuyan tarayıcı eklentisi (Edge / Chrome).

> Depo: https://github.com/merONE1/SULU  
> Gizlilik politikası: https://merone1.github.io/SULU/privacy.html  
> İndirilebilir paket: https://github.com/merONE1/SULU/releases/latest

## Özellikler

- **Sağ tık menüsü:** Sayfada seçtiğiniz metni çevirir ve okur.
- **Popup arayüz:** Eklenti simgesine tıklayınca açılan panelden:
  - Aç/kapat anahtarı (eklenti istenildiğinde kapatılabilir)
  - Ses seviyesi (ortadaki döner tekerlek)
  - Ses seçimi (sistemde yüklü sesler)
  - **Aranabilir dil seçimi:** Kaynak ve hedef dil için arama ikonlu açılır liste; yazarak dil arayabilirsiniz (Türkçe/İngilizce adlar ve dil kodlarıyla)
  - Okuma hızı ayarı
  - Metin girip çevirme ve okutma
- **Kararlı seslendirme:** Okuma, gizli (offscreen) belge üzerinden yapılır; popup kapansa bile okuma sürer.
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

## Kararlılık Önlemleri

- **Zaman aşımı:** Çeviri istekleri 12 saniyede zaman aşımına uğrar; tüm çeviri işlemi en fazla 45 saniye sürer, takılı kalmaz.
- **Yeniden deneme:** 429 / 5xx ve ağ hatalarında artan beklemeyle 3 deneme; `Retry-After` (saniye veya tarih) desteği; bekleme en fazla 8 saniye.
- **Yedek sunucu:** İlk uç nokta yeniden denemelere rağmen yanıt vermezse `translate.google.com` üzerinden tekrar denenir. Kalıcı hatalar (ör. 400) gereksiz yere tekrarlanmaz.
- **Önbellek:** Aynı metin + dil çifti 30 dakika boyunca tekrar istek atmadan döner; bellek kullanımı için en fazla 100 kayıt tutulur (LRU).
- **Eşzamanlı istek birleştirme:** Aynı çeviri aynı anda istenirse tek istek yapılır.
- **Metin sınırı:** En fazla 5000 karakter çevrilir, en fazla 20000 karakter okunur; yanıt gövdesi 1 MB ile sınırlıdır.
- **Parçalı okuma:** Uzun çeviriler cümle sınırlarına yakın küçük parçalara bölünerek sırayla okunur; her parçanın ayrı zaman aşımı vardır.
- **Okuma kimliği ve iptal:** Her okumaya kimlik verilir; durdurma veya yeni okuma eski oturumları güvenle iptal eder, eski bitiş mesajları yeni okumayı etkilemez. Eklenti kapatılınca bekleyen çeviri ve okumalar iptal edilir.
- **Ayar doğrulama:** Kayıtlı ve mesajla gelen ayarlar (dil kodu, hız, ses seviyesi, ses adı) her kullanımda doğrulanır; geçersiz değerler güvenli varsayılana döner. Ayarlar yalnızca cihazda yerel olarak saklanır.
- **Hata görünürlüğü:** Sayfada bildirim gösterilemeyen durumlarda eklenti simgesinde rozet çıkar.

## Notlar

- Çeviri için `https://translate.googleapis.com` (yedek: `https://translate.google.com`) uç noktası kullanılır (internet bağlantısı gerekir).
- Çok sık çeviri yapıldığında servis **429 (çok yoğun)** dönebilir. Eklenti otomatik yeniden dener ve sonuçları önbelleğe alır; yine olursa birkaç saniye bekleyip tekrar deneyin.
- Sesler, işletim sisteminizde ve tarayıcınızda yüklü TTS seslerine bağlıdır.
- Ses listesindeki "Kadın / Erkek" etiketi ses adına göre tahmini gösterilir.
- Offscreen API desteklenmeyen çok eski tarayıcılarda okuma aktif sekmeye enjekte edilerek yapılır.

## Mağaza Yayını

- Yükleme paketi: `dist/sulu-2.3.1.zip` (GitHub Releases'e eklenir; depo geçmişinde tutulmaz)
- Otomatik testler: `node tests/self-test.js` (ayar/metin doğrulama, çeviri yeniden deneme ve önbellek, okuma yarış durumları)
- Mağaza metinleri, izin gerekçeleri, gizlilik beyanları ve adım adım yayınlama rehberi: [`store/SUBMISSION.md`](store/SUBMISSION.md)
- Hazır görseller: `store/screenshots/` (1280x800), `store/promo/` (440x280 ve 1400x560), `store/logo-300.png`
- Gizlilik politikası: [`PRIVACY.md`](PRIVACY.md) ve GitHub Pages sürümü (`docs/privacy.html`)
- Paket dili `tr` olarak tanımlıdır (`_locales/tr/messages.json`), böylece mağazalarda Türkçe listeleme dili algılanır.

## Dosya Yapısı

```text
.
├── manifest.json          # Eklenti yapılandırması (tarayıcı için gerekli)
├── shared.js              # Ortak sabitler, ayar/metin doğrulama, ses parçalama
├── background.js          # Arka plan (menü, çeviri, okuma yönetimi)
├── offscreen.html         # Gizli seslendirme belgesi
├── offscreen.js           # Seslendirme motoru
├── popup.html             # Popup arayüzü
├── popup.css              # Popup stili
├── popup.js               # Popup mantığı
├── tests/self-test.js     # Node tabanlı güvenlik ve kararlılık testleri
├── icons/                 # Eklenti simgeleri
├── _locales/tr/           # Eklenti adı ve kısa açıklaması (Türkçe)
├── docs/                  # GitHub Pages (gizlilik politikası + tanıtım sayfası)
├── store/                 # Mağaza görselleri, listeleme metinleri ve yayın rehberi
├── PRIVACY.md             # Gizlilik politikası
└── LICENSE
```

## Lisans

MIT
