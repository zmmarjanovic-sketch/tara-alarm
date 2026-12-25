# Tara Alarm — postavljanje sa serverskim kešom

Prognoza se sada povlači na serveru jednom na sat i čuva, a svi posetioci čitaju tu kopiju.
Za to Netlify mora da pokreće funkcije, a one ne rade kad se sajt postavlja prevlačenjem
foldera. Zato sajt ide preko GitHub-a. Sve se radi u pregledaču, bez instaliranja.

## Šta je u folderu

- `public/index.html` — početna, mapa Srbije
- `public/tara/index.html` — Tara i Bajina Bašta
- `public/prijave/index.html` — pregled prijava posetilaca (tara-alarm.com/prijave)
- `netlify/functions/refresh.mjs` — radi svakog sata: povuče prognozu i sačuva je
- `netlify/functions/data.mjs` — adresa `/api/data` sa koje sajt čita sačuvanu prognozu
- `lib/core.mjs` — preuzimanje podataka i model rizika
- `scripts/build-data.mjs` — pri postavljanju pravi detaljne reke i vegetaciju iz OpenStreetMap-a (`public/data/osm.json`)
- `netlify.toml`, `package.json` — podešavanja za Netlify

## 1. GitHub

1. Napravi nalog na github.com ako ga nemaš.
2. Gore desno + → **New repository**. Ime `tara-alarm`, može Private → **Create repository**.
3. Na praznoj stranici klikni **uploading an existing file**.
4. Raspakuj ZIP i prevuci **sadržaj** foldera (folderi `public`, `netlify`, `lib` i fajlovi
   `netlify.toml`, `package.json`, `UPUTSTVO.md`), ne sam folder.
5. **Commit changes**.

## 2. Netlify

1. app.netlify.com → **Add new project → Import an existing project → GitHub** → izaberi `tara-alarm`.
2. Podešavanja ostavi kako jesu (čita ih iz `netlify.toml`) → **Deploy**.
3. Kad završi, otvori `https://TVOJ-SAJT.netlify.app/api/data`. Treba da vidiš JSON sa prognozom.
4. Na sajtu ispod naslova treba da piše „Podaci uživo · osveženo … · server“.

Stari sajt postavljen prevlačenjem možeš da obrišeš, ili da ga povežeš sa repozitorijumom:
Project configuration → Build & deploy → Link repository.

## Detaljne reke i vegetacija

Pri svakom postavljanju Netlify pokreće `scripts/build-data.mjs`. Ako objavljeni sajt već ima
podatke mlađe od 30 dana, skripta ih samo prepiše. U suprotnom ih povlači iz OpenStreetMap-a
(Overpass), što može da traje nekoliko minuta. Ako Overpass ne odgovori, postavljanje se ne
prekida i sajt koristi ugrađene, grublje podatke. U logu izgradnje redovi počinju sa `[osm]`.

Da se podaci osveže pre isteka 30 dana: Environment variables → `OSM_REFRESH` = `1`, pa
Deploys → Trigger deploy. Posle toga promenljivu obriši.

## Izmene ubuduće

Na GitHub-u otvoriš fajl, klikneš olovku, izmeniš i **Commit**. Netlify sam ponovo objavi sajt.

## Ako nešto ne radi

- `/api/data` vraća grešku 503: Open-Meteo trenutno ne odgovara. Sajt tada sam prelazi na
  direktno učitavanje, a ako ni to ne uspe, na ugrađeni snimak.
- Netlify → **Logs → Functions → refresh** pokazuje svako satno osvežavanje.


## Novo: službe, vodostaji, klizišta

- Pri svakoj izgradnji `scripts/build-data.mjs` dopunjuje `public/data/osm.json` službama iz OpenStreetMap-a (vatrogasci, zdravstvo, policija, opština) i registrom klizišta i kartom osetljivosti projekta BEWARE sa geoliss.mre.gov.rs. U logu izgradnje traži redove `[osm] službe:` i `[osm] BEWARE`.
- Serverska funkcija svaki sat preuzima vodostaje RHMZ-a (Drina kod Radalja, Lim kod Priboja). Ako RHMZ ne odgovori, sajt prikazuje poslednji snimak.

## Novo: istorija, pragovi za Drinu, talas uzvodno

