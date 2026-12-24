// Čekanje na graničnim prelazima: stranica „Mapa prohodnosti“ AMSS-a, podaci Uprave granične policije.
// Uslovi AMSS-a dozvoljavaju ličnu i nekomercijalnu upotrebu; ako sajt dobije reklame, treba njihova pisana saglasnost.
// [prepoznavanje naslova, naziv, država, širina, dužina]
const GP = [
  [/HORGOŠ II/i, 'Horgoš 2', 'Mađarska', 46.166, 19.955], [/HORGOŠ/i, 'Horgoš', 'Mađarska', 46.172, 19.975], [/KELEBIJA/i, 'Kelebija', 'Mađarska', 46.167, 19.562],
  [/BAČKI VINOGRADI/i, 'Bački Vinogradi', 'Mađarska', 46.14, 19.86], [/BAJMOK/i, 'Bajmok', 'Mađarska', 45.99, 19.39], [/RASTINA/i, 'Rastina', 'Mađarska', 45.97, 19.10], [/BAČKI BREG/i, 'Bački Breg', 'Mađarska', 45.93, 18.93],
  [/ĐALA/i, 'Đala', 'Mađarska', 46.157, 20.114], [/RABE/i, 'Rabe', 'Mađarska', 46.13, 20.25],
  [/BATROVCI/i, 'Batrovci', 'Hrvatska', 45.047, 19.107], [/^GP ŠID/i, 'Šid', 'Hrvatska', 45.155, 19.175], [/BAČKA PALANKA/i, 'Bačka Palanka', 'Hrvatska', 45.240, 19.399], [/NEŠTIN/i, 'Neštin', 'Hrvatska', 45.217, 19.433],
  [/LJUBA\b/i, 'Ljuba', 'Hrvatska', 45.173, 19.366], [/\bSOT\b/i, 'Sot', 'Hrvatska', 45.171, 19.347], [/BOGOJEVO/i, 'Bogojevo', 'Hrvatska', 45.529, 19.088], [/BEZDAN/i, 'Bezdan', 'Hrvatska', 45.845, 18.867],
  [/VATIN/i, 'Vatin', 'Rumunija', 45.229, 21.277], [/SRPSKA CRNJA/i, 'Srpska Crnja', 'Rumunija', 45.750, 20.700], [/NAKOVO/i, 'Nakovo', 'Rumunija', 45.877, 20.575], [/JAŠA TOMIĆ/i, 'Jaša Tomić', 'Rumunija', 45.45, 20.87], [/ĐERDAP/i, 'Đerdap 1', 'Rumunija', 44.668, 22.524],
  [/GRADINA/i, 'Gradina', 'Bugarska', 42.998, 22.831], [/VRŠKA ČUKA/i, 'Vrška Čuka', 'Bugarska', 43.850, 22.379], [/STREZIMIROVCI/i, 'Strezimirovci', 'Bugarska', 42.798, 22.449], [/RIBARCI/i, 'Ribarci', 'Bugarska', 42.418, 22.526],
  [/PREŠEVO/i, 'Preševo', 'Severna Makedonija', 42.24, 21.70], [/PROHOR/i, 'Prohor Pčinjski', 'Severna Makedonija', 42.33, 21.89],
  [/GOSTUN/i, 'Gostun', 'Crna Gora', 43.187, 19.761], [/ŠPILJANI/i, 'Špiljani', 'Crna Gora', 42.910, 20.341], [/JABUKA/i, 'Jabuka', 'Crna Gora', 43.338, 19.478],
  [/SREMSKA RAČA/i, 'Sremska Rača', 'BiH', 44.925, 19.314], [/BADOVINCI/i, 'Badovinci', 'BiH', 44.777, 19.347], [/TRBUŠNICA/i, 'Trbušnica', 'BiH', 44.541, 19.185], [/MALI ZVORNIK/i, 'Mali Zvornik', 'BiH', 44.386, 19.107],
  [/BRATOLJUB/i, 'Bratoljub', 'BiH', 44.19, 19.37], [/LJUBOVIJA/i, 'Ljubovija', 'BiH', 44.203, 19.362], [/BAJINA BAŠTA/i, 'Bajina Bašta', 'BiH', 43.974, 19.545], [/KOTROMAN/i, 'Kotroman', 'BiH', 43.763, 19.470], [/UVAC/i, 'Uvac', 'BiH', 43.600, 19.493],
];
const ENT = { scaron: 'š', Scaron: 'Š', nbsp: ' ', amp: '&', quot: '"', ndash: '–', mdash: '–' };
const txt = h => h.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&([a-z]+);/gi, (_, n) => ENT[n] || ' ').replace(/\s+/g, ' ').trim();
const NUM = { pola: .5, jedan: 1, sat: 1, dva: 2, tri: 3, četiri: 4, pet: 5, šest: 6, sedam: 7, osam: 8, devet: 9, deset: 10 };
// „oko 60 do 90 min“ → 90; „oko 2 sata“ → 120; „sat i po“ → 90; kad se ne razume, null
export function minuta(s) {
  s = s.toLowerCase(); let m;
  if (/bez zadržavanja|nema (dužih )?zadržavanja/.test(s)) return 0;
  if ((m = /(\d+(?:[.,]\d+)?)(?:\s*(?:do|-|–)\s*(\d+(?:[.,]\d+)?))?\s*(min|sat|čas|h\b)/.exec(s))) { const v = parseFloat((m[2] || m[1]).replace(',', '.')); return Math.round(m[3] === 'min' ? v : v * 60); }
  if ((m = /\b(pola|jedan|dva|tri|četiri|pet|šest|sedam|osam|devet|deset|sat)\b(?:\s+sat\w*)?(\s+i\s+po)?/.exec(s))) return Math.round((NUM[m[1]] + (m[2] ? .5 : 0)) * 60);
  return null;
}
export function parseGranice(html) {
  const out = [], seen = new Set();
  for (const b of html.split(/<div class="single-marker-info\s+/).slice(1)) {
    if (!b.startsWith('carina')) continue;
    const h = txt((/<h4>([\s\S]*?)<\/h4>/.exec(b) || [])[1] || '').replace(/^\d+\s*(?=GP)/, ''); if (!/^GP\b/.test(h) || /radovi/i.test(h)) continue;
    const g = GP.find(x => x[0].test(h)); if (!g || seen.has(g[1])) continue;
    const t = txt(b.slice(b.indexOf('</h4>'))), P = [];
    const re = /(izlaz iz srbije|ulaz u srbij[ui])\s*[-–:]?\s*([^]*?)(?=\d\.\s*(?:izlaz|ulaz)|na teretnim|radno vreme|\. [A-ZŠĐČĆŽ]|$)/gi; let m;
    const ter = t.search(/na teretnim/i);
    while ((m = re.exec(t))) P.push({ iz: /^izlaz/i.test(m[1]), v: minuta(m[2].slice(0, 60)), t: ter >= 0 && m.index > ter });
    const v = (iz, te) => { const x = P.find(q => q.iz === iz && q.t === te); return x ? x.v : null; };
    const r = [v(true, false), v(false, false), v(true, true), v(false, true)]; if (r[0] == null && r[1] == null) continue;
    seen.add(g[1]);
    const n = []; if (!(/GP Rabe/i.test(t) && g[1] !== 'Rabe') && /0?7(?:[.,:]00)?\s*(?:-|–|do)\s*19/.test(t)) n.push('radi 7–19 h'); if (/isključivo (za )?putničk|samo za prelaz putnika/i.test(t)) n.push('samo putnička vozila');
    out.push([g[1], g[2], g[3], g[4], ...r, n.join(', ')]);
  }
  if (out.length < 8) throw new Error('AMSS: prepoznato samo ' + out.length + ' prelaza');
  return out.sort((a, b) => Math.max(b[4] || 0, b[5] || 0) - Math.max(a[4] || 0, a[5] || 0) || Math.max(b[6] || 0, b[7] || 0) - Math.max(a[6] || 0, a[7] || 0) || a[0].localeCompare(b[0], 'sr'));
}
