# SULU - Mağaza Yayınlama Rehberi

Bu klasörde mağaza başvurusu için hazırlanan tüm metinler ve görseller bulunur.

## Hazır paket
- Yükleme dosyası: `dist/sulu-2.3.1.zip` (depo dışında tutulur, GitHub Releases'e eklenir)
- Sürüm: `2.3.1`
- Paket içeriği: `manifest.json`, `shared.js`, `background.js`, `offscreen.html`, `offscreen.js`, `popup.html`, `popup.css`, `popup.js`, `icons/`, `_locales/tr/messages.json`
- Dil: `tr` (paket Türkçe yerelleştirilmiş olduğu için Partner Center'da listeleme dili olarak Türkçe görünür)

## Mağaza görselleri
| Görsel | Boyut | Dosya |
| --- | --- | --- |
| Logo | 300x300 | `store/logo-300.png` |
| Ekran görüntüsü 1 - Ana ekran | 1280x800 | `store/screenshots/01-ana-ekran.png` |
| Ekran görüntüsü 2 - Dil arama | 1280x800 | `store/screenshots/02-dil-arama.png` |
| Ekran görüntüsü 3 - Okuma durumu | 1280x800 | `store/screenshots/03-okuma.png` |
| Küçük tanıtım kartı | 440x280 | `store/promo/small-tile-440x280.png` |
| Büyük tanıtım kartı | 1400x560 | `store/promo/large-tile-1400x560.png` |

## Gizlilik ve izin beyanları

### Tek amaç (Single Purpose)
SULU, kullanıcının seçtiği veya yazdığı metni istediği dile çevirmek ve bu çeviriyi kullanıcının seçtiği sesle sesli okumak için tasarlanmış tek amaçlı bir çeviri ve metin okuma eklentisidir.

### İzin gerekçeleri
- `contextMenus`: Sağ tık menüsüne "Seçili metni çevir ve oku" ve "Okumayı durdur" seçeneklerini eklemek için. Başka amaçla kullanılmaz.
- `activeTab`: Yalnızca kullanıcının işlemiyle (sağ tık, kısayol veya panel düğmesi) etkin sekmedeki seçili metne erişmek için. Tüm sayfalarda arka planda çalışmaz.
- `scripting`: Etkin sekmedeki seçili metni okumak, sayfada kısa bildirim göstermek ve offscreen desteği olmayan tarayıcılarda yedek seslendirmeyi etkin sekmede çalıştırmak için.
- `storage`: Dil, ses, okuma hızı, ses seviyesi ve açık/kapalı tercihlerini cihazda saklamak için.
- `offscreen`: Seslendirmeyi gizli bir belgede sürdürerek eklenti paneli kapandıktan sonra da okumanın devam etmesini sağlamak için.
- `https://translate.googleapis.com/*` ve `https://translate.google.com/*`: Çevrilecek metni Google Çeviri uç noktasına göndermek ve çevrilmiş metni almak için. Başka hiçbir ana bilgisayara erişilmez.

### Uzak kod (Remote code)
**Hayır, uzak kod kullanmıyorum.** Tüm JavaScript dosyaları pakete dahildir. Ağ istekleri yalnızca çeviri metnini almak için veri amaçlıdır; uzaktan kod indirilmez veya çalıştırılmaz.

### Veri kullanımı (Data usage)
- Toplanan/iletilen veri kategorisi: **Web sitesi içeriği (Website content)** — yalnızca kullanıcının çevirmek için seçtiği veya yazdığı metin, çeviri için Google Çeviri servisine iletilir.
- Bu veri geliştiriciye ait hiçbir sunucuya gitmez, geliştirici tarafından saklanmaz, satılmaz, reklam/analitik/profilleme için kullanılmaz.
- Ayarlar yalnızca cihazda yerel olarak saklanır.
- Sertifikalar:
  - Kullanıcı verilerini onaylanmış kullanım durumları dışında üçüncü taraflara satmıyorum/aktarmıyorum.
  - Kullanıcı verilerini eklentinin tek amacıyla ilgisiz amaçlarla kullanmıyorum/aktarmıyorum.
  - Kullanıcı verilerini kredi değerliliği veya kredi verme amacıyla kullanmıyorum/aktarmıyorum.

### Gizlilik politikası URL'si
`https://merone1.github.io/SULU/privacy.html`

### İnceleme notları (Notes for certification)
- Eklenti arayüzü Türkçedir. Giriş veya test hesabı gerekmez.
- Test: Herhangi bir web sayfasında metin seçin → sağ tık → "Seçili metni çevir ve oku". Metin çevrilir ve sistemde yüklü sesle okunur (ses donanımı/ses paketi gerektirebilir). Kısayollar: `Ctrl+Shift+Y` çevir ve oku, `Ctrl+Shift+U` durdur.
- Panel: Araç çubuğundaki SULU simgesine tıklayın; metin yazıp "Çevir ve Oku" düğmesine basın veya "Seçili metni al" ile sayfadaki seçimi çekin.
- Çeviri, herkese açık Google Çeviri uç noktaları üzerinden yapılır; internet bağlantısı gerekir. Yoğunluk (429) durumunda eklenti otomatik yeniden dener ve yedek sunucuya geçer.
- Seslendirme offscreen belgesinde çalışır; panel kapansa bile okuma sürer. Ses listesi işletim sisteminde yüklü TTS seslerine bağlıdır.
- İzinler yalnızca gerekli olanlardır: `contextMenus`, `activeTab`, `scripting`, `storage`, `offscreen` ve yalnızca Google Çeviri ana bilgisayarları.

---

# 1) Microsoft Edge Add-ons (Ücretsiz)

1. https://partner.microsoft.com/dashboard/microsoftedge/public/login adresine Microsoft hesabınızla (veya GitHub hesabınızla) giriş yapın. Hesabınız yoksa **Microsoft Edge programına kaydolun** (ücretsiz, bireysel hesap yeterli).
2. Partner Center'da **Create new extension** / **Yeni uzantı oluştur** düğmesine basın.
3. **Paket yükleme:** `dist/sulu-2.3.1.zip` dosyasını sürükleyip bırakın veya seçin. Doğrulama hatası olmamalı.
4. **Availability (Kullanılabilirlik):** Visibility = **Public**, Markets = **All markets** (varsayılan). Kaydet ve devam et.
5. **Properties (Özellikler):**
   - Category: **Productivity / Verimlilik**
   - Website: `https://github.com/merONE1/SULU`
   - Support contact: `https://github.com/merONE1/SULU/issues`
   - Mature content: işaretsiz
6. **Privacy (Gizlilik):** Yukarıdaki "Tek amaç", "İzin gerekçeleri", "Uzak kod: Hayır", "Veri kullanımı" ve "Gizlilik politikası URL'si" metinlerini ilgili alanlara yapıştırın.
7. **Store listings (Mağaza listelemesi):** Türkçe (tr) satırında **Edit details**:
   - Extension name: `SULU`
   - Description: `store/listing-tr.md` içindeki "Ayrıntılı açıklama" (250–10.000 karakter)
   - Extension logo: `store/logo-300.png` (300x300)
   - Screenshots: `store/screenshots/01-ana-ekran.png`, `02-dil-arama.png`, `03-okuma.png` (1280x800)
   - Small promotional tile: `store/promo/small-tile-440x280.png`
   - Large promotional tile: `store/promo/large-tile-1400x560.png`
   - Search terms: `çeviri`, `sesli okuma`, `metin çevir`, `text to speech`, `çevir ve oku`, `dil çeviri`, `okuma`
8. **Submit your extension:** İnceleme notlarını yapıştırın ve **Publish** düğmesine basın.
9. İnceleme genellikle birkaç iş günü sürer (en fazla 7 iş günü). Onaylanınca eklenti Microsoft Edge Add-ons mağazasında yayınlanır.

# 2) Chrome Web Store (Tek seferlik 5 USD geliştirici ücreti)

1. https://chrome.google.com/webstore/devconsole adresine Google hesabınızla giriş yapın ve geliştirici olarak kaydolun (tek seferlik 5 USD ücret).
2. **New item** → `dist/sulu-2.3.1.zip` dosyasını yükleyin.
3. **Store listing:** Dil olarak Türkçe seçin (veya varsayılan İngilizce ise `store/listing-en.md` kullanın); açıklama, kategori (Productivity), logo ve ekran görüntülerini yükleyin.
4. **Privacy practices:**
   - Single purpose: yukarıdaki "Tek amaç" metni.
   - Permission justifications: yukarıdaki izin gerekçeleri.
   - Remote code: **No, I am not using remote code**.
   - Data usage: **Website content** işaretlenir; diğer kategoriler boş bırakılır. Sertifikalar onaylanır.
   - Privacy policy URL: `https://merone1.github.io/SULU/privacy.html`
5. **Submit for review.** İnceleme birkaç saatten birkaç güne sürebilir.

## Notlar
- Mağaza başvuruları sizin Microsoft/Google hesabınızla ve iki adımlı doğrulamanızla yapılmalıdır; hesap girişi ve son **Publish / Submit** adımı sizin tarafınızdan tamamlanır. Paket, metinler, görseller ve URL'ler hazırdır.
- Gizlilik politikası GitHub Pages üzerinde yayınlanır: `https://merone1.github.io/SULU/privacy.html`
- Yeni sürüm çıkarmak için: `manifest.json` içindeki `version` değerini artırın, yeni ZIP üretin ve Partner Center / Chrome Developer Dashboard'da yeni paket olarak yükleyin.