- Pragovi za Drinu su 650 / 950 / 1.300 / 1.650 m³/s (GloFAS), podešeni na talase od 1999. do 2026. Sajt uz model prikazuje i procenu stvarnog vrha na brani (model × 1,6).
- Server i sajt sada preuzimaju i GloFAS za Drinu uzvodno od Perućca (43,72 N, 19,21 E). Iznad 800 m³/s sajt najavljuje veće ispuštanje na brani, iznad 1.000 m³/s jak talas.
- Sekcija „Istorija“ i tabela u „Provera“ koriste ugrađene istorijske podatke (ERA5, GloFAS) za 16 događaja; ne zavise od servera.

## Prijave sa terena (Netlify Forms)

- Obrazac „prijava“ u sekciji Pomoć koristi Netlify Forms. Posle prve objave proveri u Netlify-ju: Site configuration → Forms, da je obrazac „prijava“ prepoznat (ako nije, uključi Form detection i objavi ponovo).
- Obaveštenja: Site configuration → Forms → Form notifications → dodaj e-poštu (tvoju ili opštinsku) na koju stižu nove prijave. Fotografije do 8 MB stižu kao prilog.
- Besplatni plan prima ograničen broj prijava mesečno; zaštita od spama je uključena (honeypot polje).

## Pregled linka (WhatsApp, Viber, Fejsbuk)
- Naslov, opis i slika (`public/og.jpg`, 1200×630) su u `<head>` stranice.
- Pri svakoj objavi skripta upiše punu adresu sajta iz Netlify promenljive `URL`. Kad povežeš domen i označiš ga kao glavni (Primary domain), pokreni **Trigger deploy** jednom, da link pokazuje na novi domen.
- Ako WhatsApp/Fejsbuk i dalje pokazuje staru sliku: Fejsbuk ima alat Sharing Debugger (developers.facebook.com/tools/debug) gde klikneš „Scrape again“; WhatsApp osveži karticu posle nekog vremena.

