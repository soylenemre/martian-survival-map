# MarsWalk Atlas – Takım Rehberi (Türkçe)

Bu rehber, projeyi **çalıştırmanız, anlamanız, gerçek NASA verisiyle çalışmanız ve jüriye sunmanız** için yazıldı. React/TypeScript bilmeniz gerekmiyor: proje düz HTML + JavaScript + Python.

> **Veri gerçek:** Projeyle gelen alan, Gale krateri / Mount Sharp "boxwork" bölgesinden **gerçek NASA verisidir** — HiRISE DTM `DTEEC_019698_1750_019988_1750_U01` (yükseklik) + eş-hizalı HiRISE ortofotosu (`ESP_019698_1750_RED_C_01_ORTHO`), TES termal atalet ve USGS SIM 3292 jeoloji haritası; durak fotoğrafları Curiosity'nin 2025 boxwork kampanyasından gerçek Navcam görüntüleri. Tam kaynak listesi, işleme komutları ve dürüst uyarılar: `docs/DATA_SOURCES.md`. (Sentetik demo arazisi gerekirse `tools/make_demo_grid.py` ile yeniden üretilebilir.)

---

## 1. Önce çalıştırın (5 dakika)

1. Zip'i açın.
2. `web/index.html` dosyasına çift tıklayın. Tarayıcıda açılır (internet gerekmez).
3. Denemeler:
   - Soldaki durakları açıp kapatın, rota ve karar (GO / CAUTION / NO-GO) anında değişir.
   - "Mission parameters" bölümünü açıp **EVA limit**'i 1 saate düşürün → NO-GO ve "dönüş payı negatif" uyarısı çıkar.
   - Sağ üstte **HUD mode** düğmesine basın, alttaki ▶ ile yürüyüşü oynatın.
   - **Elevation** katmanının opaklığını kısın: altından **optik görüntü** (ortofoto) katmanı çıkar.
   - **Uzay havası** denetimi açılışta canlı NOAA SWPC verisiyle kendini ayarlar (aşağıya bakın); internet yoksa "çevrimdışı" yazar.
   - `TR` düğmesi arayüzü Türkçe yapar.
   - Haritadaki bir durak işaretine tıklayın: açılır pencerede o bölgeden çekilmiş **gerçek Curiosity Navcam fotoğrafı** yüklenir.
   - **Mars** düğmesi artık **3B küre** açar: gerçek MOLA yükseklikleriyle kabartılmış WebGL küresi (Olympus Mons, Valles Marineris ve Hellas kabartısı seçilir). Küreye tıklayınca planetsentrik enlem/boylam okunur; adlandırılmış özellik etiketine tıklayınca görüş oraya uçar ve koordinat seçilir. **Kabartma ×** kaydırıcısı (0–60×, varsayılan 25×) görsel bir abartmadır — arazi şekli gerçek, abartma bir ölçü değil. WebGL yoksa eski düz harita açılır.
   - **3B arazi** düğmesi, yüklenen çalışma alanını döndürülebilir 3B ağ olarak gösterir: 2B haritanın kabartma dokusu araziye kaplanır, rota ve durak işaretleri 3B'de çizilir; **Kabartma ×** kaydırıcısı burada da dikey abartmayı ayarlar.

Testleri çalıştırmak için (Node.js ve Python 3 kurulu olmalı): `npm test`

---

## 2. Kod turu: hangi dosya ne yapar?

