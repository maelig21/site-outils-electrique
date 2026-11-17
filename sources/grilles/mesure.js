// ------------------------------------------------------------------ mesures sur la photo de l'installation
// Étalonnage : soit les 4 coins du panneau (dimensions connues : corrige la perspective et donne la position en cm),
// soit une longueur connue (2 points, photo prise de face). Puis distances et positions, comparées à une valeur attendue (± 1 cm).
const TOL_CM = 1;
let M = null;   // { chemin, nw, nh, zoom, mode, pend }
const cm = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const lireNb = t => { const v = parseFloat(String(t == null ? '' : t).replace(',', '.')); return isFinite(v) ? v : null; };
function homographie(src, dst) {
  const n = 8, A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((row, i) => row[n] / row[i]).concat(1);
}
// Remet les 4 coins dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche, quel que soit l'ordre des clics
function trierCoins(pts) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  return pts.slice().sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
}
// Passage d'un point de la photo (pixels) à des centimètres ; null si pas étalonné
function versCm(cal) {
  if (!cal) return null;
  if (cal.type === 'coins') {
    const h = homographie(trierCoins(cal.pts), [[0, 0], [cal.w, 0], [cal.w, cal.h], [0, cal.h]]); if (!h) return null;
    return p => { const w = h[6] * p[0] + h[7] * p[1] + h[8]; return [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w]; };
  }
  const px = Math.hypot(cal.pts[1][0] - cal.pts[0][0], cal.pts[1][1] - cal.pts[0][1]); if (!px) return null;
  const s = cal.len / px; return p => [p[0] * s, p[1] * s];
}
// Position d'un point : x depuis la gauche du panneau, y depuis le sol (bas du panneau), en cm
const posSol = (vc, cal, p) => { const c = vc(p); return [c[0], cal.h - c[1]]; };
// Appareil du plan (grille créée depuis la maquette) le plus proche d'un point mesuré, à moins de 15 cm : { nom, ex, ey } = position attendue sur le mur
function appareilProche(cal, c) {
  const co = D && D.cotes; if (!co || !cal || cal.pan == null) return null;
  const pan = arr(co.pans)[cal.pan]; if (!pan) return null;
  let best = null;
  for (const it of arr(co.items)) {
    if (it.x < pan.x - 1 || it.x > pan.x + pan.w + 1 || it.y < pan.y - 1 || it.y > pan.y + pan.h + 1) continue;
    const ex = it.x - pan.x, ey = it.y - pan.y, dd = Math.hypot(ex - c[0], ey - c[1]);
    if (!best || dd < best.dd) best = { nom: it.nom, ex, ey, dd };
  }
  return best && best.dd <= 15 ? best : null;
}
const MAX_MESURES = 3;   // au-delà, la plus ancienne disparaît (la liste ne prend pas toute la place)
const limiterMesures = d => { while (d.items.length > MAX_MESURES) d.items.shift(); };
const donneesMesure = () => cur.mesures[M.chemin];
function ouvrirMesure(chemin, url) {
  cur.mesures = (cur.mesures && typeof cur.mesures === 'object') ? cur.mesures : {};
  if (!cur.mesures[chemin]) cur.mesures[chemin] = { cal: null, items: [] };
  M = { chemin, nw: 0, nh: 0, zoom: 1, mode: cur.mesures[chemin].cal ? 'dist' : 'coins', pend: [] };
  const im = $('mImg');
  im.onload = () => { M.nw = im.naturalWidth; M.nh = im.naturalHeight; $('mSvg').setAttribute('viewBox', '0 0 ' + M.nw + ' ' + M.nh); ajusterZoom(); dessinerMesure(); };
  im.src = url; $('mesure').classList.add('on'); majBarreMesure();
}
function fermerMesure() { $('mesure').classList.remove('on'); M = null; }
function ajusterZoom() {
  if (!M || !M.nw) return;
  const base = Math.min($('mScroll').clientWidth, (window.innerHeight * 0.62) * M.nw / M.nh);
  $('mImg').style.width = Math.round(base * M.zoom) + 'px';
}
function majBarreMesure() {
  const d = donneesMesure(), ok = !!(d && d.cal);
  document.querySelectorAll('#mesure [data-m]').forEach(b => { b.classList.toggle('on', b.dataset.m === M.mode); if (b.dataset.m === 'dist' || b.dataset.m === 'pt') b.disabled = !ok || (b.dataset.m === 'pt' && d.cal.type !== 'coins'); });
  const n = M.pend.length;
  $('mAide').textContent = ({
    coins: 'Cliquez les 4 coins du panneau, dans n\'importe quel ordre (' + n + '/4). Ensuite vous donnez sa largeur (gauche-droite) et sa hauteur (haut-bas) : la perspective est corrigée.',
    regle: 'Cliquez les 2 extrémités d\'une longueur connue (mètre, panneau…) (' + n + '/2). La photo doit être prise bien de face.',
    dist: 'Cliquez les 2 extrémités de la distance à mesurer (' + n + '/2).',
    pt: 'Cliquez le point à repérer (centre d\'une boîte, d\'un appareil…) : sa position est donnée depuis la gauche et depuis le sol' + (D && D.cotes ? ', et comparée automatiquement à l\'appareil du plan le plus proche (écart toléré : ' + TOL_CM + ' cm).' : ' (bas du panneau).')
  })[M.mode] + (ok ? '' : '  → Commencez par l\'étalonnage ①.');
}
function dessinerMesure() {
  if (!M || !M.nw) return;
  const d = donneesMesure(), vc = versCm(d.cal), svg = $('mSvg'), k = M.nw / ($('mImg').getBoundingClientRect().width || M.nw);
  const px = v => (v * k).toFixed(2);
  let s = '';
  const pt = (p, c, l) => `<circle cx="${p[0]}" cy="${p[1]}" r="${px(6)}" fill="${c}" stroke="#000" stroke-width="${px(1.5)}"/>` + (l ? `<text x="${p[0] + 9 * k}" y="${p[1] - 9 * k}" font-size="${px(14)}" fill="#fff" stroke="#000" stroke-width="${px(3)}" paint-order="stroke" font-weight="bold">${l}</text>` : '');
  const txt = (p, t, c) => `<text x="${p[0]}" y="${p[1] - 10 * k}" font-size="${px(15)}" fill="${c}" stroke="#000" stroke-width="${px(3.5)}" paint-order="stroke" font-weight="bold" text-anchor="middle">${t}</text>`;
  if (d.cal) {
    const P = d.cal.type === 'coins' ? trierCoins(d.cal.pts) : d.cal.pts;
    s += `<polyline points="${P.map(p => p.join(',')).join(' ')}${d.cal.type === 'coins' ? ' ' + P[0].join(',') : ''}" fill="none" stroke="#2196F3" stroke-width="${px(2)}" stroke-dasharray="${px(8)} ${px(5)}"/>`;
    P.forEach(p => { s += pt(p, '#2196F3'); });
  }
  M.pend.forEach((p, i) => { s += pt(p, '#FFC107', String(i + 1)); });
  d.items.forEach((it, i) => {
    if (it.t === 'd') {
      const mid = [(it.a[0] + it.b[0]) / 2, (it.a[1] + it.b[1]) / 2], a = vc(it.a), b = vc(it.b), dist = Math.hypot(a[0] - b[0], a[1] - b[1]), at = lireNb(it.att);
      const ok = at == null ? null : Math.abs(dist - at) <= TOL_CM + 1e-9, col = ok == null ? '#FFEB3B' : ok ? '#69F0AE' : '#FF5252';
      s += `<line x1="${it.a[0]}" y1="${it.a[1]}" x2="${it.b[0]}" y2="${it.b[1]}" stroke="${col}" stroke-width="${px(3)}"/>` + pt(it.a, col) + pt(it.b, col) + txt(mid, (i + 1) + ' : ' + cm(dist) + ' cm' + (at == null ? '' : ' (attendu ' + cm(at) + ')'), col);
    } else {
      const c = posSol(vc, d.cal, it.a), ax = lireNb(it.attx), ay = lireNb(it.atty), bon = (ax == null || Math.abs(c[0] - ax) <= TOL_CM + 1e-9) && (ay == null || Math.abs(c[1] - ay) <= TOL_CM + 1e-9), col = (ax == null && ay == null) ? '#FFEB3B' : bon ? '#69F0AE' : '#FF5252';
      s += `<line x1="${it.a[0] - 12 * k}" y1="${it.a[1]}" x2="${it.a[0] + 12 * k}" y2="${it.a[1]}" stroke="${col}" stroke-width="${px(2.5)}"/><line x1="${it.a[0]}" y1="${it.a[1] - 12 * k}" x2="${it.a[0]}" y2="${it.a[1] + 12 * k}" stroke="${col}" stroke-width="${px(2.5)}"/>` + txt(it.a, (i + 1) + ' : ' + (it.nom ? it.nom + ' · ' : '') + 'x ' + cm(c[0]) + ' · hauteur ' + cm(c[1]), col);
    }
  });
  svg.innerHTML = s;
  dessinerListeMesures();
}
function dessinerListeMesures() {
  const d = donneesMesure(), vc = versCm(d.cal), L = $('mListe'); L.innerHTML = '';
  if (!d.items.length) { L.appendChild(el('p', 'mvide', d.cal ? 'Aucune mesure pour le moment.' : '')); return; }
  const champ = (it, cle, lib) => { const i = document.createElement('input'); i.type = 'text'; i.inputMode = 'decimal'; i.size = 5; i.value = it[cle] == null ? '' : it[cle]; i.setAttribute('aria-label', lib); i.onchange = () => { it[cle] = i.value.trim(); modifie(); dessinerMesure(); }; return i; };
  d.items.forEach((it, n) => {
    const l = el('div', 'mligne'); l.appendChild(el('b', null, (n + 1) + '. '));
    if (it.t === 'd') {
      const a = vc(it.a), b = vc(it.b), dist = Math.hypot(a[0] - b[0], a[1] - b[1]), at = lireNb(it.att);
      l.appendChild(document.createTextNode('Distance ' + cm(dist) + ' cm — attendu : ')); l.appendChild(champ(it, 'att', 'Valeur attendue en cm')); l.appendChild(document.createTextNode(' cm'));
      if (at != null) { const e = dist - at, ok = Math.abs(e) <= TOL_CM + 1e-9; l.appendChild(el('span', ok ? 'mok' : 'mko', ' ' + (ok ? '✔' : '✘') + ' écart ' + (e > 0 ? '+' : '') + cm(e) + ' cm')); }
    } else {
      const c = posSol(vc, d.cal, it.a), ax = lireNb(it.attx), ay = lireNb(it.atty);
      l.appendChild(document.createTextNode((it.nom ? it.nom + ' : ' : (D && D.cotes ? '⚠ aucun appareil du plan à moins de 15 cm — ' : 'Position : ')) + cm(c[0]) + ' cm de la gauche, ' + cm(c[1]) + ' cm du sol — attendu : ')); l.appendChild(champ(it, 'attx', 'Position attendue depuis la gauche en cm')); l.appendChild(document.createTextNode(' / ')); l.appendChild(champ(it, 'atty', 'Position attendue depuis le sol en cm'));
      if (ax != null || ay != null) { const ex = ax == null ? 0 : c[0] - ax, ey = ay == null ? 0 : c[1] - ay, ok = Math.abs(ex) <= TOL_CM + 1e-9 && Math.abs(ey) <= TOL_CM + 1e-9; l.appendChild(el('span', ok ? 'mok' : 'mko', ' ' + (ok ? '✔' : '✘') + (ax == null ? '' : ' Δx ' + (ex > 0 ? '+' : '') + cm(ex)) + (ay == null ? '' : ' Δhauteur ' + (ey > 0 ? '+' : '') + cm(ey)) + ' cm')); }
    }
    const x = el('button', 'mdel', '×'); x.type = 'button'; x.title = 'Supprimer cette mesure'; x.onclick = () => { d.items.splice(n, 1); modifie(); dessinerMesure(); }; l.appendChild(x);
    L.appendChild(l);
  });
}
function clicMesure(e) {
  if (!M || !M.nw) return;
  const r = $('mImg').getBoundingClientRect(), p = [Math.round((e.clientX - r.left) / r.width * M.nw), Math.round((e.clientY - r.top) / r.height * M.nh)], d = donneesMesure();
  if (p[0] < 0 || p[1] < 0 || p[0] > M.nw || p[1] > M.nh) return;
  M.pend.push(p);
  if (M.mode === 'coins' && M.pend.length === 4) {
    const co = (D && D.cotes && arr(D.cotes.pans).length) ? D.cotes : null;
    if (co) {   // grille créée depuis la maquette : on connaît les murs et la position attendue de chaque appareil
      let k = 0;
      if (co.pans.length > 1) { const r = lireNb(prompt('Quel mur est sur la photo ?\n' + co.pans.map((p, i) => (i + 1) + ' = ' + p.nom + ' (' + p.w + ' × ' + p.h + ' cm)').join('\n'), d.cal && d.cal.pan != null ? d.cal.pan + 1 : 1)); k = (r >= 1 && r <= co.pans.length) ? Math.round(r) - 1 : -1; }
      if (k >= 0) { const p = co.pans[k]; d.cal = { type: 'coins', pts: trierCoins(M.pend), w: p.w, h: p.h, pan: k }; M.mode = 'pt'; modifie(); }
    } else {
      const w = lireNb(prompt('Largeur du panneau, de gauche à droite (en cm) :', d.cal && d.cal.w || '')), h = w && lireNb(prompt('Hauteur du panneau, de haut en bas (en cm) :', d.cal && d.cal.h || ''));
      if (w > 0 && h > 0) { d.cal = { type: 'coins', pts: trierCoins(M.pend), w, h }; M.mode = 'dist'; modifie(); }
    }
    M.pend = [];
  } else if (M.mode === 'regle' && M.pend.length === 2) {
    const l = lireNb(prompt('Longueur réelle entre ces 2 points (en cm) :', d.cal && d.cal.len || ''));
    if (l > 0) { d.cal = { type: 'regle', pts: M.pend, len: l }; M.mode = 'dist'; modifie(); }
    M.pend = [];
  } else if (M.mode === 'dist' && M.pend.length === 2) { d.items.push({ t: 'd', a: M.pend[0], b: M.pend[1], att: '' }); limiterMesures(d); M.pend = []; modifie(); }
  else if (M.mode === 'pt') {
    const m = appareilProche(d.cal, posSol(versCm(d.cal), d.cal, p));   // l'appareil du plan le plus proche donne la position attendue
    d.items.push({ t: 'p', a: p, attx: m ? String(Math.round(m.ex * 10) / 10) : '', atty: m ? String(Math.round(m.ey * 10) / 10) : '', nom: m ? m.nom : '' }); limiterMesures(d);
    M.pend = []; modifie();
  }
  majBarreMesure(); dessinerMesure();
}
document.querySelectorAll('#mesure [data-m]').forEach(b => { b.onclick = () => { if (!M || b.disabled) return; M.mode = b.dataset.m; M.pend = []; majBarreMesure(); dessinerMesure(); }; });
// Zoom sur l'image seule, centré sur le point visé (cx, cy en pixels écran)
function zoomerImage(f, cx, cy) {
  if (!M || !M.nw) return;
  const sc = $('mScroll'), im = $('mImg'), r = im.getBoundingClientRect(), px = (cx - r.left) / r.width, py = (cy - r.top) / r.height;
  M.zoom = Math.max(1, Math.min(12, M.zoom * f)); ajusterZoom();
  const r2 = im.getBoundingClientRect(); sc.scrollLeft += r2.left + px * r2.width - cx; sc.scrollTop += r2.top + py * r2.height - cy;
  dessinerMesure();
}
document.querySelectorAll('#mesure [data-z]').forEach(b => { b.onclick = () => { const r = $('mScroll').getBoundingClientRect(); zoomerImage(b.dataset.z === '1' ? 1.5 : 1 / 1.5, r.left + r.width / 2, r.top + r.height / 2); }; });
$('mScroll').addEventListener('wheel', e => { if (!M) return; e.preventDefault(); zoomerImage(e.deltaY < 0 ? 1.25 : 1 / 1.25, e.clientX, e.clientY); }, { passive: false });   // molette (et Ctrl + molette) : zoom de l'image
// Déplacement dans l'image zoomée : clic molette maintenu + glisser
let glisse = null;
$('mScroll').addEventListener('mousedown', e => { if (e.button !== 1) return; e.preventDefault(); const sc = $('mScroll'); glisse = { x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop }; sc.style.cursor = 'grabbing'; $('mWrap').style.cursor = 'grabbing'; });
window.addEventListener('mousemove', e => { if (!glisse) return; const sc = $('mScroll'); sc.scrollLeft = glisse.l - (e.clientX - glisse.x); sc.scrollTop = glisse.t - (e.clientY - glisse.y); });
window.addEventListener('mouseup', () => { if (!glisse) return; glisse = null; $('mScroll').style.cursor = ''; $('mWrap').style.cursor = ''; });
$('mScroll').addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
let pincement = null;
const ecart2 = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$('mScroll').addEventListener('touchstart', e => { pincement = e.touches.length === 2 ? ecart2(e.touches) : null; }, { passive: true });
$('mScroll').addEventListener('touchmove', e => { if (e.touches.length !== 2 || !pincement) return; e.preventDefault(); const d = ecart2(e.touches); zoomerImage(d / pincement, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); pincement = d; }, { passive: false });
$('mScroll').addEventListener('touchend', () => { pincement = null; });
$('mWrap').onclick = clicMesure;
$('mesure').querySelector('.mx').onclick = fermerMesure;
window.addEventListener('resize', () => { if (M) { ajusterZoom(); dessinerMesure(); } });