## Zemljotresi
- Server svakog sata uz prognozu povuče potrese iz poslednjih 30 dana u krugu od ~170 km: EMSC (seismicportal.eu), a ako on ne radi, USGS. Ključ `eq` u `/api/data`.
- Istorijski potresi (katalog USGS, 1922–2019) su ugrađeni u stranicu, u nizu `EQHIST`.
- Osećaj u opštini je gruba procena (stepeni MCS) iz jačine i udaljenosti. Nivo opasnosti se diže samo 72 sata posle osetnog potresa (procena III–IV i više). Zemljotresi se ne prognoziraju.
- Uživo: dok je sajt otvoren, pregledač je povezan na EMSC (wss://www.seismicportal.eu/standing_order/websocket). Novi potres u krugu od 300 km stiže za minut-dva. Ako je osetan, iskače baner na vrhu. Ako veza ne radi, sajt na svakih 5 minuta sam proverava listu.
- Zvanična karta hazarda (RSZ 2018, SH_2018_WGS84UTM34.zip) obrađuje se pri objavi (`scripts/seismic.mjs`). U build logu traži redove `[osm] [hazard] sloj …` (koja polja i vrednosti su pročitani) i `karta seizmičkog hazarda: …`. Ako tamo piše „preskočena“, sajt radi bez nje, a tabela pokazuje napomenu.
- Simulacija „Šta ako se zatrese?“ koristi istu procenu osećaja kao lista potresa.

## Vazduh
- Sve se učitava direktno u pregledaču, bez servera, pa ne troši Netlify kredite za funkcije:
  - prognoza PM2.5 i PM10 za 9 zona: Open-Meteo Air Quality (CAMS Evropa, 11 km, oko 4 dana unapred);
  - građanski senzori u krugu od 60 km: Sensor.Community (`data.sensor.community/airrohr/v1/filter/area=…`), osvežavanje na 5 minuta dok je stranica otvorena.
- Nivoi (dnevni prosek): Dobar do PM2.5 15 / PM10 45 (SZO), Umeren do 25 / 50 (zakonska dnevna granica PM10), Loš do 50 / 100, Vrlo loš do 75 / 150, preko toga Opasan.
- Vazduh ne menja boju tačaka u ostalim slojevima; vidi se u sloju VAZDUH, panelu, „Šta da radiš“ i sekciji Vazduh.

## Stranica Srbija (/srbija)

- Adresa: tara-alarm.com/srbija — požar, kiša i bujice, vetar, vazduh i zemljotresi za svih 183 grada i opštine, sa Kosovom i Metohijom, 7 dana unapred.
- Podaci: funkcija /api/srbija (Open-Meteo prognoza i kvalitet vazduha, EMSC potresi). Osvežava se svakog sata, zajedno sa Tarom. Da bi se ostalo u besplatnim granicama Open-Meteo, svakog sata se vuče samo prognoza od juče (sa snegom na tlu), istorija od 60 dana za FWI jednom dnevno u 4 dela (Blobs ključ srbija-hist), a kvalitet vazduha na 3 sata (srbija-aq). Detalji na vrhu lib/srbija.mjs.
- Pri objavi skripta preuzima detaljne granice opština (geoBoundaries) i zvaničnu kartu seizmičkog hazarda (RSZ 2018) i upisuje public/srbija/opstine.json. Ako to ne uspe, stranica koristi ugrađene grublje granice.
- Ako /api/srbija ne radi, stranica sama zove Open-Meteo iz pregledača, a na kraju prikazuje ugrađeni snimak.
- Napomena: Open-Meteo je besplatan za nekomercijalnu upotrebu (do 10.000 poziva dnevno). Ako sajt postane komercijalan, treba im plaćeni ključ.
- Granice opština: geoBoundaries za Srbiju (145) i za Kosovo i Metohiju (38), imena opština na srpskom.

### Novo na /srbija (decembar 2026)
- Slojevi: Temperatura (skala od −20 do +40 °C, danju ili noću, šrafura za mraz; nivo opasnosti za vrućinu i mraz ostaje u panelu i tabeli), Reke (148 stanica RHMZ sa granicama odbrane), Potresi sa simulacijom „Šta ako se zatrese?“ (klik na mapu, jačina, dubina, primeri Kraljevo 2010, Mionica 1998, Kopaonik 1980, Čačak 1922).
- Dugme „Pusti 7 dana“ prolazi kroz prognozu.
- Sloj Vetar: pokretne linije pokazuju pravac i jačinu vetra (Open-Meteo, preovlađujući pravac dana); kod podešavanja „manje animacija“ prikazuju se mirne strelice.
- Sloj Vazduh prikazuje i senzore građana uživo (Sensor.Community), osvežava se na 5 minuta.
- Vodostaji: lib/srbija-reke.mjs čita stranicu stanje_voda.php RHMZ-a (jednom dnevno u 10 h) pri satnom osvežavanju. Lokacije stanica su mesto po kome se stanica zove; 8 stanica bez pouzdane lokacije je samo u tabeli.
- Sloj „Polen i UV“: polen iz Copernicus CAMS (jova, breza, trava, pelin, ambrozija, 4 dana), UV indeks iz Open-Meteo prognoze.
- Prognoza vodostaja RHMZ (oko 25 velikih stanica): čita se jednom kad RHMZ objavi novi izveštaj, ne svakog sata.
- „Šta bi sajt pokazao ranije“: majske poplave 2014, toplotni talas jul 2007 i jul 2024, mraz januar 2017. Podaci (ERA5) se preuzimaju u pregledaču posetioca tek kad klikne, pa ne troše Netlify.
- Simulacija poplave (sloj Kiša → „Simuliraj poplavu“, ili dugme u sekciji Reke): zadaješ kišu za 3 dana, oblast i da li je tlo natopljeno; opštine se boje po proceni rečnih poplava i bujica. Izloženost opština je izračunata jednom iz terena i ugrađena u stranicu (srbija/fex.json u radnoj fascikli).
- Temperatura u panelu i tabelama: mraz u plavim tonovima, vrućina u crvenim.
- Sneg na tlu: bela zrnasta prevlaka u slojevima Sneg i Temperatura (najveća dubina snega u danu iz satne prognoze Open-Meteo).
- Sloj Sneg: sneg za dan (5/15/30/50 cm) i poledica (ledena kiša ili kiša na mrazu). Sloj Kiša ima prekidač „Kiša i bujice / Klizišta“ (kiša za 3 dana na strmim padinama opštine).
- Sloj Požar ima prekidač „Opasnost / Suvoća šume“: suvoća trave i iglica (FFMC) i šumske stelje (BUI), kao na Tari.

## Novo: klizišta na mapi i SEO
- Sloj Kiša → Klizišta: smeđa nijansa pokazuje padine strmije od 8% (računa se iz reljefa u pregledaču). U opštinama gde kiša za 3 dana diže opasnost smeđe je jače. Oblačić pokazuje udeo strmih padina i kišu za 3 dana.
- SEO: dodati `robots.txt` i `sitemap.xml` u `public/`, strukturisani podaci (JSON-LD: WebSite, WebPage, Dataset, putanja) na obe strane, osveženi naslov i opis strane Srbija.
- Posle objave: u Google Search Console dodaj sajt i prijavi `https://tara-alarm.com/sitemap.xml`.

## Novo: tekst za Google na strani Srbija
- Sekcija „Šta mapa pokazuje“: klizišta, vodostaj, požar, poplave, sneg, vetar i vazduh, svaka sa linkom koji otvara taj sloj na mapi.
- „Sve opštine abecedno“ (ispod tabele opština) i „Merne stanice po rekama“ (ispod tabele reka): spiskovi su u samom HTML-u, pa ih Google vidi i bez JavaScript-a.
- Ispravke za telefon: dugmići slojeva i polja za pretragu 44 px, smeđi kvadratić u legendi klizišta, jača nijansa padina.

## Novo: grafikoni na strani Srbija
- Panel opštine: temperatura danju i noću, kiša po danu, novi sneg (ako ga ima), udari vetra (linija 60 km/h), u sloju Vazduh i sitne čestice PM2.5, i kiša unazad 8 nedelja. Prelaz mišem ili dodir pokazuje vrednosti za dan.
- Sloj Vazduh bez izabrane opštine: 10 najzagađenijih opština sa linijom preporuke SZO; klik otvara opštinu.
- Sekcija Reke: „reka od izvora ka ušću“ za Dunav, Savu, Drinu, Moravu, Ibar, Lim… Stubić je vodostaj u odnosu na granicu redovne odbrane, crvene crtice vanredna, krug prognoza RHMZ.
- Server (lib/srbija-calc.mjs) sada šalje i kišu po nedeljama za 8 nedelja (r60); verzija podataka je 8, pa se posle objave podaci sami osveže.
- Boje serija (danju #c98a2e, noću i voda #3f97d6) proverene su na čitljivost i za daltoniste.
- Grafikoni rade i tastaturom: Tab do grafikona, strelice biraju dan ili stanicu, Enter otvara opštinu ili stanicu, Esc zatvara oblačić.
- Panel opštine: „Šta da radiš“ je sada iznad grafikona, odmah posle nivoa opasnosti.
- Svaki sloj ima svoj grafikon: bez izabrane opštine prikazuje se 10 opština gde je ta opasnost najveća (požar FWI, kiša za 3 dana, klizišta, sneg, udari vetra, najhladnije/najtoplije, vazduh, polen ili UV). Kad nigde nije povišeno, to piše iznad grafikona.
- U panelu opštine prvi je grafikon izabranog sloja (npr. u sloju Požar indeks FWI po danu), pa ostali.
- Uz grafikone opštine je sklopiva tabela „Brojke za 7 dana“ (temperatura, kiša, sneg, udari, FWI, PM2.5, kiša po nedeljama), za čitanje bez miša i za čitače ekrana.
- Grafikoni sa bojama nivoa imaju legendu sa nazivima nivoa, pa boja nikad nije jedini nosilac značenja.
- Sneg bez izabrane opštine: ako nigde ne pada novi sneg, grafikon pokazuje sneg na tlu; ako nema ni njega, to piše.
- Klizišta: rang uzima u obzir i kišu i udeo strmih padina, pa u suvim danima na vrhu su najstrmije opštine.

## Brzina na telefonu (decembar 2026)
- Tara: strana se prvo iscrta, pa se tek onda računa reljef; koridori reka i puteva računaju se tek kad zatrebaju; mapa rizika se računa na gruboj mreži i čuva u kešu po sloju i danu. Izgled mape je isti.
- Srbija: datum se ne formatira stotine puta, nagibi za klizišta računaju se tek kad se otvori sloj Klizišta, grafikon reka crta se kad se sekcija Reke približi ekranu.

## Stvarno stanje: merenja RHMZ (sneg i poledica)
- Server (lib/srbija-obs.mjs) na svako osvežavanje čita sa sajta RHMZ: visinu snežnog pokrivača (sneg.php) i trenutno vreme (index.php) za 27 glavnih stanica.
- Za danas: sneg na tlu u opštini uzima se iz stanica do 50 km i sa razlikom visine najviše 350 m; poledica iz najbliže stanice do 40 km koja javlja ledenu kišu, ili kišu ili rosulju na minusu. Ostali dani su i dalje prognoza modela.
- Na mapi u sloju Sneg: rombovi su stanice RHMZ (beo romb ima sneg, broj je cm, plavi obod javlja poledicu); plava mreža preko opštine je poledica. Mraz u sloju Temperatura je sada plavim kosim linijama, da ne liči na sneg.
- Verzija podataka je 9, pa se posle objave podaci sami osveže.

## Posebne stranice za gradove (od 22.12.2026.)
- /srbija/<grad>/ za 14 gradova i opština (Beograd, Novi Sad, Niš, Kragujevac, Šabac, Loznica, Ljubovija, Mali Zvornik, Krupanj, Valjevo, Užice, Priboj, Prijepolje, Kraljevo). Ista mapa kao /srbija, ali odmah otvara tu opštinu, ima svoj naslov, opis, canonical i odeljak sa rekama, stanicama i susednim opštinama. Sve su u sitemap.xml.
- Na Tari se reljef računa u pozadinskom procesu (Web Worker), pa se stranica brže pokreće; meni „Prikaz“ skuplja dugmad za službe, lokaciju i zum.

## Zvanični izvori i tačnost (od 23.12.2026.)
- `lib/srbija-izvori.mjs`, svakog sata, bez ključeva: upozorenja RHMZ (Meteoalarm, 11 regiona), izveštaj zimske službe Puteva Srbije, vatra sa satelita (NASA FIRMS, 24 h; fabrike iz spiska `IND` se ne računaju). Ako izvor padne, ostaje prethodni podatak: upozorenja i vatra 6 h, putevi 12 h.
- Magla: `srFog` u `lib/srbija-calc.mjs`, vidljivost ispod 1 km bar 3 sata u danu. Ne ulazi u sloj „Sve“.
- `lib/srbija-tacnost.mjs`: čuva prognozu za sutra i satna merenja RHMZ (Blobs `srbija-tac`, 60 dana). Rezultat se na sajtu vidi posle 7 celih dana.
- Tara dobija upozorenja za Zapadnu Srbiju, vatru do 60 km i puteve u okolini kroz `/api/data` (polje `sr`).
- Na telefonu su dugački odeljci skraćeni dugmetom (spisak `F` pri kraju skripte), ceo tekst ostaje u stranici. Odeljak „Ko vodi sajt“ (`#ko`) je na obe stranice.
- Odroni i putevi na mapi: `lib/putevi-geo.mjs` od broja puta i imena mesta iz izveštaja pravi liniju duž puta, po mreži u `lib/putevi-mreza.mjs` (OpenStreetMap, ODbL, decembar 2026). Ako mesto fali, deonica ostaje samo u spisku; mesta se dodaju u `MES`. Lokalni putevi (oznaka OP) nisu u mreži.
- Granice: `lib/granice.mjs` čita AMSS-ovu mapu prohodnosti svakog sata. Uslovi AMSS-a dozvoljavaju nekomercijalnu upotrebu; ako sajt dobije reklame, traži pisanu saglasnost.
- Istorija odrona: `lib/odroni-istorija.mjs`, Blobs ključ `srbija-odroni`, čuva 400 dana. Spisak se prikazuje posle 7 dana. Ne briši ovaj ključ, stari dani se ne mogu nadoknaditi.
- Poplavne zone: `public/srbija/plavne.png` (Copernicus GloFAS v2.1.2, dubina za povratni period 100 godina, CC BY 4.0, bez nasipa). Udeo opštine u zoni je u `plavne.json` izvora stranice.
- Moja ruta: `public/srbija/mreza.json` je mreža puteva iz OpenStreetMapa (decembar 2026); put se računa u pregledaču.

## Prijave posetilaca

Dugme „Prijavi opasnost“ se pojavljuje tek kad na Netlify-ju postoji ključ.

1. app.netlify.com → projekat `tara-alarm` → Project configuration → Environment variables → Add a variable.
2. Ime `PRIJAVE_KLJUC`, vrednost: dugačka lozinka koju sam smisliš, bar 16 znakova.
3. Ključ počinje da važi od sledećeg postavljanja sajta, zato ga je najbolje uneti pre objave.
4. Prijave pregledaš na `tara-alarm.com/prijave`, uz isti ključ. Na mapu ide samo ono što objaviš.

Objavljena prijava stoji na mapi 48 sati, a sve prijave i slike se brišu posle 7 dana.
Kod: `lib/prijave.mjs`, funkcije `prijavi`, `prijave` i `prijave-pregled`.
