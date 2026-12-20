# İstanbul Gol — Boğaz'ın Yıldızları ⚽🌉

İstanbul'da geçen, tarayıcıda çalışan 3D bir futbol oyunu. Three.js ile yazıldı; hiçbir dış görsel ya da ses dosyası kullanılmıyor. Her şey kodla üretiliyor.

![Köprünün altından geçiş](docs/ekran/kopru.png)
![Ronaldo](docs/ekran/ronaldo.png)
![SIUUU sevinci](docs/ekran/siuuu.png)
![Kadıköy gece maçı](docs/ekran/mac.png)

## Neler var?
- **3D İstanbul:** Boğaz, Haliç, Marmara, 15 Temmuz Şehitler Köprüsü (gece renk değiştiren LED'leriyle), Galata Kulesi, Ayasofya, Sultanahmet, Süleymaniye, Ortaköy Camii, Kız Kulesi, Çamlıca Kulesi, Dolmabahçe Sarayı, Levent gökdelenleri, vapurlar, martılar ve köprüden geçen arabalar.
- **4 İstanbul stadyumu:** RAMS Park (Seyrantepe), Şükrü Saracoğlu (Kadıköy), Tüpraş Stadyumu (Beşiktaş, Boğaz'a açık), Atatürk Olimpiyat (hilal çatısıyla).
- **Ronaldo (#7):** Kendine ait saç modeli, altın krampon ve kaptanlık bandıyla. Gol atınca meşhur "SIUUU" sevincini yapıyor.
- **Gerçek zamanlı yansıma ve gölgeler:** Boğaz'da düzlemsel su yansıması, ışıklı tribünler, oyuncularda birden fazla projektör gölgesi, cam gökdelenlerde çevre yansıması, ıslak zemin modu ve parlama (bloom) efekti.
- **Sinematik giriş videosu:** Köprünün altından geçen kamera, Galata'dan uçan Hezarfen Ahmed Çelebi, şehrin tanıtımı ve Ronaldo'nun sahneye çıkışı.
- **Maç arasında şehir turu:** Devre arasında kamera İstanbul'u gezdiriyor ve tarihi yapıları tanıtıyor.
- **Modlar:** Hızlı Maç (Ronaldo'lu Al Nassr), Lig Modu (Süper Lig: Galatasaray, Fenerbahçe, Beşiktaş…; La Liga: Real Madrid, Barcelona…; Suudi Pro Lig: Al Nassr, Al Hilal…; Premier Lig: Manchester United, Liverpool…, La Liga, Suudi Pro Lig, Premier Lig; puan tablosu otomatik kaydediliyor) ve İstanbul Kupası (8 takımlı eleme turnuvası).
- **Sürprizler:** Rövaşata, havadaki toplarda ağır çekim, Ronaldo'nun knuckleball şutları, gol tekrarı, tribün koreografisi, meşaleler, havai fişekler, sallanan ağlar, davul ritmi ve Türkçe spiker sesi.

## Nasıl çalıştırılır?
Proje ES modülleri kullandığı için dosyayı doğrudan açmak yerine bir yerel sunucu gerekiyor:

```bash
cd My-first-game
python3 -m http.server 8000
# veya: npx serve .
```
Sonra tarayıcıda `http://localhost:8000` adresini aç. Proje GitHub Pages'te de hiçbir değişiklik yapmadan çalışır.

URL seçenekleri: `?q=low` (düşük grafik), `?nointro` (giriş videosunu atla).

## Kontroller
| Tuş | Eylem |
|---|---|
| WASD / Oklar | Hareket |
| Shift | Depar |
| Boşluk (basılı tut) | Şut. Rakipte top varken kayarak müdahale. Havadaki topta kafa, vole veya **rövaşata** |
| E | Pas. Savunmada top kapma |
| R | Ara pası / orta |
| Q | Oyuncu değiştir |
| T | Çalım (step-over) |
| C | Kamera (TV / yakın / yüksek) |
| P | Duraklat |
| M | Sesi aç / kapat |
| Esc / Enter | Sinematiği geç |

Dokunmatik ekranlarda sanal joystick ve butonlar otomatik olarak çıkar.

## Dosya yapısı
- `src/geo.js` – İstanbul'un stilize coğrafyası (Boğaz, Haliç, tepeler)
- `src/city.js` – Şehir, su, binalar, simge yapılar, köprü, vapurlar
- `src/stadium.js` – Stadyumlar, seyirci, ışıklar, kaleler, LED panolar
- `src/player.js` – Oyuncu modeli ve animasyonları
- `src/match.js` – Maç motoru: fizik, yapay zekâ, kaleci ve tekrar
- `src/cinematics.js`, `src/main.js` – Sinematikler, menüler ve oyun akışı
- `src/audio.js` – Sentezlenmiş ses (seyirci, davul, düdük, spiker)

Takımlar gerçek kulüp isimleriyle yer alıyor (logo yok). Bu, hayran yapımı ve resmî lisanslı olmayan bir oyundur. Ronaldo dışındaki oyuncu isimleri hayalidir.

---

# NOVA: Neon labirent 🟡

`nova/index.html`: neon ışıklı, labirentte kovalamaca türünde bir arcade oyunu. Tek dosya, dış görsel ya da ses yok; her şey kodla çiziliyor ve sentezleniyor.

- **Nova**, parlayan sarı bir yıldız topu. Işık noktalarını topla, seni kovalayan dört neon avcıdan kaç: **Avcı** (üçgen, doğrudan kovalar), **Pusucu** (kare, önünü keser), **Kuşatıcı** (beşgen, arkadan sarar), **Gezgin** (altıgen, etrafında döner).
- Köşelerdeki **süpernova çekirdeğini** yiyince avcılar maviye döner, art arda yediklerin 200, 400, 800 ve 1600 puan verir.
- **Atılma:** Boşluk tuşu veya ATIL tuşuyla kısa süre çok hızlı gidersin (3 saniyede bir).
- Her seviyede **yeni labirent ve yeni renk**; avcılar giderek hızlanır. Bonus taşlar, 10.000 puanda ekstra can, sentez müzik ve efektler.
- Kontroller: Oklar / WASD / ekranda kaydırma, Boşluk = atılma, P = duraklat, M = ses.

Çalıştırmak için `nova/index.html` dosyasını tarayıcıda açman yeterli.