```
web/index.html        Sayfanın iskeleti (HTML)
web/css/style.css     Görünüm (renkler, yerleşim, HUD modu)
web/js/config.js      AYAR DOSYASI: varsayılan parametreler, NASA linkleri
web/js/planner.js     BEYİN: eğim, rota bulma, süre/doz hesabı (ekranla ilgisi yok)
web/js/app.js         ARAYÜZ: harita katmanları, düğmeler, sonuç paneli, grafik
web/js/globe.js       3B KÜRE: Mars'ı gerçek MOLA yükseklik dokusuyla kabartılmış WebGL küresi olarak çizer
web/js/terrain3d.js   3B ARAZİ: yüklenen grid'i kabartma dokusu kaplı, döndürülebilir 3B ağ olarak gösterir
web/data/grid.js      VERİ (gerçek): yükseklik, kaya, termal, mineral, optik ortofoto, duraklar
tools/make_demo_grid.py   Sentetik demo arazisini üretir (çevrimdışı geliştirme için)
tools/build_grid.py       Gerçek NASA rasterlarından grid.js üretir
tests/                    Otomatik testler
```

### Önce planner.js'i anlayın (en önemli dosya)

Fikir: haritayı bir **kareli kâğıt** gibi düşünün. Her kare (hücre) 10 m × 10 m. Her karenin bir yüksekliği var. Astronot karelerden karelere yürüyor.

| Fonksiyon | Ne yapar? |
|---|---|
| `computeSlope` | Her hücrenin eğimini (derece) hesaplar |
| `hillshade` | Güneş ışığı simülasyonu: araziye "kabartma" görüntüsü verir |
| `segmentTime` | İki hücre arasını yürümenin süresi (Tobler fonksiyonu: yokuş yukarı yavaş, hafif iniş en hızlı; yumuşak zeminde ceza) |
| `prepare` | Hangi hücreler **yasak**? (eğim > limit veya kayaya yakın) |
| `search` | **Dijkstra algoritması**: bir noktadan her yere en kısa süreleri bulur. `reverse=true` ile "her yerden eve dönüş süresi" bulunur |
| `planMission` | Seçilen duraklar için en iyi **ziyaret sırasını** bulur (tüm sıraları dener) |
| `analyzeRoute` | Rotayı adım adım gezip mesafe, süre, doz, **dönüş payı** hesaplar |
| `verdict` | GO / CAUTION / NO-GO kararı |

Bunlar sizin derslerinizdeki konular: **graf, Dijkstra, öncelik kuyruğu (heap), permütasyon/dal-sınır**. Jüri "algoritma ne?" diye sorarsa bunları rahatça anlatabilirsiniz.

**Dönüş payı fikri (projenin kalbi):** Rotanın her noktasında şunu hesaplıyoruz:
`pay = EVA süre sınırı − (şimdiye kadar geçen süre + buradan habitata yürüme süresi)`
Pay herhangi bir noktada negatifse, ekip o noktada geri dönse bile EVA süresine yetişemez → **NO-GO**.

### Sonra app.js: bilmeniz gereken JavaScript

Sıfırdan öğreniyorsanız bu listeyi sırayla çalışın (her biri ~30–60 dk, MDN "JavaScript Guide" veya javascript.info yeterli):

1. `const` / `let`, sayılar, metinler, `if`, `for`
2. Fonksiyonlar ve ok fonksiyonları: `x => x * 2`
3. Diziler (`push`, `map`, `filter`, `forEach`) ve nesneler `{ a: 1 }`
4. Şablon metinleri: `` `Merhaba ${isim}` ``
5. DOM: `document.querySelector`, `addEventListener('click', ...)`, `element.innerHTML`
6. `<canvas>` ile piksel çizimi (`putImageData`) – katmanlar bununla üretiliyor

`app.js` içinde okumaya başlayacağınız yerler:

- `LAYERS = [...]` → her harita katmanı bir nesne. Yeni katman eklemek = bu diziye bir nesne eklemek.
- `rasterURL(fn)` → her hücre için renk veren bir fonksiyon alır, resme çevirir.
- `planRoute()` → "Plan EVA route" düğmesinin yaptığı iş.
- `drawProfile()` → soldaki yükseklik grafiği.
- `updateHudCard()` → astronot ekranı.

### Kolay değişiklik örnekleri

