/* =====================================================================
   Vue 3D du box de « Schémas de maquettes » (three.js r128).
   Le dessin à plat (plan développé : murs côte à côte, plafond au-dessus du mur du fond) est replié en 3D :
   murs en apparent (planche) ou encastrés (cloison), appareillage (modèles Blender, appareillage.glb), gaines, goulottes et tubes.
   Usage : Vue3DBox.ouvrir({ doc, chemin: l => [{x, y}…], enc: item => bool })
   Unité de la scène : 1 = 1 cm. Repère : x droite, y haut, z vers l'observateur (mur du fond en z = 0).
   ===================================================================== */
(function (global) {
  'use strict';
  let T = null, pret = null, modeles = null, dlg = null, ctl = null;

  const charger = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible : ' + src)); document.head.appendChild(s); });
  function init() {
    if (!pret) pret = charger('vendor/three.min.js').then(() => charger('vendor/OrbitControls.js')).then(() => {
      T = global.THREE;
      const g = global.LecteurGLB.lire(global.APPAREILLAGE_GLB, T, {});
      modeles = {}; g.traverse(o => { if (o.name && o.name.startsWith('d_') && !modeles[o.name]) modeles[o.name] = o; });
    });
    return pret;
  }

  // appareil -> [modèle, largeur et hauteur du modèle (cm), monté directement (sans boîtier de saillie)]
  const MODELE = {
    pc: ['d_prise', 8, 8], ps: ['d_prise', 8, 8], pcc: ['d_prise', 8, 8], sa: ['d_inter', 8, 8], va: ['d_inter', 8, 8], da: ['d_inter', 8, 8], dvv: ['d_inter', 8, 8], pm: ['d_inter', 8, 8], pm6: ['d_inter', 8, 8], ivr: ['d_inter', 8, 8],
    bp: ['d_bp', 8, 8], rj: ['d_rj', 8, 8], dcl: ['d_dcl', 7, 7, 1], det: ['d_det', 8, 8, 1], bd: ['d_bd', 8, 8, 1], tableau: ['d_tableau', 24, 30, 1], tl: ['d_modul', 6, 9, 1], mn: ['d_modul', 6, 9, 1], ct: ['d_modul', 6, 9, 1], pcm: ['d_modul', 6, 9, 1],
    son: ['d_boite', 10, 8, 1], vmc: ['d_boite', 10, 8, 1], vr: ['d_boite', 10, 8, 1], autre: ['d_boite', 10, 8, 1], rad: ['d_boite', 10, 8, 1], th: ['d_inter', 8, 8],
  };
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // repère de chaque pan dans la scène : O = position 3D du coin (x, y) du pan à plat ; ex, ey = sens du dessin ; n = normale vers l'intérieur du box
  // Angles entre murs : a1 (mur gauche / mur du fond, ou mur 1 / mur 2) et a2 (mur du fond / mur droit), en degrés, 90 par défaut.
  // L'angle est celui de l'intérieur du box. Le plafond suit : ses côtés sont les sommets des murs, il est déformé pour les rejoindre.
  function reperes(b) {
    const t = b.type || 'mur', rad = d => (d == null || isNaN(d) ? 90 : d) * Math.PI / 180, up = V(0, 1, 0);
    const rigide = (O, ex) => ({ O, ex, ey: up.clone(), n: ex.clone().cross(up) });
    if (t === 'mur') return [rigide(V(0, 0, 0), V(1, 0, 0))];
    const a1 = rad(b.a1), a2 = rad(b.a2);
    if (t === '2') return [rigide(V(0, 0, 0), V(1, 0, 0)), rigide(V(b.l1, 0, 0), V(-Math.cos(a1), 0, Math.sin(a1)))];
    const dG = V(Math.cos(a1), 0, Math.sin(a1)), dD = V(-Math.cos(a2), 0, Math.sin(a2));           // direction des murs latéraux, depuis les coins du mur du fond
    const r = [rigide(dG.clone().multiplyScalar(b.l1), dG.clone().negate()), rigide(V(0, 0, 0), V(1, 0, 0)), rigide(V(b.l2, 0, 0), dD)];
    if (t === '3p') {
      const H = b.hauteur, PG = dG.clone().multiplyScalar(b.l1), PD = V(b.l2, 0, 0).addScaledVector(dD, b.l3), n = V(0, -1, 0);
      r.push({
        pts: [V(0, H, 0), V(b.l2, H, 0), PD.clone().setY(H), PG.clone().setY(H)],                       // contour du plafond (vue de dessus, sens trigonométrique inversé)
        map(u, v) {                                                                                         // (u, v) du plan à plat -> point du plafond (interpolation entre le bord du fond et le bord avant)
          const s = b.l2 ? u / b.l2 : 0, t2 = b.prof ? v / b.prof : 0;
          const B0 = V(u, H, 0), F0 = PG.clone().lerp(PD, s).setY(H), pos = B0.clone().lerp(F0, t2);
          const ex = V(1, 0, 0).lerp(PD.clone().sub(PG).divideScalar(b.l2 || 1), t2).normalize(), ey = n.clone().cross(ex).normalize();
          return { pos, ex, ey, n };
        },
      });
    }
    return r;
  }

  function etiquette(texte) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(2, 8, 124, 48); g.strokeStyle = '#222'; g.lineWidth = 3; g.strokeRect(2, 8, 124, 48);
    g.fillStyle = '#111'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texte, 64, 33);
    const m = new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthTest: false, transparent: true });
    const s = new T.Sprite(m); s.scale.set(9, 4.5, 1); s.renderOrder = 10; return s;
  }

  function construire(ctx) {
    const doc = ctx.doc, B = doc.board, pans = B.pans || [{ nom: 'Mur', x: 0, y: 0, w: B.w, h: B.h, mode: doc.mode }], rep = reperes(B);
    const scene = new T.Scene(), racine = new T.Group(); scene.add(racine);
    const frame = (p, i) => {                                       // position 3D et repère local (ex, ey, n) d'un point du dessin à plat
      const r = rep[i], q = pans[i];
      if (r.map) return r.map(p.x - q.x, p.y - q.y);
      return { pos: r.O.clone().addScaledVector(r.ex, p.x - q.x).addScaledVector(r.ey, p.y - q.y), ex: r.ex, ey: r.ey, n: r.n };
    };
    const to3 = (p, i) => frame(p, i).pos;
    const panAt = (x, y) => {
      let best = 0, bd = Infinity;
      pans.forEach((q, i) => { const cx = Math.max(q.x, Math.min(q.x + q.w, x)), cy = Math.max(q.y, Math.min(q.y + q.h, y)), d = Math.hypot(cx - x, cy - y); if (d < bd) { bd = d; best = i; } });
      return best;
    };
    const base = (i, pos) => new T.Matrix4().makeBasis(rep[i].ex, rep[i].ey, rep[i].n).setPosition(pos);
    const mat = (c, rug = .6, extra) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: rug, metalness: 0 }, extra || {}));
    const MAT_APP = mat(0xc9a26a, .85), MAT_ENC = mat(0xe8e5de, .9), MAT_TRANCHE = mat(0x8c7a5a, .9);
    const groupeLiaisons = new T.Group(), groupeRepères = new T.Group(), groupePlafond = new T.Group();
    racine.add(groupeLiaisons, groupeRepères);

    // murs : planche (apparent) ou cloison (encastré)
    const bbox = new T.Box3();
    pans.forEach((q, i) => {
      const enc = q.mode === 'encastre', ep = enc ? 8 : 1.8, r = rep[i];
      let m;
      if (r.map) {                                                // plafond : dalle dont le contour rejoint les sommets des murs (même quand les angles ne sont pas droits)
        const sh = new T.Shape(); r.pts.forEach((p, k) => k ? sh.lineTo(p.x, p.z) : sh.moveTo(p.x, p.z));
        const geo = new T.ExtrudeGeometry(sh, { depth: ep, bevelEnabled: false }); geo.rotateX(Math.PI / 2);
        m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: enc ? 0xe8e5de : 0xc9a26a, roughness: .85, side: T.DoubleSide }));
        m.position.y = r.pts[0].y + ep;                           // la dalle est au-dessus du haut des murs
      } else {
        m = new T.Mesh(new T.BoxGeometry(q.w, q.h, ep), enc ? MAT_ENC : MAT_APP);
        m.applyMatrix4(base(i, r.O.clone().addScaledVector(r.ex, q.w / 2).addScaledVector(r.ey, q.h / 2).addScaledVector(r.n, -ep / 2)));
      }
      (q.nom === 'Plafond' ? groupePlafond : racine).add(m); bbox.expandByObject(m);
      // petit repère du nom du mur, collé en haut du pan
      const e = etiquette(q.nom.replace('Mur ', '')); e.scale.set(14, 7, 1);
      const centre = frame({ x: q.x + q.w / 2, y: q.y + (r.map ? q.h / 2 : q.h - 4) }, i); e.position.copy(centre.pos).addScaledVector(centre.n, 1.5); (q.nom === 'Plafond' ? groupePlafond : groupeRepères).add(e);
    });
    racine.add(groupePlafond);
    // sol
    const lo = bbox.min, hi = bbox.max, sol = new T.Mesh(new T.PlaneGeometry(hi.x - lo.x + 20, hi.z - lo.z + 20), mat(ctx.impression ? 0xdfe3e8 : 0x3a424b, 1, { transparent: true, opacity: .55, side: T.DoubleSide }));
    sol.rotation.x = -Math.PI / 2; sol.position.set((lo.x + hi.x) / 2, -.2, (lo.z + hi.z) / 2); racine.add(sol);
    const grille = new T.GridHelper(Math.max(hi.x - lo.x, hi.z - lo.z) + 20, Math.round((Math.max(hi.x - lo.x, hi.z - lo.z) + 20) / 10), ctx.impression ? 0xb8c0c8 : 0x667788, ctx.impression ? 0xd5dae0 : 0x4a5560); grille.position.set((lo.x + hi.x) / 2, 0, (lo.z + hi.z) / 2); racine.add(grille);

    // appareillage
    for (const it of doc.items) {
      if (it.type === 'te' || it.type === 'fin' || it.type === 'vide') continue;
      const i = panAt(it.x, it.y), enc = pans[i].mode === 'encastre', g = new T.Group();
      const F = frame({ x: it.x, y: it.y }, i); g.applyMatrix4(new T.Matrix4().makeBasis(F.ex, F.ey, F.n).setPosition(F.pos));
      let lift = 0;
      if (it.type === 'trou') {
        const d = new T.Mesh(new T.CircleGeometry(3.35, 28), mat(0x15181c, 1)); d.position.z = .08; g.add(d);
        const an = new T.Mesh(new T.RingGeometry(3.35, 3.9, 28), mat(0xcfcfcf, .5)); an.position.z = .1; g.add(an);
      } else if (it.type === 'sortie') {
        const b = new T.Mesh(new T.BoxGeometry(it.w || 4.6, it.h || 4.6, 3), mat(0xf4f4f4, .5)); b.position.z = 1.5; g.add(b);
      } else {
        const m = MODELE[it.type] || MODELE.autre, mod = modeles[m[0]]; if (!mod) continue;
        const dev = mod.clone(true); dev.scale.set((it.w || m[1]) / m[1], (it.h || m[2]) / m[2], 1);
        if (!enc && !m[3]) { const bt = modeles.d_boitier.clone(true); bt.scale.set((it.w || m[1]) / 8.6 * 1.0, (it.h || m[2]) / 8.6 * 1.0, 1); g.add(bt); lift = 3.2; }
        dev.position.z = lift; g.add(dev);
      }
      racine.add(g);
      if (it.label) { const e = etiquette(it.label); e.position.copy(to3({ x: it.x, y: it.y + (it.h || 8) / 2 + 3.5 }, i)).addScaledVector(F.n, lift + 3.5); groupeRepères.add(e); }
    }

    // liaisons : tubes (IRL, ICTA, câble) ou goulottes, suivant le tracé du dessin ; l'ICTA encastré est montré à plat sur le mur (gaine dans la cloison)
    const COUL = { irl: 0x7d8793, icta: 0xe8742a, cable: 0x1d1d1d, goulotte: 0xf4f4f4, cdc: 0xb9c0c7 };

    // Goulotte continue : une seule pièce le long du tracé, avec des angles coupés en onglet (comme une vraie goulotte), un fond gris et un couvercle blanc plus étroit.
    // Un ruban à section rectangulaire est tendu entre les points ; à chaque coude, les deux côtés se rejoignent sur la bissectrice (onglet).
    function ruban(P, n, largeur, hauteur, couleur, rug) {
      const Q = P.filter((p, k) => !k || p.distanceTo(P[k - 1]) > .05);
      if (Q.length < 2) return;
      const seg = [], cote = [];
      for (let k = 0; k < Q.length - 1; k++) { const t = Q[k + 1].clone().sub(Q[k]).normalize(); seg.push(t); cote.push(n.clone().cross(t).normalize()); }
      const m = Q.map((p, j) => {                                       // décalage latéral au sommet j (1/2 largeur), allongé aux coudes pour rester à largeur constante
        if (j === 0) return cote[0].clone();
        if (j === Q.length - 1) return cote[cote.length - 1].clone();
        const b = cote[j - 1].clone().add(cote[j]); if (b.lengthSq() < 1e-6) return cote[j].clone();
        b.normalize(); const c = Math.max(.25, b.dot(cote[j])); return b.multiplyScalar(1 / c);
      });
      const pos = [], quad = (a, b, c, d) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      const lo = Q.map((p, j) => [p.clone().addScaledVector(m[j], largeur / 2), p.clone().addScaledVector(m[j], -largeur / 2)]);
      const hi = lo.map(([a, b]) => [a.clone().addScaledVector(n, hauteur), b.clone().addScaledVector(n, hauteur)]);
      for (let j = 0; j < Q.length - 1; j++) {
        quad(hi[j][0], hi[j][1], hi[j + 1][1], hi[j + 1][0]);           // dessus
        quad(lo[j][0], hi[j][0], hi[j + 1][0], lo[j + 1][0]);           // flanc gauche
        quad(lo[j][1], lo[j + 1][1], hi[j + 1][1], hi[j][1]);           // flanc droit
      }
      const e = Q.length - 1;
      quad(lo[0][0], lo[0][1], hi[0][1], hi[0][0]); quad(lo[e][0], hi[e][0], hi[e][1], lo[e][1]);   // bouts
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
      groupeLiaisons.add(new T.Mesh(geo, new T.MeshStandardMaterial({ color: couleur, roughness: rug, metalness: 0, side: T.DoubleSide })));
      return { Q, m, hi, seg };
    }
    function goulotte(pts, dim) {                                      // pts : points {p, i} du tracé (peut traverser plusieurs murs : une pièce par mur)
      const d = dim.match(/(\d+)\s*[x×]\s*(\d+)/), wd = d ? +d[1] / 10 : 4, ep = d ? +d[2] / 10 : 1.6;
      const trait = mat(0x6b7077, .8);
      for (let a = 0; a < pts.length;) {
        let b = a; while (b + 1 < pts.length && pts[b + 1].i === pts[a].i) b++;
        const run = pts.slice(a, b + 1).map(q => q.p), n = rep[pts[a].i].n || V(0, -1, 0);
        if (run.length >= 2) {
          const base = ruban(run, n, wd, ep, 0xcfd2d6, .6), cov = ruban(run, n, wd * .62, ep + .12, 0xfbfbfb, .45);
          if (cov) {                                                   // traits de coupe d'angle sur le couvercle et le fond, à chaque coude
            for (let j = 1; j < cov.Q.length - 1; j++) {
              const turn = 1 - cov.seg[j - 1].dot(cov.seg[j]); if (turn < .02) continue;
              for (const rk of [cov, base]) {
                const L = rk.hi[j][0].clone().addScaledVector(n, .03), R = rk.hi[j][1].clone().addScaledVector(n, .03);
                const ln = new T.Mesh(new T.BoxGeometry(L.distanceTo(R), .1, .06), trait), mid = L.clone().add(R).multiplyScalar(.5), dir = R.clone().sub(L).normalize();
                ln.applyMatrix4(new T.Matrix4().makeBasis(dir, n.clone().cross(dir).normalize(), n).setPosition(mid)); groupeLiaisons.add(ln);
              }
            }
          }
        }
        a = b + 1;                                                     // mur suivant : nouvelle pièce
      }
    }
    for (const l of doc.links) {
      const P = ctx.chemin(l); if (!P || P.length < 2) continue;
      const pts = [];
      for (let k = 0; k < P.length; k++) {
        const a = P[k], ia = panAt(a.x, a.y);
        if (k > 0) {
          const b0 = P[k - 1], ib = panAt(b0.x, b0.y);
          if (ib !== ia) {                                         // le tracé change de mur : points intermédiaires pour passer l'angle
            const N = Math.max(2, Math.ceil(Math.hypot(a.x - b0.x, a.y - b0.y)));
            let prev = ib;
            for (let s = 1; s < N; s++) {
              const x = b0.x + (a.x - b0.x) * s / N, y = b0.y + (a.y - b0.y) * s / N, is = panAt(x, y);
              if (is !== prev) { pts.push({ p: to3({ x: Math.max(pans[prev].x, Math.min(pans[prev].x + pans[prev].w, x)), y: Math.max(pans[prev].y, Math.min(pans[prev].y + pans[prev].h, y)) }, prev), i: prev }); prev = is; pts.push({ p: to3({ x: Math.max(pans[is].x, Math.min(pans[is].x + pans[is].w, x)), y: Math.max(pans[is].y, Math.min(pans[is].y + pans[is].h, y)) }, is), i: is }); }
            }
          }
        }
        { const pc = { x: Math.max(pans[ia].x, Math.min(pans[ia].x + pans[ia].w, a.x)), y: Math.max(pans[ia].y, Math.min(pans[ia].y + pans[ia].h, a.y)) }, F0 = frame(pc, ia);   // chapeau de gendarme : le tube passe par-dessus celui qu'il croise (a.h = hauteur en cm)
          pts.push({ p: F0.pos.clone().addScaledVector(F0.n, pans[ia].mode === 'encastre' ? 0 : (a.h || 0)), i: ia }); }
      }
      const kind = l.kind || 'irl', dim = String(l.dim || '20'), couleur = COUL[kind] || 0x888888;
      if (kind === 'goulotte') { goulotte(pts, dim); continue; }        // goulotte : une pièce continue, coudes en onglet
      for (let k = 1; k < pts.length; k++) {
        const A = pts[k - 1], Bp = pts[k], i = Bp.i, enc = pans[i].mode === 'encastre', n = rep[i].n || V(0, -1, 0);
        const dir = Bp.p.clone().sub(A.p); const len = dir.length(); if (len < .05) continue; dir.normalize();
        let ep = 1, wd = 2;                                         // épaisseur (cm), largeur (cm)
        if (kind === 'goulotte' || kind === 'cdc') { const m = dim.match(/(\d+)\s*[x×]\s*(\d+)/); wd = m ? +m[1] / 10 : 4; ep = m ? +m[2] / 10 : 1.6; } else { wd = ep = Math.max(.5, (parseFloat(dim.replace(',', '.')) || 20) / 10); if (kind === 'cable') wd = ep = .6; }
        const mt = enc ? mat(couleur, .5, { transparent: true, opacity: .55 }) : mat(couleur, .55);
        if (kind === 'cdc') {                                       // chemin de câbles en fil (treillis galvanisé en U), tenu à 2 cm du mur
          const side = n.clone().cross(dir).normalize(), loc = (u, s, h) => A.p.clone().addScaledVector(dir, u).addScaledVector(side, s).addScaledVector(n, h);
          const metal = mat(0xc4cbd2, .3, { metalness: .8 }), R = .18, H0 = 2, H1 = 2 + ep, hw = wd / 2;
          const fil = (p, q) => { const d = q.clone().sub(p), L = d.length(); if (L < .01) return; const m = new T.Mesh(new T.CylinderGeometry(R, R, L, 5), metal); m.position.copy(p).add(q).multiplyScalar(.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); groupeLiaisons.add(m); };
          const nb = Math.max(2, Math.round(wd / 3));
          for (let k = 0; k <= nb; k++) { const s = -hw + wd * k / nb; fil(loc(0, s, H0), loc(len, s, H0)); }        // fils longitudinaux du fond
          for (const sg of [-1, 1]) { fil(loc(0, sg * hw, H1), loc(len, sg * hw, H1)); fil(loc(0, sg * hw, (H0 + H1) / 2), loc(len, sg * hw, (H0 + H1) / 2)); }   // fils de rive (haut et milieu)
          const pas = Math.max(3.5, len / Math.round(len / 5));
          for (let u = 0; u <= len + .01; u += pas) { fil(loc(u, -hw, H1), loc(u, -hw, H0)); fil(loc(u, -hw, H0), loc(u, hw, H0)); fil(loc(u, hw, H0), loc(u, hw, H1)); }   // fils transversaux en U
        } else {
          const r = enc ? .35 : ep / 2, c = new T.Mesh(new T.CylinderGeometry(r, r, len, 10), mt);
          c.quaternion.setFromUnitVectors(V(0, 1, 0), dir); c.position.copy(A.p).add(Bp.p).multiplyScalar(.5).addScaledVector(n, enc ? .2 : r);
          groupeLiaisons.add(c);
          const s = new T.Mesh(new T.SphereGeometry(r, 10, 8), mt); s.position.copy(A.p).addScaledVector(n, enc ? .2 : r); groupeLiaisons.add(s);
        }
      }
    }
    // éclairage
    scene.add(new T.AmbientLight(0xffffff, .5));
    const sun = new T.DirectionalLight(0xffffff, .6); sun.position.set(hi.x * .3, hi.y * 2 + 200, hi.z * 3 + 300); scene.add(sun);
    const fill = new T.DirectionalLight(0xbfd4ff, .3); fill.position.set(-300, 150, 200); scene.add(fill);
    scene.background = new T.Color(ctx.impression ? 0xffffff : 0x1a2028);
    return { scene, centre: V((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2), taille: Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z, 80), groupePlafond, groupeRepères, groupeLiaisons };
  }

  async function ouvrir(ctx) {
    await init();
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'preview'; dlg.id = 'dlg3d';
      dlg.innerHTML = `<div class="pv-bar"><b>Vue 3D du box</b>
        <div class="seg" role="group" aria-label="Point de vue"><button data-v="coin">Coin</button><button data-v="face">Face</button><button data-v="dessus">Dessus</button></div>
        <label class="toggle"><input type="checkbox" id="v3Liaisons" checked> Liaisons</label><label class="toggle"><input type="checkbox" id="v3Reperes" checked> Repères</label><label class="toggle" id="v3PlafL"><input type="checkbox" id="v3Plafond" checked> Plafond</label>
        <span class="pv-msg" id="v3Msg"></span><span class="pv-spacer"></span><button class="btn" id="v3Fermer">Fermer</button></div>
        <div class="pv-body" id="pv3d" style="padding:0;position:relative"></div>`;
      document.body.appendChild(dlg);
      dlg.querySelector('#v3Fermer').onclick = () => dlg.close();
      dlg.addEventListener('close', () => { if (ctl) { cancelAnimationFrame(ctl.raf); ctl.rendu.dispose(); ctl.zone.innerHTML = ''; ctl = null; } });
    }
    const zone = dlg.querySelector('#pv3d'); zone.innerHTML = '';
    dlg.showModal();
    const S = construire(ctx), w = () => zone.clientWidth || 800, h = () => zone.clientHeight || 600;
    const rendu = new T.WebGLRenderer({ antialias: true }); rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); rendu.setSize(w(), h()); zone.appendChild(rendu.domElement); rendu.domElement.style.cssText = 'display:block;width:100%;height:100%';
    const cam = new T.PerspectiveCamera(40, w() / h(), 1, 5000), orb = new T.OrbitControls(cam, rendu.domElement); orb.enableDamping = true; orb.mouseButtons.MIDDLE = T.MOUSE.PAN; orb.target.copy(S.centre);   // clic molette = déplacer, comme sur les autres vues 3D du site
    const vue = nom => {
      const d = S.taille, c = S.centre;
      const p = { coin: V(c.x + d * .9, c.y + d * .55, c.z + d * 1.7), face: V(c.x, c.y, c.z + d * 2.1), dessus: V(c.x, c.y + d * 2.4, c.z + d * .3) }[nom];
      cam.position.copy(p); orb.target.copy(c); orb.update();
    };
    vue('coin');
    dlg.querySelectorAll('[data-v]').forEach(b => b.onclick = () => vue(b.dataset.v));
    const tog = (id, g) => { const e = dlg.querySelector(id); e.onchange = () => { g.visible = e.checked; }; g.visible = e.checked; };
    tog('#v3Liaisons', S.groupeLiaisons); tog('#v3Reperes', S.groupeRepères); tog('#v3Plafond', S.groupePlafond);
    dlg.querySelector('#v3PlafL').style.display = ctx.doc.board.type === '3p' ? '' : 'none';
    dlg.querySelector('#v3Msg').textContent = 'Glisser : tourner · molette : zoom · clic molette ou clic droit : déplacer · murs en apparent = bois, murs encastrés = cloison blanche';
    const c = { zone, rendu, raf: 0, S }; ctl = c;
    const boucle = () => {
      c.raf = requestAnimationFrame(boucle);
      if (zone.clientWidth && (rendu.domElement.width !== Math.round(zone.clientWidth * rendu.getPixelRatio()) || rendu.domElement.height !== Math.round(zone.clientHeight * rendu.getPixelRatio()))) { rendu.setSize(zone.clientWidth, zone.clientHeight); cam.aspect = zone.clientWidth / zone.clientHeight; cam.updateProjectionMatrix(); }
      orb.update(); rendu.render(S.scene, cam);
    };
    boucle();
  }
  // image du box (vue de coin, fond blanc, format 3:2) pour la feuille imprimée ; renvoie { url (PNG), w, h }
  async function image(ctx, largeur) {
    await init();
    const w = largeur || 1200, h = Math.round(w * 2 / 3), S = construire(Object.assign({}, ctx, { impression: true }));
    const rendu = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); rendu.setPixelRatio(1); rendu.setSize(w, h, false);
    const cam = new T.PerspectiveCamera(40, w / h, 1, 5000), d = S.taille, c = S.centre;
    cam.position.set(c.x + d * .85, c.y + d * .55, c.z + d * 1.6); cam.lookAt(c);
    rendu.render(S.scene, cam);
    const url = rendu.domElement.toDataURL('image/png'); rendu.dispose();
    return { url, w, h };
  }
  global.Vue3DBox = { ouvrir, image, debug: () => ctl && ctl.S };
})(window);