| İstediğiniz | Nerede |
|---|---|
| Varsayılan EVA süresi, eğim limiti | `web/js/config.js` → `defaults` |
| Güneş yönü (gölgelendirme) | `config.js` → `sun` |
| Katman renkleri | `app.js` → `HYPSO`, `TIMAP`, `rasterURL(...)` çağrıları |
| Tema (renkler, yazı tipi) | `web/css/style.css` → `:root` içindeki CSS değişkenleri (`--bg`, `--panel`, `--accent`, `--mint`, `--font-display`…); Big Shoulders yazı tipi `web/vendor/fonts/` içinde vendored |
| Yeni arayüz metni | `app.js` → `I18N` (hem `en` hem `tr`) |
| Durak ekle/çıkar | `web/data/pois.example.json` biçiminde dosya + `build_grid.py --pois` |
| Durağa fotoğraf | POI'nin `photo.url` alanına (bir rover görselinin adresi) |

### Canlı uzay havası (NOAA SWPC, otomatik)

Uygulama açılışta, **tek ağ isteği** olarak NOAA SWPC'nin anahtar gerektirmeyen GOES JSON hizmetinden son >10 MeV integral proton akısını (pfu) alır (~5 sn zaman aşımı):
<10 pfu → ×1 sakin, 10–100 pfu → ×3, >100 pfu → ×10. Eşleşen seçenek **Uzay havası** menüsüne otomatik uygulanır; siz elle değiştirirseniz oturum boyunca elle seçiminiz geçerli olur. İnternet yoksa ya da sayfa `file://` ile açıldıysa hata vermez, "çevrimdışı — elle seçim" yazar ve her şey çalışmaya devam eder.

### Mars görünümü, serbest rota ve yeni çalışma alanı (yeni)

- **Mars düğmesi** (sol üst sırada, HUD yanında) tam ekran gerçek Mars küresini açar (NASA/MOLA kabartma haritası, `web/data/global/`). Küreye tıklayınca planetsentrik enlem/boylam okunur; paneldeki boyutu ayarlayıp **Çalışma alanını yükle** ile aynı origin'de çalışan yerel alan sunucusundan (`/api/area?lat=&lon=&size_km=&cell=`) gerçek veri ızgarasını uygulamaya **anında yükleyebilirsiniz**. Sunucu yoksa **Python komutunu kopyala** düğmesi aynı ızgarayı çevrimdışı üreten `tools/fetch_area.py` komutunu verir; taban haritası yoksa uyarı gösterilir, koordinatlar elle girilebilir.
- **Kabartma / Yüzey düğmeleri:** `global.json` isteğe bağlı bir küresel görüntü mozaiki (`"imagery"`) gösterdiğinde kürenin sol üstünde iki küçük düğme çıkar: **Kabartma** (MOLA rölyefi) ve **Yüzey** (gerçek yüzey görüntüsü mozaiki). Varsayılan **Yüzey**'dir; seçim oturum boyunca hatırlanır. Mozaik dosyası yoksa ya da yüklenemezse uygulama sessizce kabartmaya döner ve oturum başına bir kez kısa bir uyarı gösterir.
- **Serbest rota:** "Başlangıç seç" düğmesiyle (veya durak penceresindeki "Başlangıç yap" ile) herhangi bir hücre rotanın başlangıcı olur. Dönüş payı (margin) her zaman **seçilen başlangıca** göre hesaplanır; "Başlangıca dön" onay kutusu kapatılırsa tek yönlü A→B planı çıkar. Hazır durak içermeyen bir alan yüklendiğinde uygulama, önce bir varış noktası eklemenizi ister.
- Izgarada `meta.geo` (planetsentrik sınırlama kutusu) varsa konum çubuğu, ipuçları, açılır pencereler, HUD kartı ve JSON dışa aktarımı gerçek enlem/boylam gösterir; yoksa her şey eskisi gibi yerel metre çerçevesinde çalışır.

---

## 3. Gerçek veri: teslim edilen alan nasıl üretildi, başka bölge için nasıl tekrarlanır

Teslim edilen `web/data/grid.js`, `docs/DATA_SOURCES.md`'de listelenen PDS/GIS ürünlerinden `build_grid.py` ile üretildi (orada birebir GDAL komutları ve ürün adresleri var). Aşağıdaki adımlar, **başka bir bölge** için aynı işi tekrarlamak isteyenler için nasıl kılavuzudur.

> Aşağıdaki kaynakların tam adreslerini ve ürün adlarını **kendiniz doğrulayın**; NASA/USGS arayüzleri değişebilir.

### Adım 1 – Bölge ve bilimsel hedef seçin

Challenge metni örnek veriyor: **Curiosity'nin 2025'te incelediği boxwork oluşumları, Mount Sharp bölgesi**. Bu iyi bir seçim çünkü:
- Net bir bilimsel hedefiniz var ("boxwork'leri ziyaret et"),
- Curiosity rota haritası (Resources sekmesindeki bağlantı) elinizde,
- Bölge yoğun görüntülenmiş.

3–4 km boyutunda **tek bir** alan seçin. Mars Trek'te (`trek.nasa.gov/mars`) bölgeyi bulup koordinatlarını not edin.

### Adım 2 – Yükseklik verisi (DEM) – zorunlu

Eğim ve rota hesabı için gerçek yüksekliğe ihtiyacınız var. Seçenekler:
- Mars Trek'in indirme/dışa aktarma seçeneklerine bakın (bölgeniz için DEM ürünü var mı?).
- Bölgeniz için **HiRISE veya CTX DTM** (yüksek çözünürlüklü arazi modeli) var mı kontrol edin (University of Arizona HiRISE sitesi ve USGS arşivleri).
- Çok yoksa global MOLA tabanlı DEM'ler kaba (yüzlerce metre) olur; 10 m hücre için yeterli değildir. O durumda `--cell` değerini büyütün (ör. 50–100 m) ve bunu sunumda dürüstçe söyleyin.

**Bu adımı ilk gün netleştirin.** İndiremezseniz yedek plan: daha büyük hücre boyutu veya başka bir bölge.

### Adım 3 – GeoTIFF'i metre cinsinden ortak ızgaraya getirin

GDAL kurulu olmalı (`conda install gdal` veya `pip install rasterio`; Windows'ta OSGeo4W).

```bash
# 1) Kaynak derece cinsindeyse, bölge merkezli metre projeksiyonuna çevir ve kes.
#    (R=3396190 m: Mars 2000 küre yarıçapı; lat_ts/lon_0'ı bölge merkezinize göre yazın)
gdalwarp -t_srs "+proj=eqc +lat_ts=-5 +lat_0=0 +lon_0=137.5 +x_0=0 +y_0=0 +R=3396190 +units=m +no_defs" \
         -te XMIN YMIN XMAX YMAX -tr 10 10 -r bilinear dem_kaynak.tif dem.tif

# 2) Diğer rasterları AYNI -te ve -tr ile hizalayın (sınıflar için -r near)
gdalwarp ... -r near mineral_kaynak.tif mineral.tif

# 3) .asc biçimine çevir (build_grid.py bunu rasterio olmadan okur)
gdal_translate -of AAIGrid dem.tif dem.asc
```

`XMIN YMIN XMAX YMAX` metre cinsinden aynı dörtgen olmalı (ör. 2000 m × 2000 m). Tüm rasterlar **aynı boyutta** olmalı, yoksa araç hata verir.

### Adım 4 – Katmanlar

| Katman | Zorunlu mu? | Nereden |
|---|---|---|
| DEM (yükseklik) | **Evet** | Adım 2 |
| Kaya/bloklar (`--rock`) | Hayır | Gerçek kaya bolluğu rasteri varsa verin. Yoksa araç "pürüzlülük" vekilini kullanır ve bunu söyler. **DEM 10 m'de tek tek kayaları göstermez**, vekil sadece yaklaşık bir şeydir |
| Termal atalet (`--ti`) | Hayır | THEMIS türevi termal atalet ürünleri |
| Mineral sınıfı (`--mineral`) | Hayır | CRISM/spektral özet ürünlerinden sınıflandırılmış tamsayı raster (0,1,2…) |
| Optik ortofoto (`--ortho`) | Hayır | HiRISE/CTX gri tonlamalı ortofoto dışa aktarımı (0–255); haritadaki en alt "fotoğraf" katmanı olur |

Challenge **en az üç tür veri** öneriyor; bu teslimde yükseklik + optik + termal + jeolojik/mineral bir arada (4 gerçek NASA ürünü — bkz. `docs/DATA_SOURCES.md`). Başka bölge için de her katmanın **gerçek bir NASA kaynağı** olduğunu sunumda söyleyebilmelisiniz.

### Adım 5 – Durakları tanımlayın

`web/data/pois.example.json` dosyasını kopyalayın. `row` ve `col` **çıktı ızgarasındaki hücre koordinatlarıdır** (satır 0 = kuzey). `habitat` türündeki nokta başlangıç noktasıdır (EVA buradan başlar ve buraya döner). Fotoğraf için `photo.url` alanına bir rover görselinin adresini yazın (Perseverance/Curiosity ham görüntü galerisinden, bölgeye yakın bir görsel).

### Adım 6 – Grid'i üretin

```bash
python3 tools/build_grid.py --dem dem.asc \
   --rock kaya.asc --ti termal.asc --mineral mineral.asc --ortho orto.asc \
   --mineral-legend "Bazaltik,Sülfat,Kil" \
   --pois benim_duraklarim.json \
   --name "Gale krateri – Mount Sharp eteği" --source "HiRISE DTM <ürün kimliği>"
```

Sonuç `web/data/grid.js` ve `grid.json` dosyalarına yazılır. `index.html`'i yenileyin: gerçek veriyle sarı "sentetik" bandı çıkmaz (`synthetic: false`), harita kendi verinizle açılır.

Ayarlar yeni alanda uymuyorsa (rota çıkmıyor, çok fazla yasak hücre) `config.js` içindeki eğim limitini ve kaya güvenlik payını değiştirin; hücre boyutunu kontrol edin.

---

## 4. Jüriye sunum

### 3 dakikalık anlatı

1. **Sorun (20 sn):** "İlk Mars astronotları için mevcut haritalar global/bölgesel. Bir EVA için gereken şey, durak durak, adım adım, güvenli bir yürüyüş planı."
2. **Çözüm (20 sn):** "MarsWalk Atlas: çok görevli NASA verisini tek bir yerel haritada birleştirir ve bilimsel hedeflere güvenli rota çıkarır."
3. **Demo (80 sn):**
   - Katmanları göster: yükseklik, eğim, kayalar, termal, mineral.
   - Durakları seç → "Plan" → rota ve GO kararı.
   - EVA limitini düşür → NO-GO ve **dönüş payının negatife düştüğü yer** (projenin ayırt edici özelliği).
   - HUD modu + yürüyüş simülasyonu.
4. **Yöntem (30 sn):** Tobler yürüme fonksiyonu, Dijkstra, ziyaret sırası optimizasyonu, **geri dönüş alanı** (ters grafikte Dijkstra).
5. **Dürüstlük ve gelecek (30 sn):** Varsayımlar düzenlenebilir; uzay havası çarpanı açılışta canlı NOAA SWPC verisinden otomatik seçiliyor (çevrimdışıysa elle); sonraki adım: gerçek kaya verisi, rover + astronot çifti, iletişim gölgesi katmanı.

### Slayt iskeleti (8 slayt)

1. Başlık + ekran görüntüsü
2. Sorun
3. Kullanıcı: Marswalk'a çıkacak astronot (kısa senaryo)
4. Çözüm ve katmanlar (3+ veri türü, hangi NASA kaynağı)
5. Demo ekran görüntüleri (rota, NO-GO, HUD)
6. Nasıl çalışıyor (grafik + Dijkstra + dönüş payı formülü)
7. Varsayımlar ve sınırlar
8. Gelecek + ekip

### Jüri soruları ve dürüst cevaplar

| Soru | Cevap |
|---|---|
| "Veri gerçek mi?" | "Evet: HiRISE DTM `DTEEC_019698_1750_019988_1750_U01` + eş-hizalı HiRISE ortofotosu, TES termal atalet, USGS SIM 3292 jeoloji birimi (Htu); fotoğraflar Curiosity Navcam (2025 boxwork kampanyası). Kaynaklar ve işleme: `docs/DATA_SOURCES.md`." |
| "20° neden?" | "Planlama varsayımı, değiştirilebilir. Resmi bir NASA değeri değil." |
| "Doz oranı nereden?" | "Curiosity RAD ölçümlerine dayanan yaklaşık değer; kaynağı doğrulanmalı. Uzay havası çarpanı açılışta canlı SWPC verisinden otomatik seçilir; eşikler örnek planlama ölçeği." |
| "Kayalar nasıl bulundu?" | "DEM tek tek kayaları göstermez; gerçek kaya bolluğu rasteri kullanıyoruz / pürüzlülük vekili kullandık ve bunu söylüyoruz." |
| "Neden Dijkstra, A* değil?" | "Ters yönde tüm alanı hesaplamamız gerekiyor (eve dönüş süresi). Dijkstra bunu tek geçişte yapıyor." |

---

## 5. Takım bölüşümü ve zaman planı

Roller (3–4 kişi):
- **Veri sorumlusu:** DEM/termal/mineral/kaya rasterları, GDAL, `build_grid.py`.
- **Arayüz sorumlusu:** `app.js`/`style.css`, katmanlar, çeviriler.
- **Algoritma sorumlusu:** `planner.js`, testler, parametreler.
- **Sunum sorumlusu:** slaytlar, demo videosu, README, fotoğraf/POV görselleri.

Önerilen sıra (süre kadar ölçekleyin; **teslim tarihini resmi sayfadan kontrol edin**):

| Aşama | İş | Çıktı |
|---|---|---|
| 1 | Projeyi çalıştırın, kodu okuyun, bölge + bilimsel hedef seçin | Karar notu |
| 2 | DEM'i bulun/indirin, GDAL ile hizalayın | `dem.asc` |
| 3 | `build_grid.py` ile gerçek grid, durakları yerleştirin | Gerçek veriyle açılan harita |
| 4 | Katmanları ekleyin (kaya/termal/mineral), POV görselleri | 3+ veri türü |
| 5 | Parametreleri ayarlayın, birkaç senaryo çıkarın (GO / CAUTION / NO-GO örneği) | Sunum senaryoları |
| 6 | Slayt, 2–3 dk demo videosu, README, GitHub | Teslim paketi |

---

## 6. Sıkça yapılan hatalar

- **Veri hizasızlığı:** Rasterlar farklı kesilmiş/boyutlu → araç hata verir. Hepsini aynı `gdalwarp -te -tr` ile üretin.
- **Rota çıkmıyor:** Eğim limiti çok düşük veya kaya payı çok geniş, ya da durak yasak bir hücrede. Limiti artırın, `rockBuffer`'ı 0 yapın, durağı kaydırın.
- **Sentetik veriyi gerçek diye sunmak.** Yapmayın.
- **Her şeyi son güne bırakmak.** Önce çalışan bir sürüm, sonra güzelleştirme.
- **Çok fazla katman:** 4–5 sağlam katman yeterli.
