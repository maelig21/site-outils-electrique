
/* ===================================================================
   AJOUT CFA — Bâtiment CFA Bretagne (module séparé, ajouté à la version d'origine)
   1) Programmation réaliste : un appareil importé sort d'usine (15.15.255, sans
      application). Il faut, comme avec ETS, programmer son adresse physique
      (bouton Prog) puis télécharger son application. Ce qui fonctionne est ce
      qui a été téléchargé : une modification non reprogrammée n'a pas d'effet.
   2) Commandes Legrand fidèles aux programmes ETS (A-02F0 : 067571, 078491,
      078496 ; A-039B : 067572) : canaux séparés ou combinés, appui court / long,
      durée d'appui long, volets (toutes les réactions), variation, scènes 8 bits,
      objet « Activer ».
   Le code d'origine n'est touché qu'à quelques points d'accroche, tous repérés
   par le commentaire « AJOUT CFA ». Le reste vient s'ajouter par-dessus
   (Engine.Sim.prototype), sans réécrire le moteur.
   =================================================================== */
const CFA = (() => {
  const E = Engine;
  const FACTORY = '15.15.255';
  let ui = null;            // fonctions de l'interface, fournies par attach()
  let pendingImport = false;
  let pendingAddr = null;   // adresse physique qu'ETS est en train de programmer (attend un appui Prog)
  let busyApp = null;       // téléchargement d'application en cours
  let selPa = null;         // dernier appareil sur lequel on a lancé une action ETS (surbrillance jaune)
  const HILITE = 'box-shadow:0 0 0 3px #ffd707;background:rgba(255,215,7,.12)';

  // ---------------------------------------------------------------- Legrand
  const LG_BASE = { '02F0': [2, 9, 16, 23], '039B': [1, 10, 19, 28] };
  const LG_OFF = { sw: 0, st: 1, en: 2, scene: 3, dimv: 4, val: 5, stop: 6 };
  const LG_NAME = { sw: 'Commutation / Volet Montée-Descente', st: 'Statut de commutation', en: 'Activer', scene: '8-bits scene', dimv: 'Variation', val: 'Value Status / Statut volet', stop: 'Stop volet - lamelles' };
  const lgApp = dev => { const m = String((dev && dev.appId) || '').match(/^M-000B_A-(02F0|039B)/); return m ? m[1] : null; };
  const RE_OPT = [['0', 'Pas de réaction'], ['on', 'On'], ['off', 'Off'], ['tog', 'Fonction bouton poussoir (inversion)']];
  const VCOURT = [['0', 'Pas de réaction'], ['cycstop', 'Montée / Descente / stop cyclique'], ['upstop', 'Montée + stop'], ['downstop', 'Descente + stop'], ['cyc', 'Montée / Descente cyclique'], ['stop', 'Stop'], ['lopen', 'Ouverture lamelles'], ['lclose', 'Fermeture lamelles'], ['up', 'Montée'], ['down', 'Descente']];
  const VLONG = [['0', 'Pas de réaction'], ['up', 'Montée'], ['down', 'Descente'], ['cyc', 'Montée / Descente cyclique'], ['stop', 'Stop'], ['lcyc', 'Ouverture / fermeture cyclique lamelles'], ['lopen', 'Ouverture lamelles'], ['lclose', 'Fermeture lamelles']];
  const LPT = [['0.5', '0,5 seconde'], ['1', '1 seconde'], ['2', '2 secondes'], ['3', '3 secondes'], ['4', '4 secondes'], ['5', '5 secondes'], ['10', '10 secondes']];
  const FN_SEP = [['nu', 'Non utilisé'], ['com', 'Commutation'], ['vol', 'Volet 1-entrée'], ['var', 'Variation'], ['sc', '8-bits scene control']];
  const FN_COMB = [['nu', 'Non utilisé'], ['com', 'Commutation'], ['var', 'Variation'], ['vol', 'Volet 2-entrées']];

  /* Paramètres ETS Legrand (nom anglais du paramètre + valeur brute) → paramètres de simulation */
  function lgParamsFromEts(raw) {
    const ep = {};
    (raw || []).forEach(r => (ep[r.n] = ep[r.n] || []).push(r));
    // Plusieurs paramètres Legrand portent le même nom (séparé / combiné, mode 1 / mode 2) :
    // on garde la variante « canal séparé, mode 1 » sauf pour les paramètres propres au combiné.
    const ALT = /Jointly|\.2D2\.|Mode\.202|Mode 2/;
    const v = (n, comb) => {
      const list = ep[n]; if (!list || !list.length) return null;
      const e = list.find(x => (comb ? ALT.test(x.t) : !ALT.test(x.t))) || list[0];
      const r = parseInt(e.v, 10); return isNaN(r) ? null : String(r);
    };
    const SEP = { 5: 'nu', 0: 'com', 6: 'vol', 4: 'var', 1: 'sc' }, COMB = { 5: 'nu', 11: 'com', 8: 'var', 7: 'vol' }, RE = { 0: '0', 1: 'on', 2: 'off', 3: 'tog' };
    const VS = { 0: '0', 8: 'cycstop', 9: 'upstop', 10: 'downstop', 11: 'cyc', 17: 'stop', 15: 'lopen', 16: 'lclose', 12: 'up', 13: 'down' };
    const VL = { 0: '0', 12: 'up', 13: 'down', 11: 'cyc', 17: 'stop', 14: 'lcyc', 15: 'lopen', 16: 'lclose' }, DL = { 4: 'pm', 5: 'plus', 6: 'moins', 0: 'pm' };
    const LP = { 1: '0.5', 2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '10' };
    const out = [];
    for (let u = 0; u < 4; u++) {
      const g = `G${u + 1}`;
      const p = {
        fn: SEP[v(`Input ${g}, Operation of Input`) ?? 5] || 'nu',
        court: RE[v(`Input ${g}, Switching short push`) ?? 3] || 'tog', long: RE[v(`Input ${g}, Switching long push`) ?? 0] || '0',
        vcourt: VS[v(`Input ${g}, Shutter Reaction on pressing short`) ?? 17] || 'stop', vlong: VL[v(`Input ${g}, Shutter Reaction on pressing long`) ?? 11] || 'cyc',
        vrel: v(`Input ${g}, Long push release `) === '17' ? 'stop' : '0',
        dlong: DL[v(`Input ${g}, Dimming Dimming value on long push`) ?? 4] || 'pm',
        drel: v(`Input ${g}, Dimming Dimming value on push release`) === '0' ? '0' : 'stop',
        scn: v(`Input ${g}, Scene SceneNumber`) ?? '1',
        lpt: LP[v(`Input ${g}, Switching Long Push button action min.`) ?? 1] || '0.5',
        blk: v(`Input ${g}, Blocking`) === '1' ? 'oui' : 'non',
      };
      if (u % 2 === 0) { p.usage = v(`G${u + 1},G${u + 2} UsageType`) === '1' ? 'comb' : 'sep'; p.fnc = COMB[v(`Input G${u + 1}+G${u + 2}, Operation of Input`) ?? 5] || 'nu'; }
      out.push(p);
    }
    return out;
  }
  // canal effectif d'un appui : u = 0..3
  function lgEff(u, all) {
    const b = u - u % 2, pb = (all && all[b]) || {};
    if (pb.usage === 'comb') return u % 2 ? null : (pb.fnc && pb.fnc !== 'nu' ? { fn: pb.fnc, comb: true } : null);
    const fn = all && all[u] && all[u].fn;
    return fn && fn !== 'nu' ? { fn, comb: false } : null;
  }
  const lgObj = (rd, ch, k) => { const app = lgApp(rd.dev); const n = LG_BASE[app][ch] + LG_OFF[k]; return rd.dev.objects.find(o => o.num === n) || null; };

  // ---------------------------------------------------------------- état « programmé » des appareils
  const real = sim => !!(sim.cfg && sim.cfg.cfaReal);
  const isPhys = rd => rd && rd.dev && rd.dev.src === 'projet' && /^\d+\.\d+\.\d+$/.test(rd.pa || '');
  function slot(sim, pa) { const P = sim.cfg.cfaProg = sim.cfg.cfaProg || {}; return (P[pa] = P[pa] || { addr: FACTORY, loaded: null }); }
  // référence matérielle : deux produits Legrand différents peuvent partager le même programme ETS
  const prodKey = dev => `${dev.order || dev.product || ''}|${dev.appId || ''}`;
  // ce qu'ETS télécharge : liaisons, flags et paramètres Legrand
  function image(dev) {
    const objs = {};
    for (const o of dev.objects) objs[o.key] = { links: o.links.slice(), C: !!o.C, R: !!o.R, W: !!o.W, T: !!o.T, U: !!o.U };
    return { from: dev.pa, prod: prodKey(dev), objs, lg: dev.cfaLg ? JSON.parse(JSON.stringify(dev.cfaLg)) : null };
  }
  const same = (a, b) => JSON.stringify([a.objs, a.lg]) === JSON.stringify([b.objs, b.lg]);
  // undefined : programmation réaliste non concernée ; null : pas d'application ; sinon image téléchargée
  function loaded(sim, rd) { if (!real(sim) || !isPhys(rd)) return undefined; return slot(sim, rd.pa).loaded; }
  function status(sim, rd) {
    if (!real(sim) || !isPhys(rd)) return null;
    const sl = slot(sim, rd.pa);
    if (!sl.loaded && sl.addr === FACTORY) return { k: 'usine', txt: `Sortie d'usine (${FACTORY})`, c: 'ko' };
    if (sl.addr !== rd.pa) return { k: 'addr', txt: `Adresse physique ${sl.addr} au lieu de ${rd.pa}`, c: 'ko' };
    if (!sl.loaded) return { k: 'app', txt: 'Application à programmer', c: 'ko' };
    if (sl.loaded.from !== rd.pa) return { k: 'autre', txt: `Contient le programme de ${sl.loaded.from}`, c: 'ko' };
    if (!same(sl.loaded, image(rd.dev))) return { k: 'modif', txt: 'Modifié – à reprogrammer', c: 'warn' };
    return { k: 'ok', txt: 'À jour', c: 'ok' };
  }
  const lgParams = (sim, rd) => { const L = loaded(sim, rd); return (L && L.lg) || rd.dev.cfaLg || []; };
  const devName = rd => `${rd.pa} ${rd.dev.name || rd.dev.product || ''}`.trim();
  function warn(sim, msg) { sim.log({ type: 'sys', src: '⚠ Simulateur', ga: '—', value: msg }); }
  function etsLog(sim, msg) { sim.log({ type: 'sys', src: 'ETS', ga: '—', value: msg }); }

  // ---------------------------------------------------------------- greffes sur le moteur
  const P = E.Sim.prototype;
  const o = { load: P.load, devOff: P.devOff, flagOn: P.flagOn, send: P.send, press: P.press, setProg: P.setProg, readPA: P.readPA, deviceInfo: P.deviceInfo };

  P.load = function (project, cfg, env) {
    for (const d of project.devices) if (lgApp(d) && !d.cfaLg) d.cfaLg = lgParamsFromEts(d.rawParams);
    // volets Zennio : rôle des objets d'après leur numéro (le nom anglais « Percentage Control » n'était pas reconnu)
    const SROLE = { 0: 'move', 1: 'stop', 6: 'pos', 7: 'posStatus', 8: 'slat', 9: 'slatStatus' };
    for (const d of project.devices) if (isZennio(d)) for (const ob of d.objects) { const s = sOff(ob.num); if (s && SROLE[s.k] && !ob.roleOverride) ob.roleOverride = SROLE[s.k]; }
    if (pendingImport) { pendingImport = false; cfg.cfaProg = {}; cfg.cfaReal = true; pendingAddr = null; }
    o.load.call(this, project, cfg, env);
    post(this);
  };
  // appareil sans application : ne fait rien (comme un appareil neuf)
  P.devOff = function (rd) { return o.devOff.call(this, rd) || loaded(this, rd) === null; };

  // ---------------------------------------------------------------- sorties Zennio (MINiBOX…) : scènes, minuterie, clignotement
  // Programme Zennio : chaque sortie individuelle « ido[i] » a 14 objets à partir du n° 5 + 14 × i
  // (0 scènes, 1 On/Off, 2 état, 3 commande commutée, 4 blocage, 5 état blocage, 6 minuterie, 9 clignotement…)
  // et ses paramètres ETS : jusqu'à 10 scènes (numéro + action), minuterie simple, clignotement.
  const isZennio = dev => /^M-0071_/.test((dev && dev.appId) || '') && !/^M-0071_A-(3141|3191)/.test(dev.appId);   // MINiBOX (pas les DIMinBOX)
  const zOff = num => (num == null || num < 5 || num >= 145 ? null : { i: Math.floor((num - 5) / 14), k: (num - 5) % 14 });
  // volets « sba[i] » : 41 objets à partir du n° 345 + 41 × i (0 montée/descente, 1 stop, 5 blocage, 6 position…) ;
  // objet n° 341 « [Shutter] Scenes » commun à tous les volets
  const ZSBA_SCENE = 341;
  const sOff = num => (num == null || num < 345 || num >= 345 + 41 * 10 ? null : { i: Math.floor((num - 345) / 41), k: (num - 345) % 41 });
  const sChan = (rd, i) => rd.chans.find(c => c.objs.some(x => { const s = sOff(x.num); return s && s.i === i; }));
  function sOut(dev, i) {
    const m = zParams(dev), p = (k, d) => (m[`sba[${i}].${k}`] != null ? +m[`sba[${i}].${k}`] : d);
    const t = k => (p(`shutterControl.${k} (manual)`, 0) || p(`shutterControl.${k} (automatic)`, 0) || 150) / 10;
    const scenes = [];
    if (p('scenes_activate_virtual', 0)) for (let k = 0; k < 5; k++) {
      const n = p(`scene[${k}].number`, 0);
      if (p(`scene[${k}].enabled`, 0) && n > 0) scenes.push({ n, action: p(`scene[${k}].action (normal)`, 0), pos: p(`scene[${k}].shutterPosition (enable)`, 0) });
    }
    return { up: t('raiseTime'), down: t('lowerTime'), scenes };
  }
  const zLogical = ch => (ch.cfaNC ? !ch.st.on : !!ch.st.on);   // état de l'objet On/Off (la charge est inversée en contact NF)
  function zParams(dev) {
    if (dev.cfaZp) return dev.cfaZp;
    const m = {}; (dev.rawParams || []).forEach(r => { m[String(r.n).replace(/\s*\((ReadWrite|Virtual|virtual)\)\s*$/, '')] = r.v; });
    return (dev.cfaZp = m);
  }
  function zOut(dev, i) {
    const m = zParams(dev), p = (k, d) => (m[`ido[${i}].${k}`] != null ? +m[`ido[${i}].${k}`] : d);
    const UNIT = { 2: ['ds', 0.1], 3: ['s', 1], 4: ['min', 60], 5: ['h', 3600] };
    const time = (base, def) => { const u = UNIT[p(`${base}.unit`, 3)] || UNIT[3]; return p(`${base}.value (${u[0]})`, def / u[1]) * u[1]; };
    const scenes = [];
    if (p('scenes_enable_virtual', 0)) for (let k = 0; k < 10; k++) {
      const n = p(`scene[${k}].number`, 0);
      if (p(`scene[${k}].enabled`, 0) && n > 0) scenes.push({ n, action: p(`scene[${k}].action`, 1) });
    }
    return {
      scenes,
      timer: p('timers_enable_virtual', 0) && p('simpleTimer.enabled', 0) ? { onDelay: time('simpleTimer.onDelay', 0), offDelay: time('simpleTimer.offDelay', 0), duration: time('simpleTimer.onDuration', 0) } : null,
      flash: p('timers_enable_virtual', 0) && p('flashTimer.enabled', 0) ? { on: time('flashTimer.onDuration', 1), off: time('flashTimer.offDuration', 1), reps: p('flashTimer.numRepetitions', 0), last: p('flashTimer.lastState', 0) } : null,
    };
  }
  const SCN_ACT = ['Off', 'On', 'minuterie Off', 'minuterie On', 'clignotement arrêt', 'clignotement marche'];
  const zChan = (rd, i) => rd.chans.find(c => c.objs.some(x => { const z = zOff(x.num); return z && z.i === i; }));
  function zState(sim, ch) { const Z = (sim.cfaZ = sim.cfaZ || {}); return (Z[ch.uid] = Z[ch.uid] || { ev: [] }); }
  function zClear(sim, ch) { const s = zState(sim, ch); s.ev = []; s.flash = null; }
  const zAt = (sim, ch, delay, fn) => zState(sim, ch).ev.push({ at: sim.time + delay * 1000, fn });
  const zSet = (sim, ch, v) => sim.actuate(ch, 'switch', v ? 1 : 0);
  function zTimer(sim, rd, ch, i, on) {
    const t = zOut(rd.dev, i).timer;
    if (!t) { warn(sim, `${devName(rd)} – sortie ${ch.label} : minuterie demandée mais « Minuterie simple » n'est pas activée dans ETS.`); return; }
    zClear(sim, ch);
    if (on) {
      const go = () => { zSet(sim, ch, 1); if (t.duration > 0) zAt(sim, ch, t.duration, () => zSet(sim, ch, 0)); };
      if (t.onDelay > 0) zAt(sim, ch, t.onDelay, go); else go();
    } else if (t.offDelay > 0) zAt(sim, ch, t.offDelay, () => zSet(sim, ch, 0)); else zSet(sim, ch, 0);
  }
  function zFlash(sim, rd, ch, i, on) {
    const f = zOut(rd.dev, i).flash;
    if (!f) { warn(sim, `${devName(rd)} – sortie ${ch.label} : clignotement demandé mais « Clignotement » n'est pas activé dans ETS.`); return; }
    zClear(sim, ch);
    if (!on) { zSet(sim, ch, f.last); return; }
    const s = zState(sim, ch); s.flash = { n: 0 };
    const cycle = () => {
      if (!s.flash) return;
      if (f.reps && s.flash.n >= f.reps) { s.flash = null; zSet(sim, ch, f.last); return; }
      s.flash.n++; zSet(sim, ch, 1);
      zAt(sim, ch, f.on, () => { if (!s.flash) return; zSet(sim, ch, 0); zAt(sim, ch, f.off, cycle); });
    };
    cycle();
  }
  const oReceive = P.receive, oStep = P.step;
  // scènes des volets Zennio (objet commun n° 341)
  function sScene(sim, rd, v) {
    const n = (+v & 63) + 1; let ok = false;
    if (+v & 128) { warn(sim, `${devName(rd)} : mémorisation de la scène ${n} (volets) reçue, non simulée.`); return; }
    for (const ch of rd.chans) {
      const x = ch.objs.map(o2 => sOff(o2.num)).find(Boolean); if (!x) continue;
      for (const s of sOut(rd.dev, x.i).scenes.filter(s2 => s2.n === n)) {
        ok = true;
        if (s.action === 2) sim.actuate(ch, 'pos', s.pos); else sim.actuate(ch, 'move', s.action === 1 ? 1 : 0);
      }
    }
    if (!ok) warn(sim, `${devName(rd)} : scène ${n} reçue sur l'objet Scènes des volets, mais aucun volet n'a de scène n° ${n} paramétrée dans ETS.`);
  }
  P.receive = function (rd, ob, v, ga) {
    if (isZennio(rd.dev) && rd.kind === 'actionneur' && ob.num === ZSBA_SCENE) { this.objVal[ob.uid] = v; sScene(this, rd, v); this.emit('object', { rd, o: ob }); return undefined; }
    const z = isZennio(rd.dev) && rd.kind === 'actionneur' && zOff(ob.num);
    const ch = z && [0, 1, 3, 4, 6, 9].includes(z.k) && zChan(rd, z.i);
    if (!ch) return oReceive.call(this, rd, ob, v, ga);
    this.objVal[ob.uid] = v;
    if (z.k === 1) { zClear(this, ch); this.actuate(ch, 'switch', v); }                         // On/Off : annule minuterie et clignotement
    else if (z.k === 3) { zClear(this, ch); zSet(this, ch, !zLogical(ch)); }                      // commande commutée : inverse l'état
    else if (z.k === 4) {                                                                        // blocage : action au blocage (ETS)
      const m = zParams(rd.dev), act = +(m[`ido[${z.i}].lock.lockAction`] || 0);
      if (+v) { zClear(this, ch); ch.st.locked = false; if (act) zSet(this, ch, act === 2 ? 1 : 0); }
      this.actuate(ch, 'lock', +v ? 1 : 0);
    }
    else if (z.k === 6) zTimer(this, rd, ch, z.i, !!(+v));                                       // objet Minuterie
    else if (z.k === 9) zFlash(this, rd, ch, z.i, !!(+v));                                       // objet Clignotement
    else {                                                                                       // objet Scènes (DPT 18.001)
      const n = (+v & 63) + 1, list = zOut(rd.dev, z.i).scenes.filter(s => s.n === n);
      // un seul message par appareil et par télégramme, et seulement si aucune de ses sorties ne réagit
      const key = `${rd.pa}|${+v}`, Q = (this.cfaZq = this.cfaZq || {});
      if (!Q[key]) {
        Q[key] = { ok: false };
        queueMicrotask(() => { const r = Q[key]; delete Q[key];
          if (+v & 128) warn(this, `${devName(rd)} : mémorisation de la scène ${n} reçue (non simulée, les actions restent celles paramétrées dans ETS).`);
          else if (!r.ok) warn(this, `${devName(rd)} : scène ${n} reçue, mais aucune de ses sorties n'a de scène n° ${n} paramétrée dans ETS.`); });
      }
      if (list.length) Q[key].ok = true;
      if (!(+v & 128)) for (const s of list) {
        if (s.action <= 1) { zClear(this, ch); zSet(this, ch, s.action); }
        else if (s.action <= 3) zTimer(this, rd, ch, z.i, s.action === 3);
        else zFlash(this, rd, ch, z.i, s.action === 5);
      }
    }
    this.emit('object', { rd, o: ob });
    return undefined;
  };
  // contact normalement fermé (paramètre « Type » = N.F.) : l'objet On/Off et son état gardent la logique ETS,
  // mais la charge (lampe) est alimentée quand l'objet vaut 0 — piège classique à faire découvrir
  const oActuate = P.actuate, oStatusLight = P.statusLight;
  P.actuate = function (ch, role, v) {
    const r = oActuate.call(this, ch, role, ch.cfaNC && role === 'switch' ? (+v ? 0 : 1) : v);
    // volet : temps de montée ou de descente selon le sens (paramètres ETS)
    if (ch.cfaUD && ch.st.target != null) ch.params.travel = ch.st.target > ch.st.pos ? ch.cfaUD.down : ch.cfaUD.up;
    return r;
  };
  P.statusLight = function (ch) {
    if (!ch.cfaNC) return oStatusLight.call(this, ch);
    ch.st.on = !ch.st.on; try { return oStatusLight.call(this, ch); } finally { ch.st.on = !ch.st.on; }
  };
  // après chaque construction du modèle : temps de course des volets et type de contact lus dans ETS
  function zennioPost(sim) {
    for (const rd of sim.rt.devices) {
      if (!isZennio(rd.dev) || rd.kind !== 'actionneur') continue;
      const m = zParams(rd.dev);
      // les objets [LF] ne sont pas des sorties : on retire les « canaux » que le moteur aurait créés avec eux
      rd.chans = rd.chans.filter(ch => { const lf = ch.objs.some(o2 => lfInput(o2.num) || (o2.num >= LF_OUT && o2.num < LF_OUT + 30)) && !ch.objs.some(o2 => zOff(o2.num) || sOff(o2.num)); if (lf) delete sim.rt.chans[ch.uid]; return !lf; });
      for (const ch of rd.chans) {
        const z = ch.objs.map(o2 => zOff(o2.num)).find(Boolean), s = ch.objs.map(o2 => sOff(o2.num)).find(Boolean);
        if (z) { ch.cfaNC = +(m[`ido[${z.i}].targetType`] || 0) === 1; if (ch.cfaNC && !ch.st.cfaNCinit) { ch.st.on = true; ch.st.cfaNCinit = true; } }   // NF : objet à 0 au démarrage = charge alimentée
        if (s && (ch.kind === 'shutter' || ch.kind === 'bso')) {
          const manual = ((sim.cfg.loadParams || {})[ch.uid] || {}).travel;
          const so = sOut(rd.dev, s.i); ch.cfaTravel = (so.up + so.down) / 2;
          ch.cfaUD = manual ? null : { up: so.up, down: so.down }; if (!manual) ch.params.travel = ch.cfaTravel;
        }
      }
    }
  }
  P.step = function (dt) {
    const changed = oStep.call(this, dt);
    for (const [uid, s] of Object.entries(this.cfaZ || {})) {
      const ch = this.rt.chans[uid]; if (!ch || !s.ev.length) continue;
      const due = s.ev.filter(e => e.at <= this.time); if (!due.length) continue;
      s.ev = s.ev.filter(e => e.at > this.time);
      due.sort((a, b) => a.at - b.at).forEach(e => e.fn());
      if (!changed.includes(ch)) changed.push(ch);
    }
    return changed;
  };

  // ---------------------------------------------------------------- MINiBOX : module « Fonctions logiques » [LF]
  // 30 fonctions (lf[f]) de 4 opérations (op[o]) enchaînées. Entrées : 64 × 1 bit (n° 1036…), 32 × 1 octet (1100…),
  // 32 × 2 octets (1132…), 16 × 4 octets (1164…) ; résultat de la fonction f : objet n° 1180 + f.
  // Opérandes : objet d'entrée, valeur constante ou variable interne (b1…, n1…, x1…, l1…).
  // Non simulés (signalés) : condition d'exécution et restriction du résultat.
  const LF_IN = [[1036, 64, '1bit'], [1100, 32, '1byte'], [1132, 32, '2byte'], [1164, 16, '4byte']];
  const LF_OUT = 1180;
  const lfInput = num => { for (const [b, n, t] of LF_IN) if (num >= b && num < b + n) return { t, k: num - b + 1 }; return null; };
  const LF_TRIG = t => (t < 64 ? 1036 + t : t < 96 ? 1100 + t - 64 : t < 128 ? 1132 + t - 96 : t < 144 ? 1164 + t - 128 : null);
  const LF_SIZE = [['1bit', '1bit', '(1bit)'], ['1byte', 'u8', '(u8)'], ['1byte', 'u8 perc', '(u8 perc)'], ['2byte', 'u16', '(u16)'], ['2byte', 's16', '(s16)'], ['2byte', 'f16', '(f16)'], ['4byte', 's32', '(s32)']];
  const LF_VAR0 = { '1bit': 64, '1byte': 32, '2byte': 32, '4byte': 16 };      // au-delà : variables internes
  const LF_VARN = { '1bit': 'b', '1byte': 'n', '2byte': 'x', '4byte': 'l' };
  const LF_SZTXT = { '1bit': '', '1byte': ' (1 octet)', '2byte': ' (2 octets)', '4byte': ' (4 octets)' };
  const LOGIC = ['ID', 'NON', 'ET', 'OU', 'OU exclusif', 'NON-ET', 'NON-OU', 'NON-OU exclusif'];
  const ARITH = { 0: 'ID', 8: '+', 9: '−', 10: '×', 11: '÷', 12: 'max', 13: 'min' };
  const COMP = { 14: '=', 15: '≠', 16: '>', 17: '≥', 18: '<', 19: '≤' };
  function lfFunctions(dev) {
    const m = zParams(dev), p = (k, d) => (m[k] != null && m[k] !== '' ? +m[k] : d);
    if (!p('LF_enabled_vrt', 0)) return [];
    const UNIT = { 2: ['ds', 0.1], 3: ['s', 1], 4: ['min', 60], 5: ['h', 3600] };
    const out = [];
    for (let f = 0; f < 30; f++) {
      const F = `lf[${f}]`; if (!p(`${F}.enabled`, 0)) continue;
      const ops = [];
      for (let o = 0; o < 4; o++) {
        const O = `${F}.op[${o}]`; if (!p(`${O}.enabled`, 0)) continue;
        const [osz, vsz, vk] = LF_SIZE[p(`${O}.size`, 0)] || LF_SIZE[0];
        const cat = p(`${O}.operationType_vrt`, 0);
        const type = cat === 0 ? p(`${O}.type (logic)`, 0) : cat === 1 ? p(`${O}.type (arith)`, 0) : cat === 2 ? p(`${O}.type (comp)`, 14) : -1;
        const opd = k => ({ src: p(`${O}.${k}.type`, 0), obj: p(`${O}.${k}.obj (${osz})`, 0), val: p(`${O}.${k}.value ${vk}`, 0) });
        ops.push({ o, size: osz, vsz, cat, type, op1: opd('op1'), op2: opd('op2'),
          res: { dst: p(`${O}.result.type`, 0), obj: p(`${O}.result.obj (int ${osz})`, LF_VAR0[osz] + 1) },
          bv: p(`${O}.bValues.enable`, 0) ? { t: p(`${O}.bValues.vTrue (${vsz === 'u8 perc' ? 'perc' : vsz})`, 1), f: p(`${O}.bValues.vFalse (${vsz === 'u8 perc' ? 'perc' : vsz})`, 0) } : null });
      }
      const trig = []; for (let t = 0; t < 8; t++) { const v = p(`${F}.trigger[${t}]`, 65535); if (v !== 65535 && LF_TRIG(v)) trig.push(LF_TRIG(v)); }
      const time = base => { const u = UNIT[p(`${base}.unit`, 3)] || UNIT[3]; return p(`${base}.value (${u[0]})`, 0) * u[1]; };
      out.push({ f, ops, trig, send: p(`${F}.result.sendMode`, 0), delay: time(`${F}.result.delay`), period: time(`${F}.result.period`),
        execCond: !!p(`${F}.execCond.enabled`, 0), restr: !!p(`${F}.result.restr.enabled`, 0) });
    }
    return out;
  }
  function lfState(sim, rd) { const L = (sim.cfaLF = sim.cfaLF || {}); return (L[rd.pa] = L[rd.pa] || { vars: {}, last: {}, ev: [] }); }
  function lfOperand(sim, rd, S, op, d) {
    if (d.src === 1) return d.val;                                                    // valeur constante
    if (d.src === 2 || d.obj > LF_VAR0[op.size]) {                                    // variable interne
      const idx = d.src === 2 ? d.obj : d.obj; return +(S.vars[`${LF_VARN[op.size]}${idx - LF_VAR0[op.size]}`] || 0);
    }
    if (d.obj === 0) return d.val;
    const base = LF_IN.find(x => x[2] === op.size)[0], ob = rd.dev.objects.find(x => x.num === base + d.obj - 1);
    return ob ? +(sim.objVal[ob.uid] || 0) : 0;
  }
  function lfOpText(op) {
    const od = d => (d.src === 1 || (d.src === 0 && d.obj === 0) ? String(d.val) : d.obj > LF_VAR0[op.size] || d.src === 2 ? `${LF_VARN[op.size]}${d.obj - LF_VAR0[op.size]}` : `E${d.obj}${LF_SZTXT[op.size]}`);
    let t;
    if (op.cat === 0) t = op.type === 0 ? od(op.op1) : op.type === 1 ? `NON ${od(op.op1)}` : `${od(op.op1)} ${LOGIC[op.type]} ${od(op.op2)}`;
    else if (op.cat === 1) t = op.type === 0 ? od(op.op1) : ['max', 'min'].includes(ARITH[op.type]) ? `${ARITH[op.type]}(${od(op.op1)}, ${od(op.op2)})` : `${od(op.op1)} ${ARITH[op.type]} ${od(op.op2)}`;
    else if (op.cat === 2) t = `${od(op.op1)} ${COMP[op.type] || '?'} ${od(op.op2)}`;
    else t = `conversion de ${od(op.op1)}`;
    return `${t} → ${op.res.dst === 2 ? `${LF_VARN[op.size]}${op.res.obj - LF_VAR0[op.size]}` : 'résultat'}`;
  }
  // exécute la fonction f : les 4 opérations dans l'ordre, puis envoi du résultat selon le mode choisi
  function lfRun(sim, rd, F) {
    const S = lfState(sim, rd); let result, has = false;
    for (const op of F.ops) {
      const a = lfOperand(sim, rd, S, op, op.op1), b = lfOperand(sim, rd, S, op, op.op2), A = !!a, B = !!b;
      let r;
      if (op.cat === 0) r = [A, !A, A && B, A || B, A !== B, !(A && B), !(A || B), A === B][op.type] ? 1 : 0;
      else if (op.cat === 1) r = op.type === 0 ? a : op.type === 8 ? a + b : op.type === 9 ? a - b : op.type === 10 ? a * b : op.type === 11 ? (b ? a / b : 0) : op.type === 12 ? Math.max(a, b) : Math.min(a, b);
      else if (op.cat === 2) { const c = op.type === 14 ? a === b : op.type === 15 ? a !== b : op.type === 16 ? a > b : op.type === 17 ? a >= b : op.type === 18 ? a < b : a <= b; r = op.bv ? (c ? op.bv.t : op.bv.f) : (c ? 1 : 0); }
      else r = a;                                                                         // conversion : même valeur
      if (op.vsz !== 'f16' && op.cat !== 2) r = Math.round(r);
      if (op.res.dst === 2) S.vars[`${LF_VARN[op.size]}${op.res.obj - LF_VAR0[op.size]}`] = r; else { result = r; has = true; }
    }
    if (!has) return;
    const ob = rd.dev.objects.find(x => x.num === LF_OUT + F.f);
    const go = () => {
      if (F.send === 1 && S.last[F.f] === result) return;                                // seulement si différent
      S.last[F.f] = result;
      if (!ob) { warn(sim, `${devName(rd)} : fonction logique ${F.f + 1} → ${result}, mais son objet « Résultat » n'est pas dans le projet.`); return; }
      if (!sim.send(rd, ob, result) && !(ob.links || []).length) warn(sim, `${devName(rd)} : fonction logique ${F.f + 1} → ${result}, mais l'objet « Function ${F.f + 1} - Result » n'est relié à aucune adresse de groupe.`);
    };
    if (F.delay > 0) S.ev.push({ at: sim.time + F.delay * 1000, fn: go }); else go();
  }
  const oReceive3 = P.receive;
  P.receive = function (rd, ob, v, ga) {
    const lin = isZennio(rd.dev) && lfInput(ob.num);
    if (!lin) return oReceive3.call(this, rd, ob, v, ga);
    this.objVal[ob.uid] = v;
    for (const F of lfFunctions(rd.dev)) {
      const used = F.ops.some(op => [op.op1, op.op2].some(d => d.src === 0 && d.obj > 0 && d.obj <= LF_VAR0[op.size] && LF_IN.find(x => x[2] === op.size)[0] + d.obj - 1 === ob.num));
      if (F.trig.length ? F.trig.includes(ob.num) : false) lfRun(this, rd, F);
      else if (used && !F.trig.length) warn(this, `${devName(rd)} : l'entrée ${ob.text} a changé, mais la fonction logique ${F.f + 1} n'a aucun déclencheur paramétré dans ETS : elle ne s'exécute pas.`);
    }
    this.emit('object', { rd, o: ob });
    return undefined;
  };
  const oStep3 = P.step;
  P.step = function (dt) {
    const changed = oStep3.call(this, dt);
    for (const [pa, S] of Object.entries(this.cfaLF || {})) {
      if (S.ev.length) { const due = S.ev.filter(e => e.at <= this.time); S.ev = S.ev.filter(e => e.at > this.time); due.forEach(e => e.fn()); }
      const rd = this.rt.devices.find(d => d.pa === pa); if (!rd || this.devOff(rd)) continue;
      for (const F of lfFunctions(rd.dev)) if (F.send === 2 && F.period > 0 && S.last[F.f] !== undefined) {   // envoi périodique
        S.per = S.per || {}; if (!S.per[F.f]) S.per[F.f] = this.time;
        if (this.time - S.per[F.f] >= F.period * 1000) { S.per[F.f] = this.time; const ob = rd.dev.objects.find(x => x.num === LF_OUT + F.f); if (ob) this.send(rd, ob, S.last[F.f]); }
      }
    }
    return changed;
  };
  function lfHtml(rd) {
    if (!isZennio(rd.dev)) return '';
    const fs = lfFunctions(rd.dev); if (!fs.length) return '';
    const e = ui.esc, SEND = ['à chaque exécution', 'si le résultat change', 'périodiquement'];
    const trigTxt = n => { const x = lfInput(n); return x ? `E${x.k}${LF_SZTXT[x.t]}` : n; };
    return `<h2>Fonctions logiques (lues dans ETS)</h2><div style="overflow-x:auto"><table class="t"><thead><tr><th>Fonction</th><th>Opérations</th><th>Déclencheurs</th><th>Envoi</th></tr></thead><tbody>${fs.map(F => `<tr><td>F${F.f + 1}<div class="muted">objet n° ${LF_OUT + F.f}</div></td><td>${F.ops.map(op => e(lfOpText(op))).join('<br>')}</td><td>${F.trig.length ? F.trig.map(trigTxt).join(', ') : '<b style="color:var(--err)">aucun : ne s\'exécute jamais</b>'}</td><td>${SEND[F.send] || ''}${F.delay ? `, retard ${F.delay} s` : ''}${F.send === 2 ? `, toutes les ${F.period} s` : ''}${F.execCond || F.restr ? '<div class="muted">condition / restriction : non simulée</div>' : ''}</td></tr>`).join('')}</tbody></table></div><p class="muted small">E1, E2… = objets « [LF] Data Entry » ; b1, n1… = variables internes.</p>`;
  }
  // résumé lisible des fonctions Zennio simulées (fiche de l'appareil)
  function zennioHtml(rd) {
    if (!isZennio(rd.dev) || rd.kind !== 'actionneur') return '';
    const e = ui.esc, fmt = s => (s >= 60 ? `${+(s / 60).toFixed(1)} min` : `${+s.toFixed(1)} s`);
    const m = zParams(rd.dev), LOCK = ['pas de changement', 'Off', 'On'], SACT = ['montée', 'descente', 'position'];
    const rows = rd.chans.map(ch => {
      const x = ch.objs.map(o2 => zOff(o2.num)).find(Boolean), y = ch.objs.map(o2 => sOff(o2.num)).find(Boolean);
      if (x) {
        const z = zOut(rd.dev, x.i), la = +(m[`ido[${x.i}].lock.lockAction`] || 0);
        return `<tr><td>${e(ch.label)}<div class="muted">${ch.cfaNC ? '<b style="color:var(--warn)">contact NF (inversé)</b>' : 'contact NO'}</div></td><td>${z.scenes.length ? z.scenes.map(s => `scène ${s.n} → ${SCN_ACT[s.action] || s.action}`).join('<br>') : '—'}</td><td>${z.timer ? `retard ${fmt(z.timer.onDelay)} / ${fmt(z.timer.offDelay)}${z.timer.duration ? `, durée ${fmt(z.timer.duration)}` : ''}` : '—'}</td><td>${z.flash ? `${fmt(z.flash.on)} / ${fmt(z.flash.off)}${z.flash.reps ? ` × ${z.flash.reps}` : ''}` : '—'}${la ? `<div class="muted">blocage → ${LOCK[la]}</div>` : ''}</td></tr>`;
      }
      if (y) {
        const so = sOut(rd.dev, y.i);
        return `<tr><td>${e(ch.label)}<div class="muted">volet</div></td><td>${so.scenes.length ? so.scenes.map(s => `scène ${s.n} → ${s.action === 2 ? `position ${s.pos} %` : SACT[s.action]}`).join('<br>') : '—'}</td><td colspan="2">course : montée ${fmt(so.up)}, descente ${fmt(so.down)}${((ui.getS().cfg.loadParams || {})[ch.uid] || {}).travel ? ' <span class="muted">(remplacé par la valeur saisie dans la fiche)</span>' : ''}</td></tr>`;
      }
      return null;
    }).filter(Boolean);
    if (!rows.length) return '';
    return `<h2>Fonctions de l'actionneur (lues dans ETS)</h2><div style="overflow-x:auto"><table class="t"><thead><tr><th>Sortie</th><th>Scènes</th><th>Minuterie / course</th><th>Clignotement</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  // ---------------------------------------------------------------- Hager TXA624C (4 volets / stores)
  // 19 objets par sortie (n° 19 × i) : 0 montée/descente, 1 pas/stop, 2 stop, 3 position %, 4 lamelles %, 5-6 états, 11 scène…
  // Les paramètres portent le même nom pour chaque sortie : on les sépare grâce au canal ETS (« Output N »).
  const isHagerBlind = dev => /^M-0009_A-20AE/.test((dev && dev.appId) || '');
  const hOff = num => (num == null || num >= 76 ? null : { i: Math.floor(num / 19), k: num % 19 });
  function hOut(dev, i) {
    const m = {}; (dev.rawParams || []).forEach(r => { const n = String(r.c || '').match(/(\d+)/); if (n && +n[1] === i + 1) m[r.n] = +r.v; });
    const p = (k, d) => (m[k] != null ? m[k] : d);
    const scenes = [];
    if (p('ChC_Scene_function_activation', 1)) for (let n = 1; n <= 64; n++) if (p(`ChC_Scene_${n}`, 0)) scenes.push({ n, pos: p(`ChC_Position_for_scene_${n}_(0-100%)`, 0), slat: p(`ChC_Slat_angle_for_scene_${n}${n < 10 ? '__' : '_'}(0-100%)`, 0) });
    return { up: p('ChC_TECH_Drive_up_time', 120), down: p('ChC_TECH_Drive_down_time', 120), scenes };
  }
  const hChan = (rd, i) => rd.chans.find(c => c.objs.some(x => { const h = hOff(x.num); return h && h.i === i; }));

  // ---------------------------------------------------------------- Zennio DIMinBOX DX2 (variateur 2 canaux)
  // objets : canal C1 = n° de base, C2 = n° de base + 1
  const isDimBox = dev => /^M-0071_A-3141/.test((dev && dev.appId) || '');
  const DB = { onOff: 1, rel: 3, abs: 5, timer: 32, flash: 34, scene: 36, lock: 40 };
  const dOff = num => { for (const [k, b] of Object.entries(DB)) if (num === b || num === b + 1) return { k, i: num - b }; return null; };
  function dOut(dev, i) {
    const m = zParams(dev), L = 'AB'[i], p = (k, d) => (m[k] != null ? +m[k] : d), c = (k, d) => p(`ch[${i}].${k}`, d);
    const UNIT = { 2: ['ds', 0.1], 3: ['s', 1], 4: ['min', 60], 5: ['h', 3600] };
    const time = (base, def) => { const u = UNIT[p(`${base}.unit`, 3)] || UNIT[3]; return p(`${base}.value (${u[0]})`, def / u[1]) * u[1]; };
    const smooth = [time('smoothTimeArray[0]', 5), time('smoothTimeArray[1]', 10)];
    const speed = s => (s ? smooth[s - 1] : 0);
    const scenes = [];
    if (p(`CH${L}_ScenesSequencesEnable`, 0)) for (let k = 0; k < 10; k++) if (c(`scnSeq.array[${k}].enable`, 0)) scenes.push({ n: c(`scnSeq.array[${k}].id`, 1), seq: c(`scnSeq.array[${k}].type`, 0) === 1, level: c(`scnSeq.array[${k}].cfg.scene.lightLevel`, 0) });
    return {
      max: c('economical.bEnable', 0) ? c('economical.lightLevel', 80) : 100,
      min: p(`CH${L}_MinimumEnable`, 0) ? c('minimumLightLevel', 10) : 0,
      memory: c('memory.bEnable', 0) === 1,
      dimTime: speed(c('dimmingSpeed.relative', 1)) || 0.5,
      scenes,
      timer: p(`CH${L}_SimpleTimer_Enable`, 0) ? { level: c('simpleTimer.onLightLevel', 100), onDelay: time(`ch[${i}].simpleTimer.onDelay`, 0), offDelay: time(`ch[${i}].simpleTimer.offDelay`, 0), duration: time(`ch[${i}].simpleTimer.onDuration`, 0) } : null,
      flash: p(`CH${L}_FlashingEnable`, 0) ? { level: c('flashing.onLightLevel', 100), on: time(`ch[${i}].flashing.onDuration`, 2), off: time(`ch[${i}].flashing.offDuration`, 2), reps: c('flashing.repetitionNumber', 0), last: c('flashing.finalLightLevel', 0) } : null,
      lock: !!p(`CH${L}_LockEnable`, 0),
    };
  }
  const dChan = (rd, i) => rd.chans.find(c => c.objs.some(x => { const d = dOff(x.num); return d && d.i === i; }));
  // niveau demandé, borné entre le minimum et le maximum (mode économique) paramétrés dans ETS
  function dLevel(sim, ch, d, v) {
    v = +v;
    if (v <= 0) { sim.actuate(ch, 'switch', 0); return; }
    sim.actuate(ch, 'level', Math.max(d.min, Math.min(d.max, v)));
  }

  const oReceive2 = P.receive;
  P.receive = function (rd, ob, v, ga) {
    if (rd.kind !== 'actionneur') return oReceive2.call(this, rd, ob, v, ga);
    // Hager : scène d'une sortie volet
    const h = isHagerBlind(rd.dev) && hOff(ob.num);
    if (h && h.k === 11) {
      const ch = hChan(rd, h.i); this.objVal[ob.uid] = v;
      if (ch) {
        const n = (+v & 63) + 1, s = hOut(rd.dev, h.i).scenes.find(x => x.n === n);
        if (+v & 128) warn(this, `${devName(rd)} – ${ch.label} : mémorisation de la scène ${n} reçue (non simulée).`);
        else if (!s) warn(this, `${devName(rd)} – ${ch.label} : scène ${n} reçue, mais elle n'est pas cochée dans les paramètres ETS de cette sortie.`);
        else { this.actuate(ch, 'pos', s.pos); if (ch.kind === 'bso') this.actuate(ch, 'slat', s.slat); }
      }
      this.emit('object', { rd, o: ob }); return undefined;
    }
    // DIMinBOX : toutes les commandes de variation passent par les paramètres ETS
    const dd = isDimBox(rd.dev) && dOff(ob.num), ch = dd && dChan(rd, dd.i);
    if (!ch) return oReceive2.call(this, rd, ob, v, ga);
    this.objVal[ob.uid] = v;
    const d = dOut(rd.dev, dd.i);
    if (dd.k === 'lock') { if (d.lock) this.actuate(ch, 'lock', +v ? 1 : 0); else warn(this, `${devName(rd)} – ${ch.label} : objet Blocage reçu mais « Blocage par objet » n'est pas activé dans ETS.`); }
    else if (ch.st.locked) { /* canal bloqué : rien */ }
    else if (dd.k === 'onOff') { zClear(this, ch); if (+v) dLevel(this, ch, d, d.memory && ch.st.lastLevel ? ch.st.lastLevel : 100); else dLevel(this, ch, d, 0); }
    else if (dd.k === 'abs') { zClear(this, ch); dLevel(this, ch, d, v); }
    else if (dd.k === 'rel') { zClear(this, ch); this.actuate(ch, 'dimRel', v); if (ch.st.ramp > 0 && ch.st.level < d.min) ch.st.level = d.min; }
    else if (dd.k === 'timer') {
      const t = d.timer;
      if (!t) warn(this, `${devName(rd)} – ${ch.label} : minuterie demandée mais « Minuterie simple » n'est pas activée dans ETS.`);
      else { zClear(this, ch);
        if (+v) { const go = () => { dLevel(this, ch, d, t.level); if (t.duration > 0) zAt(this, ch, t.duration, () => dLevel(this, ch, d, 0)); }; if (t.onDelay > 0) zAt(this, ch, t.onDelay, go); else go(); }
        else if (t.offDelay > 0) zAt(this, ch, t.offDelay, () => dLevel(this, ch, d, 0)); else dLevel(this, ch, d, 0); }
    } else if (dd.k === 'flash') {
      const f = d.flash;
      if (!f) warn(this, `${devName(rd)} – ${ch.label} : clignotement demandé mais « Clignotement » n'est pas activé dans ETS.`);
      else { zClear(this, ch);
        if (!+v) dLevel(this, ch, d, f.last);
        else { const s = zState(this, ch); s.flash = { n: 0 };
          const cycle = () => { if (!s.flash) return; if (f.reps && s.flash.n >= f.reps) { s.flash = null; dLevel(this, ch, d, f.last); return; }
            s.flash.n++; dLevel(this, ch, d, f.level); zAt(this, ch, f.on, () => { if (!s.flash) return; dLevel(this, ch, d, 0); zAt(this, ch, f.off, cycle); }); };
          cycle(); } }
    } else if (dd.k === 'scene') {
      const n = (+v & 63) + 1, s = d.scenes.find(x => x.n === n);
      if (+v & 128) warn(this, `${devName(rd)} – ${ch.label} : mémorisation de la scène ${n} reçue (non simulée).`);
      else if (!s) warn(this, `${devName(rd)} – ${ch.label} : scène ${n} reçue, mais aucune scène n° ${n} n'est paramétrée dans ETS pour ce canal.`);
      else if (s.seq) warn(this, `${devName(rd)} – ${ch.label} : la scène ${n} est une séquence personnalisée (non simulée).`);
      else { zClear(this, ch); dLevel(this, ch, d, s.level); }
    }
    this.emit('object', { rd, o: ob });
    return undefined;
  };
  // variation relative : s'arrête au niveau maxi (mode économique) et au niveau mini paramétrés
  const oStep2 = P.step;
  P.step = function (dt) {
    const changed = oStep2.call(this, dt);
    for (const rd of this.rt.devices) {
      if (!isDimBox(rd.dev)) continue;
      for (const ch of rd.chans) {
        const x = ch.objs.map(o2 => dOff(o2.num)).find(Boolean); if (!x || ch.kind !== 'dimmer') continue;
        const d = dOut(rd.dev, x.i), st = ch.st;
        if (st.ramp > 0 && st.level >= d.max) { st.level = d.max; st.ramp = 0; this.statusLight(ch); }
        if (st.ramp < 0 && d.min > 0 && st.level <= d.min) { st.level = d.min; st.on = true; st.ramp = 0; this.statusLight(ch); }
      }
    }
    return changed;
  };
  // après chaque construction du modèle : temps de course (Hager) et vitesse de variation (DIMinBOX)
  function otherPost(sim) {
    for (const rd of sim.rt.devices) {
      if (rd.kind !== 'actionneur') continue;
      for (const ch of rd.chans) {
        const manual = (sim.cfg.loadParams || {})[ch.uid] || {};
        const h = isHagerBlind(rd.dev) && ch.objs.map(o2 => hOff(o2.num)).find(Boolean);
        if (h && (ch.kind === 'shutter' || ch.kind === 'bso') && !manual.travel) { const o2 = hOut(rd.dev, h.i); ch.cfaUD = { up: o2.up, down: o2.down }; ch.params.travel = (o2.up + o2.down) / 2; }
        const d = isDimBox(rd.dev) && ch.objs.map(o2 => dOff(o2.num)).find(Boolean);
        if (d && !manual.dimTime) ch.params.dimTime = dOut(rd.dev, d.i).dimTime;
      }
    }
  }
  function otherHtml(rd) {
    const e = ui.esc, fmt = s => (s >= 600 ? `${+(s / 60).toFixed(1)} min` : `${+s.toFixed(1)} s`);
    if (isHagerBlind(rd.dev)) {
      const rows = rd.chans.map(ch => { const h = ch.objs.map(o2 => hOff(o2.num)).find(Boolean); if (!h) return ''; const o2 = hOut(rd.dev, h.i);
        return `<tr><td>${e(ch.label)}</td><td>montée ${fmt(o2.up)}, descente ${fmt(o2.down)}</td><td>${o2.scenes.length ? o2.scenes.map(s => `scène ${s.n} → ${s.pos} %${ch.kind === 'bso' ? `, lamelles ${s.slat} %` : ''}`).join('<br>') : '—'}</td></tr>`; }).join('');
      return rows ? `<h2>Fonctions de l'actionneur (lues dans ETS)</h2><div style="overflow-x:auto"><table class="t"><thead><tr><th>Sortie</th><th>Course</th><th>Scènes</th></tr></thead><tbody>${rows}</tbody></table></div>` : '';
    }
    if (isDimBox(rd.dev)) {
      const rows = rd.chans.map(ch => { const x = ch.objs.map(o2 => dOff(o2.num)).find(Boolean); if (!x) return ''; const d = dOut(rd.dev, x.i);
        return `<tr><td>${e(ch.label)}</td><td>mini ${d.min} %, maxi ${d.max} %${d.max < 100 ? ' (mode économique)' : ''}<br>allumage : ${d.memory ? 'dernier niveau' : 'maximum'}<br>variation 0→100 % : ${fmt(d.dimTime)}</td><td>${d.scenes.length ? d.scenes.map(s => `scène ${s.n} → ${s.seq ? 'séquence' : `${s.level} %`}`).join('<br>') : '—'}</td><td>${d.timer ? `minuterie ${d.timer.level} %${d.timer.duration ? `, ${fmt(d.timer.duration)}` : ''}` : '—'}${d.flash ? `<br>clignotement ${fmt(d.flash.on)} / ${fmt(d.flash.off)}` : ''}${d.lock ? '<br>blocage par objet' : ''}</td></tr>`; }).join('');
      return rows ? `<h2>Fonctions de l'actionneur (lues dans ETS)</h2><div style="overflow-x:auto"><table class="t"><thead><tr><th>Canal</th><th>Réglages</th><th>Scènes</th><th>Fonctions</th></tr></thead><tbody>${rows}</tbody></table></div>` : '';
    }
    return '';
  }
  P.flagOn = function (rd, ob, fl) {
    const L = loaded(this, rd); if (L === undefined) return o.flagOn.call(this, rd, ob, fl);
    const x = L && L.objs[ob.key];
    return !!(x && x[fl]) && !this.fault('flag_off', f => f.uid === ob.uid && f.flag === fl);
  };
  P.send = function (rd, ob, value) {
    const L = loaded(this, rd); if (L === undefined || !ob) return o.send.call(this, rd, ob, value);
    if (this.devOff(rd)) return false;
    this.objVal[ob.uid] = value;
    if (!this.flagOn(rd, ob, 'C') || !this.flagOn(rd, ob, 'T')) return false;
    const links = ((L && L.objs[ob.key]) || { links: [] }).links;
    const ga = links.find(g => !this.linkCut(ob, g)); if (!ga) return false;
    this.write(ga, value, { rd, o: ob });
    return true;
  };
  P.press = function (uid, action) {
    const s = this.rt.senders[uid];
    if (s && action !== 'release' && loaded(this, s.rd) === null) {
      warn(this, `${devName(s.rd)} n'a pas d'application chargée (${slot(this, s.rd.pa).addr === FACTORY ? 'sortie d\'usine' : 'application non téléchargée'}) : l'appui n'envoie rien. Programme-le depuis Programmer › Appareils.`);
      return;
    }
    if (s && s.lg) return lgPress(this, s, action);
    return o.press.call(this, uid, action);
  };
  P.setProg = function (pa, on) {
    o.setProg.call(this, pa, on);
    if (on && pendingAddr && real(this)) tryAssign(this);
  };
  P.readPA = function () {
    if (!real(this)) return o.readPA.call(this);
    const res = [];
    for (const pa of Object.keys(this.prog || {})) {
      const rd = this.rt.devices.find(d => d.pa === pa); if (!rd) continue;
      if (this.fault('device_off', f => f.pa === pa) || this.fault('device_dead', f => f.pa === pa)) continue;
      res.push(isPhys(rd) ? slot(this, pa).addr : pa);
    }
    etsLog(this, `Lecture des adresses physiques en mode programmation : ${res.length ? res.join(', ') : 'aucune réponse'}`);
    return res;
  };
  P.deviceInfo = function (pa) {
    if (!real(this)) return o.deviceInfo.call(this, pa);
    const holders = this.rt.devices.filter(d => isPhys(d) && slot(this, d.pa).addr === pa && !this.fault('device_off', f => f.pa === d.pa) && !this.fault('device_dead', f => f.pa === d.pa));
    let r;
    if (!holders.length) r = { ok: false, msg: `Aucun appareil ne répond à l'adresse ${pa}.${this.rt.devices.some(d => isPhys(d) && slot(this, d.pa).addr === FACTORY) ? ` Des appareils sont encore à l'adresse d'usine ${FACTORY}.` : ''}` };
    else if (holders.length > 1) r = { ok: false, msg: `${holders.length} appareils répondent à l'adresse ${pa} : adresse physique en double.` };
    else {
      const h = holders[0], L = slot(this, h.pa).loaded;
      r = { ok: !!L, msg: `${pa} répond : ${h.dev.manufacturer || ''} ${h.dev.product || ''}${h.dev.order ? ` (${h.dev.order})` : ''}, ${L ? `application chargée${L.from !== pa ? ` (celle de ${L.from} !)` : ''}` : 'aucune application chargée'}.` };
    }
    etsLog(this, `Infos appareil ${pa} : ${r.msg}`);
    return r;
  };

  // reconstruit les touches Legrand et, en programmation réaliste, les liaisons réellement téléchargées
  function post(sim) {
    const rt = sim.rt;
    for (const rd of rt.devices) if (lgApp(rd.dev)) lgSenders(sim, rd);
    zennioPost(sim); otherPost(sim);
    if (!real(sim)) return;
    for (const ga of Object.keys(rt.byGa)) rt.byGa[ga] = rt.byGa[ga].filter(t => !isPhys(t.rd));
    for (const rd of rt.devices) {
      if (!isPhys(rd)) continue;
      const L = slot(sim, rd.pa).loaded; if (!L) continue;
      for (const ob of rd.dev.objects) { const x = L.objs[ob.key]; if (x) x.links.forEach((ga, i) => (rt.byGa[ga] = rt.byGa[ga] || []).push({ rd, o: ob, first: i === 0 })); }
    }
    for (const ga of Object.keys(rt.byGa)) if (!rt.byGa[ga].length) delete rt.byGa[ga];
  }

  // ---------------------------------------------------------------- touches Legrand
  function lgSenders(sim, rd) {
    const rt = sim.rt;
    if (rd.kind !== 'bouton') { for (const c of rd.chans) delete rt.chans[c.uid]; rd.chans = []; rd.kind = 'bouton'; }
    for (const s of rd.senders) delete rt.senders[s.uid];
    rd.senders = [];
    const all = lgParams(sim, rd);
    for (let pp = 0; pp < 4; pp++) {
      const b = pp - pp % 2, comb = all[b] && all[b].usage === 'comb', ch = comb ? b : pp, x = lgEff(ch, all);
      const O = k => lgObj(rd, ch, k);
      const s = {
        uid: `${rd.pa}#G${pp + 1}`, label: `Touche ${pp + 1}`, rd, lg: { pp, ch },
        objs: ['sw', 'scene', 'dimv', 'stop'].map(O).filter(Boolean), fb: ['st', 'val'].map(O).filter(ob => ob && ob.links.length),
        mem: 0, sw: x && x.fn !== 'sc' ? O('sw') : null, mode: 'lg', autoMode: 'lg',
      };
      rd.senders.push(s); rt.senders[s.uid] = s;
    }
    rd.indicators = rd.indicators.filter(ob => !rd.senders.some(s => s.fb.includes(ob)));
  }
  function lgOn(sim, rd, ch) {
    const v = k => { const ob = lgObj(rd, ch, k); return ob ? sim.objVal[ob.uid] : undefined; };
    const st = v('st'), val = v('val'), sw = v('sw');
    return st != null ? !!(+st) : val != null ? val > 0 : !!(+sw);
  }
  function lgSend(sim, rd, ch, k, value) {
    const ob = lgObj(rd, ch, k);
    if (!ob) { warn(sim, `${devName(rd)} : l'objet n°${LG_BASE[lgApp(rd.dev)][ch] + LG_OFF[k]} « ${LG_NAME[k]} » du canal ${ch + 1} n'existe pas dans le projet ETS. Choisis cette fonction dans ETS, puis réimporte le projet.`); return; }
    if (!sim.send(rd, ob, value)) {
      const L = loaded(sim, rd), x = L ? L.objs[ob.key] : ob;
      const why = !x || !(x.links || []).length ? 'n\'est relié à aucune adresse de groupe' : (!x.C || !x.T ? 'n\'a pas les flags C et T' : 'ne peut pas émettre');
      warn(sim, `${devName(rd)} : l'objet n°${ob.num} « ${ob.fn || ob.text} » ${why}${L ? ' (dans le programme téléchargé)' : ''} : rien n'est envoyé.`);
    }
  }
  function lgSwitch(sim, rd, ch, r) { if (!r || r === '0') return; lgSend(sim, rd, ch, 'sw', r === 'on' ? 1 : r === 'off' ? 0 : (lgOn(sim, rd, ch) ? 0 : 1)); }
  function lgVolet(sim, rd, ch, r) {
    const V = (sim.cfaV = sim.cfaV || {}), k = `${rd.pa}:${ch}`, st = (V[k] = V[k] || { mov: false, dir: null, ldir: 0 });
    const move = d => { lgSend(sim, rd, ch, 'sw', d); st.mov = true; st.dir = d; };
    const stop = () => { lgSend(sim, rd, ch, 'stop', 1); st.mov = false; };
    const next = () => (st.dir === 1 ? 0 : 1); // alterne : 1er appui = descente
    switch (r) {
      case 'up': return move(0);
      case 'down': return move(1);
      case 'stop': return stop();
      case 'upstop': return st.mov ? stop() : move(0);
      case 'downstop': return st.mov ? stop() : move(1);
      case 'cyc': return move(next());
      case 'cycstop': return st.mov ? stop() : move(next());
      case 'lopen': st.mov = false; return lgSend(sim, rd, ch, 'stop', 0);
      case 'lclose': st.mov = false; return lgSend(sim, rd, ch, 'stop', 1);
      case 'lcyc': st.ldir = st.ldir ? 0 : 1; st.mov = false; return lgSend(sim, rd, ch, 'stop', st.ldir);
      default: return undefined;
    }
  }
  function lgDown(sim, s, timed) {
    const rd = s.rd, all = lgParams(sim, rd), pp = s.lg.pp, b = pp - pp % 2, comb = all[b] && all[b].usage === 'comb', ch = comb ? b : pp, x = lgEff(ch, all);
    s.press = null;
    if (!x) { warn(sim, `${devName(rd)} – touche ${pp + 1} : canal « Non utilisé » dans les paramètres ETS, rien n'est envoyé.`); return; }
    const haut = pp % 2 === 0, P0 = all[ch];
    if (P0.blk === 'oui') { const en = lgObj(rd, ch, 'en'); if (en && sim.objVal[en.uid] === 0) { warn(sim, `${devName(rd)} – canal ${x.comb ? `${b + 1}-${b + 2}` : ch + 1} : désactivé par l'objet « Activer » (valeur 0 reçue), l'appui est ignoré.`); return; } }
    const p = s.press = { ch, x, haut, P0, long: false, done: false };
    if (x.comb && x.fn === 'com') { lgSend(sim, rd, ch, 'sw', haut ? 1 : 0); p.done = true; return; }
    if (!x.comb && x.fn === 'com' && P0.long === '0') { lgSwitch(sim, rd, ch, P0.court); p.done = true; return; }
    p.fire = () => {
      if (s.press !== p || p.done || p.long) return;
      p.long = true;
      if (x.fn === 'com') lgSwitch(sim, rd, ch, P0.long);
      else if (x.fn === 'var') {
        let up;
        if (x.comb) up = haut; else if (P0.dlong === 'plus') up = true; else if (P0.dlong === 'moins') up = false;
        else { const V = (sim.cfaV = sim.cfaV || {}), k = `${rd.pa}:d${ch}`; up = !lgOn(sim, rd, ch) ? true : !V[k]; V[k] = up; }
        p.dimming = true; lgSend(sim, rd, ch, 'dimv', up ? 9 : 1);
      } else if (x.fn === 'vol') lgVolet(sim, rd, ch, x.comb ? (haut ? 'up' : 'down') : P0.vlong);
      else if (x.fn === 'sc') { const n = +P0.scn; if (n > 0) lgSend(sim, rd, ch, 'scene', 128 | ((n - 1) & 63)); }
    };
    if (timed) p.t = setTimeout(p.fire, Math.max(0.5, parseFloat(P0.lpt) || 0.5) * 1000);
  }
  function lgUp(sim, s) {
    const p = s.press; s.press = null;
    if (!p || p.done) return;
    clearTimeout(p.t);
    const rd = s.rd, { ch, x, haut, P0 } = p;
    if (p.long) {
      if (p.dimming && (x.comb || P0.drel !== '0')) lgSend(sim, rd, ch, 'dimv', 0);
      if (x.fn === 'vol' && !x.comb && P0.vrel === 'stop') lgVolet(sim, rd, ch, 'stop');
      return;
    }
    if (x.fn === 'com') lgSwitch(sim, rd, ch, P0.court);
    else if (x.fn === 'var') lgSend(sim, rd, ch, 'sw', x.comb ? (haut ? 1 : 0) : (lgOn(sim, rd, ch) ? 0 : 1));
    else if (x.fn === 'vol') lgVolet(sim, rd, ch, x.comb ? 'stop' : P0.vcourt);
    else if (x.fn === 'sc') { const n = +P0.scn; if (n > 0) lgSend(sim, rd, ch, 'scene', (n - 1) & 63); else warn(sim, `${devName(rd)} – canal ${ch + 1} : numéro de scène 0, rien n'est envoyé.`); }
  }
  // 'lgdown' / 'release' : appui réel (durée mesurée) ; actions du moteur d'origine : tests d'exercice
  function lgPress(sim, s, action) {
    if (sim.devOff(s.rd)) return;
    if (action === 'release') return lgUp(sim, s);
    if (action === 'lgdown') return lgDown(sim, s, true);
    lgDown(sim, s, false);
    if (['short', 'on', 'off'].includes(action)) lgUp(sim, s);
    else if (s.press && s.press.fire) s.press.fire();
    return undefined;
  }
  function lgKeyLabel(all, pp) {
    const b = pp - pp % 2, comb = all[b] && all[b].usage === 'comb', x = lgEff(comb ? b : pp, all), h = pp % 2 === 0;
    if (!x) return '—';
    if (x.comb) return { com: h ? 'On' : 'Off', var: h ? '☀ +' : '☀ −', vol: h ? '▲' : '▼' }[x.fn];
    if (x.fn === 'com') return { tog: '⇅', on: 'On', off: 'Off', 0: '—' }[all[pp].court] || '⇅';
    if (x.fn === 'sc') return `Scène ${all[pp].scn}`;
    return x.fn === 'var' ? '☀ ±' : '▲▼';
  }
  function lgKeyDesc(all, pp) {
    const b = pp - pp % 2, comb = all[b] && all[b].usage === 'comb', x = lgEff(comb ? b : pp, all), P0 = all[comb ? b : pp] || {};
    const lab = (list, v) => (list.find(e => e[0] === v) || [, v])[1];
    if (!x) return 'Non utilisée';
    if (x.comb) return `Canaux ${b + 1}-${b + 2} combinés · ${lab(FN_COMB, x.fn)} · ${pp % 2 ? 'touche du bas' : 'touche du haut'}`;
    if (x.fn === 'com') return `Commutation · court : ${lab(RE_OPT, P0.court)} · long : ${lab(RE_OPT, P0.long)}`;
    if (x.fn === 'vol') return `Volet · court : ${lab(VCOURT, P0.vcourt)} · long : ${lab(VLONG, P0.vlong)}`;
    if (x.fn === 'var') return 'Variation · court : on/off · long : variation';
    return `Scène ${P0.scn} · court : appeler · long : mémoriser`;
  }

  // ---------------------------------------------------------------- actions ETS
  function inProg(sim) { return sim.rt.devices.filter(d => (sim.prog || {})[d.pa]); }
  function progAddr(pa) {
    const sim = ui.sim, rd = sim.rt.devices.find(d => d.pa === pa); if (!rd) return;
    const holder = sim.rt.devices.find(d => isPhys(d) && d !== rd && slot(sim, d.pa).addr === pa && !(sim.prog || {})[d.pa]);
    if (holder) { ui.toast(`ETS : un appareil répond déjà à l'adresse ${pa}. Remets-le en sortie d'usine ou change son adresse avant de continuer.`, 6000); etsLog(sim, `Programmation de l'adresse ${pa} annulée : adresse déjà utilisée sur la ligne.`); return; }
    pendingAddr = pa;
    etsLog(sim, `Programmation de l'adresse physique ${pa} : ETS attend l'appui sur un bouton de programmation…`);
    if (inProg(sim).length) tryAssign(sim);
    else ui.toast(`ETS attend : appuie sur le bouton de programmation de l'appareil (en 3D : clique sur l'appareillage pour voir son arrière).`, 5000);
    ui.renderAll();
  }
  function tryAssign(sim) {
    const pa = pendingAddr; const list = inProg(sim); if (!pa || !list.length) return;
    if (list.length > 1) { ui.toast(`ETS : plusieurs appareils sont en mode programmation (${list.map(d => d.pa).join(', ')}). Un seul à la fois !`, 6000); etsLog(sim, `Erreur : ${list.length} appareils en mode programmation, adresse ${pa} non programmée.`); return; }
    const d = list[0], target = sim.rt.devices.find(x => x.pa === pa);
    pendingAddr = null;
    if (!isPhys(d)) { ui.toast('Cet appareil est un appareil simulé : il n\'a pas besoin d\'adresse physique.'); return; }
    slot(sim, d.pa).addr = pa;
    sim.setProg(d.pa, false);
    etsLog(sim, `Adresse physique ${pa} programmée.`);
    if (d.pa !== pa) warn(sim, `Le bouton Prog appuyé est celui de ${devName(d)}, pas celui de ${target ? devName(target) : pa} : la mauvaise adresse a été donnée à cet appareil.`);
    ui.toast(d.pa === pa ? `Adresse physique ${pa} programmée. Programme maintenant l'application.` : `Adresse ${pa} donnée à ${d.pa} : ce n'est pas le bon appareil !`, 4500);
    ui.rebuild();
  }
  function progApp(pa) {
    const sim = ui.sim, rd = sim.rt.devices.find(d => d.pa === pa); if (!rd || busyApp) return;
    // exercice : l'appareil installé à cette adresse a une référence imposée
    if (exoOf(ui.getS())) {
      const att = exoAtt(ui.getS(), pa);
      if (!att) { ui.toast(`ETS : aucun appareil ne répond à l'adresse ${pa}. Cet appareil n'est pas installé dans la maquette de l'exercice.`, 6000); etsLog(sim, `Téléchargement impossible : aucun appareil à l'adresse ${pa}.`); return; }
      if (normRef(rd.dev.order) !== normRef(att.ref)) { ui.toast(`ETS : type d'appareil différent à l'adresse ${pa}. Appareil installé : ${attTxt(att)}. Ton projet contient : ${rd.dev.manufacturer || ''} ${rd.dev.product || ''} (réf. ${rd.dev.order || '?'}). Téléchargement refusé : remplace-le dans ETS.`, 9000); etsLog(sim, `Téléchargement refusé : type d'appareil différent à l'adresse ${pa} (installé : réf. ${att.ref}).`); return; }
    }
    const holders = sim.rt.devices.filter(d => isPhys(d) && slot(sim, d.pa).addr === pa && !sim.fault('device_off', f => f.pa === d.pa) && !sim.fault('device_dead', f => f.pa === d.pa));
    if (!holders.length) { ui.toast(`ETS : aucun appareil ne répond à l'adresse ${pa}. Programme d'abord l'adresse physique.`, 5000); etsLog(sim, `Téléchargement impossible : aucun appareil à l'adresse ${pa}.`); return; }
    if (holders.length > 1) { ui.toast(`ETS : plusieurs appareils répondent à ${pa} (adresse en double).`, 5000); etsLog(sim, `Téléchargement impossible : adresse ${pa} en double.`); return; }
    const h = holders[0];
    if (prodKey(h.dev) !== prodKey(rd.dev)) { ui.toast(`ETS : l'appareil à l'adresse ${pa} n'est pas du bon type (${h.dev.product || h.dev.order}). Téléchargement refusé.`, 6000); etsLog(sim, `Téléchargement refusé : type d'appareil différent à l'adresse ${pa}.`); return; }
    busyApp = pa; etsLog(sim, `Téléchargement de l'application dans ${pa}…`); ui.toast(`Téléchargement de l'application dans ${pa}…`, 1200); ui.renderAll();
    setTimeout(() => {
      busyApp = null;
      if (slot(sim, h.pa).addr !== pa) { etsLog(sim, `Téléchargement interrompu : l'appareil ${pa} ne répond plus.`); ui.toast(`Téléchargement interrompu : ${pa} ne répond plus.`); ui.renderAll(); return; }
      slot(sim, h.pa).loaded = image(rd.dev);
      etsLog(sim, `Application téléchargée dans ${pa} (${rd.dev.product || rd.dev.name}).`);
      if (h !== rd) warn(sim, `Le programme de ${pa} a été chargé dans ${devName(h)} : ce n'est pas l'appareil prévu.`);
      ui.toast(`Application téléchargée dans ${pa}.`); ui.rebuild();
    }, 1000);
  }
  function progAll() { const sim = ui.sim; for (const rd of sim.rt.devices) if (isPhys(rd)) Object.assign(slot(sim, rd.pa), { addr: rd.pa, loaded: image(rd.dev) }); etsLog(sim, 'Formateur : tous les appareils ont été programmés.'); ui.rebuild(); }
  function factory(pa) {
    const sim = ui.sim; const list = pa ? [pa] : sim.rt.devices.filter(isPhys).map(d => d.pa);
    list.forEach(p => { Object.assign(slot(sim, p), { addr: FACTORY, loaded: null }); sim.setProg(p, false); });
    etsLog(sim, pa ? `${pa} remis en sortie d'usine (${FACTORY}).` : `Tous les appareils remis en sortie d'usine (${FACTORY}).`);
    ui.rebuild();
  }

  // ---------------------------------------------------------------- affichage (appelé par les points d'accroche)
  const ST_STYLE = { ok: 'color:var(--ok, #15803D)', warn: 'color:var(--warn)', ko: 'color:var(--err)' };
  const stBadge = st => (st ? `<span class="badge" style="${ST_STYLE[st.c]};font-weight:600">${ui.esc(st.txt)}</span>` : '');
  function counts(sim) { const L = sim.rt.devices.filter(isPhys); return { n: L.length, ok: L.filter(d => status(sim, d).k === 'ok').length }; }
  function etsButtons(rd) {
    const e = ui.esc, pa = e(rd.pa);
    return `<div class="row" style="margin-top:6px"><button class="btn sm" data-cfa="addr" data-pa="${pa}">Programmer l'adresse physique</button><button class="btn sm pri" data-cfa="app" data-pa="${pa}" ${busyApp ? 'disabled' : ''}>Programmer l'application</button>${ui.isF() ? `<button class="btn sm" data-cfa="factory" data-pa="${pa}">Sortie d'usine</button>` : ''}</div>`;
  }
  function pendingHtml() {
    if (!pendingAddr) return '';
    const e = ui.esc, sim = ui.sim;
    // l'apprenti choisit lui-même sur quel appareil il appuie (comme sur l'installation)
    const btns = sim.rt.devices.filter(isPhys).map(d => `<button class="btn sm" data-act="bus-prog" data-pa="${e(d.pa)}" title="${e(d.dev.name || d.dev.product || '')}">Prog ${e(d.dev.name || d.dev.product || d.pa).slice(0, 28)}${(sim.prog || {})[d.pa] ? ' (LED allumée)' : ''}</button>`).join('');
    return `<div class="card" style="border-color:var(--warn)"><b>ETS attend l'appui sur un bouton de programmation</b><div class="small">Adresse à programmer : <b>${e(pendingAddr)}</b>. Appuie sur le bouton Prog de l'appareil voulu :</div><div class="row" style="margin-top:6px;flex-wrap:wrap">${btns}</div><div class="muted small" style="margin-top:4px">Aussi possible en 3D : clique sur l'appareillage pour le retourner, puis sur son bouton rouge PROG (ou vue Ligne bus).</div><button class="btn sm" data-cfa="cancel" style="margin-top:6px">Annuler</button></div>`;
  }
  // fenêtre 3D d'un bouton-poussoir : bouton Prog + état
  function progHtml(rd) {
    const st = ui && status(ui.sim, rd); if (!st) return '';
    const on = (ui.sim.prog || {})[rd.pa];
    return `<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:6px"><div class="small">Programmation : ${stBadge(st)}</div><div class="row" style="margin-top:6px"><button class="btn sm" data-act="bus-prog" data-pa="${ui.esc(rd.pa)}">Bouton Prog${on ? ' (LED allumée)' : ''}</button></div></div>`;
  }
  // bandeau en tête du panneau
  // ---------------------------------------------------------------- exercice KNX : matériel installé
  // Le matériel de l'exercice est celui « posé » dans la maquette : le projet ETS doit utiliser les mêmes références.
  const normRef = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const exoOf = S => (S && S.cfg && S.cfg.exoKnx) || null;
  const exoAtt = (S, pa) => { const X = exoOf(S); return X ? X.materiel.find(a => a.pa === pa) || null : null; };
  const attTxt = a => `${a.fab} ${a.nom} (réf. ${a.ref})`;
  // état de chaque appareil attendu par rapport au projet importé
  function exoState(S, a) {
    const d = S.project.devices.find(x => x.pa === a.pa);
    if (!d || d.exo) return { k: 'attente', txt: 'pas encore dans le projet' };
    return normRef(d.order) === normRef(a.ref) ? { k: 'ok', txt: 'bonne référence' } : { k: 'ko', txt: `mauvais appareil dans le projet : ${d.manufacturer || ''} ${d.product || ''} (réf. ${d.order || '?'})` };
  }
  function exoProblems(S) {
    const X = exoOf(S); if (!X) return [];
    const out = X.materiel.map(a => ({ a, st: exoState(S, a) })).filter(x => x.st.k !== 'ok').map(x => x.st.k === 'ko' ? `${x.a.pa} : ${x.st.txt}, il faut ${attTxt(x.a)}` : `${x.a.pa} absent du projet (${attTxt(x.a)})`);
    for (const d of S.project.devices) if (!d.exo && /^\d+\.\d+\.\d+$/.test(d.pa) && !X.materiel.some(a => a.pa === d.pa)) out.push(`${d.pa} n'existe pas dans la maquette`);
    return out;
  }
  function exoCard(S) {
    const X = exoOf(S), e = ui.esc; if (!X || S.ui.nav !== 'programmer') return '';
    const col = { ok: 'var(--ok,#1E7D3A)', ko: 'var(--err,#B3261E)', attente: 'var(--text-2,#5B666C)' };
    const rows = X.materiel.map(a => { const st = exoState(S, a); return `<tr><td><b>${e(a.pa)}</b></td><td>${e(a.role)}</td><td>${e(a.fab)} – ${e(a.nom)}<br><b>réf. ${e(a.ref)}</b></td><td style="color:${col[st.k]}">${e(st.txt)}</td></tr>`; }).join('');
    return `<div class="card" style="margin-bottom:10px"><b>Exercice : ${e(X.titre)}</b><div class="muted small" style="margin:2px 0 6px">Matériel installé dans la maquette. Dans ETS, insère chaque appareil depuis le catalogue avec <b>cette référence</b> et cette adresse physique, puis importe ton projet. Un autre appareil ne pourra pas être programmé. En 3D, clique sur un appareil pour revoir sa référence.</div>
      <table class="small" style="width:100%;border-collapse:collapse"><tbody>${rows}</tbody></table></div>`;
  }

  function panelTop(S) {
    const sim = ui.sim, e = ui.esc; if (!sim.rt) return '';
    const isList = S.ui.nav === 'programmer' && (S.ui.projTab || 'appareils') === 'appareils' && !S.ui.dev;
    const phys = sim.rt.devices.filter(isPhys);
    if (!phys.length) return '';
    if (!real(sim)) return isList ? `<div class="card"><div class="row between"><b>Programmation réaliste</b><label class="small"><input type="checkbox" data-cfa="real"> activer</label></div><div class="muted small">Désactivée : les appareils fonctionnent dès l'import, sans téléchargement.</div></div>` : '';
    const c = counts(sim);
    if (!isList) {
      if (!['piloter', 'programmer', 'depanner', 'verifier'].includes(S.ui.nav) || S.ui.dev) return pendingHtml();
      return pendingHtml() + (c.ok < c.n ? `<div class="card" style="border-color:var(--warn)"><b>${c.n - c.ok} appareil(s) à programmer sur ${c.n}</b><div class="small">Comme sur une vraie installation, un appareil ne fonctionne qu'après le téléchargement de son adresse physique puis de son application.</div><button class="btn sm pri" data-cfa="open" style="margin-top:6px">Programmer les appareils</button></div>` : '');
    }
    let h = `<div class="card"><div class="row between"><b>Programmation ETS (réaliste)</b><label class="small"><input type="checkbox" data-cfa="real" checked> activée</label></div>
      <div class="small">${c.ok} / ${c.n} appareil(s) à jour. Pour chaque appareil : 1. Programmer l'adresse physique puis appuyer sur son bouton Prog, 2. Programmer l'application. En 3D, clique sur un appareillage pour le retourner et voir son bouton Prog ; clique sur le tableau pour le voir de près et appuyer sur la touche Prog d'un module. Après une modification (liaisons, flags, paramètres), reprogramme l'application.</div>
      ${ui.isF() ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-cfa="all">Tout programmer (formateur)</button><button class="btn sm danger" data-cfa="factory-all">Tout remettre en sortie d'usine</button></div>` : ''}</div>${pendingHtml()}`;
    // le cadre « ETS attend… » reste en haut ; anchored() garde la fiche en cours au même endroit à l'écran
    h += `<div class="list" style="margin-bottom:12px">${phys.map(rd => { const st = status(sim, rd); return `<div class="card" data-cfacard="${e(rd.pa)}" style="padding:8px 10px;${rd.pa === selPa ? HILITE : ''}"><div class="row between"><span><b>${e(rd.pa)}</b> ${e(rd.dev.name || rd.dev.product || '')}</span>${stBadge(st)}</div>${st.k === 'ok' ? '' : etsButtons(rd)}</div>`; }).join('')}</div>`;
    return h;
  }
  // fiche appareil (Programmer › Appareils › appareil)
  function deviceHtml(rd) {
    const sim = ui.sim, e = ui.esc; let h = '';
    const st = status(sim, rd);
    if (st) h += `<div class="card" data-cfacard="${e(rd.pa)}" style="margin-top:10px;${rd.pa === selPa ? HILITE : ''}"><div class="row between"><b>Programmation ETS</b>${stBadge(st)}</div><div class="muted small">Adresse physique actuelle de l'appareil : ${e(slot(sim, rd.pa).addr)}</div>${etsButtons(rd)}</div>${pendingHtml()}`;
    if (lgApp(rd.dev) && rd.dev.cfaLg) h += lgEditor(rd);
    h += zennioHtml(rd) + lfHtml(rd) + otherHtml(rd);
    return h;
  }
  function lgEditor(rd) {
    const e = ui.esc, all = rd.dev.cfaLg, pa = rd.pa;
    const sel = (u, k, list, cur) => `<select data-cfalg="${e(pa)}|${u}|${k}" style="max-width:100%">${list.map(([v, l]) => `<option value="${e(v)}" ${String(cur) === v ? 'selected' : ''}>${e(l)}</option>`).join('')}</select>`;
    const row = (label, ctl) => `<label class="f">${label}</label>${ctl}`;
    let h = `<h2>Paramètres Legrand (comme dans ETS)</h2><p class="muted small">Lus dans le projet ETS. Une modification ici doit être reprogrammée (application) pour agir. Les objets de communication viennent d'ETS : une fonction choisie ici dont les objets n'existent pas dans le projet ETS n'enverra rien.</p>`;
    for (const b of [0, 2]) {
      const P0 = all[b];
      h += `<div class="card"><b>Canaux ${b + 1}-${b + 2}</b>${row('Usage', sel(b, 'usage', [['sep', 'utiliser séparément'], ['comb', 'utiliser en combiné']], P0.usage))}`;
      const chans = P0.usage === 'comb' ? [b] : [b, b + 1];
      for (const u of chans) {
        const p = all[u], comb = P0.usage === 'comb', fn = comb ? p.fnc : p.fn;
        h += `<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:6px"><b class="small">${comb ? `Canal ${b + 1}-${b + 2}` : `Canal ${u + 1}`}</b>`;
        h += comb ? row('Fonction', sel(u, 'fnc', FN_COMB, p.fnc)) : row('Fonction', sel(u, 'fn', FN_SEP, p.fn));
        if (!comb && fn === 'com') h += row('Réaction sur appui court', sel(u, 'court', RE_OPT, p.court)) + row('Réaction sur appui long', sel(u, 'long', RE_OPT, p.long));
        if (!comb && fn === 'vol') h += row('Réaction sur appui court', sel(u, 'vcourt', VCOURT, p.vcourt)) + row('Réaction sur appui long', sel(u, 'vlong', VLONG, p.vlong)) + row('Relâchement après appui long', sel(u, 'vrel', [['0', 'Pas de réaction'], ['stop', 'Stop']], p.vrel));
        if (!comb && fn === 'var') h += row('Valeur de variation sur appui long', sel(u, 'dlong', [['pm', 'Var +/-'], ['plus', 'Var+'], ['moins', 'Var-']], p.dlong)) + row('Sur relâchement de l\'appui', sel(u, 'drel', [['stop', 'Stop'], ['0', 'Pas de réaction']], p.drel));
        if (!comb && fn === 'sc') h += row('Numéro de scène (appui long = mémoriser)', sel(u, 'scn', Array.from({ length: 65 }, (_, i) => [String(i), String(i)]), p.scn));
        if (fn && fn !== 'nu') h += row('Action sur appui long min.', sel(u, 'lpt', LPT, p.lpt)) + row('Ajouter l\'objet « Activer »', sel(u, 'blk', [['non', 'Non'], ['oui', 'Oui']], p.blk));
        h += '</div>';
      }
      h += '</div>';
    }
    return h;
  }
  function keyHtml(s) {
    const e = ui.esc, all = lgParams(ui.sim, s.rd), pp = s.lg.pp;
    const led = s.fb.length ? `<span class="led" data-led="${e(s.uid)}"></span>` : '';
    // objets réellement utilisés par la fonction de la touche
    const b = pp - pp % 2, comb = all[b] && all[b].usage === 'comb', ch = comb ? b : pp, x = lgEff(ch, all);
    const K = !x ? [] : { com: [['sw', '']], var: [['sw', 'on/off'], ['dimv', 'variation']], vol: [['sw', 'montée/desc.'], ['stop', 'stop']], sc: [['scene', 'scène']] }[x.fn];
    const out = K.map(([k, l]) => [lgObj(s.rd, ch, k), l]).filter(([ob]) => ob);
    const st = x ? [lgObj(s.rd, ch, 'st'), lgObj(s.rd, ch, 'val')].filter(Boolean) : [];
    return `<div class="key"><div class="kl"><span>${e(s.label)}</span>${led}</div><div class="muted small">${e(lgKeyDesc(all, pp))}</div>${x ? gaHtml(s.rd, out, st) : ''}<div class="kb"><button data-hold="${e(s.uid)}" data-how="lgdown" title="Clic = appui court · maintenir = appui long">${e(lgKeyLabel(all, pp))}</button></div></div>`;
  }
  // adresses de groupe d'une touche : celles réellement programmées dans l'appareil (programmation réaliste)
  function effLinks(rd, ob) { const L = loaded(ui.sim, rd); if (L === undefined) return ob.links; if (!L) return null; return ((L.objs[ob.key] || {}).links) || []; }
  function gaHtml(rd, out, stObjs) {
    const e = ui.esc, gas = ui.getS().project.gas;
    const ga = g => `<b>${e(g)}</b>${gas[g] && gas[g].name ? ` ${e(gas[g].name)}` : ''}`;
    if (loaded(ui.sim, rd) === null) return `<div class="small" style="color:var(--err)">Non programmé : n'envoie rien</div>`;
    const send = out.map(([ob, l]) => { const L = effLinks(rd, ob); return `${l ? `${e(l)} ` : ''}→ ${L.length ? ga(L[0]) : '<i>aucune adresse</i>'}`; }).join('<br>');
    const fb = stObjs.map(ob => effLinks(rd, ob)).filter(L => L.length).map(L => ga(L[0]));
    return `<div class="small" style="margin:2px 0 4px">${send}${fb.length ? `<br><span class="muted">état ← ${fb.join(', ')}</span>` : ''}</div>`;
  }
  // touches des autres boutons (version d'origine) : même affichage des adresses
  function senderGa(s) {
    if (!ui || s.lg) return '';
    const out = [['sw', ''], ['dim', 'variation'], ['move', 'montée/desc.'], ['stop', 'stop'], ['scene', 'scène'], ['level', 'valeur'], ['pos', 'position']].filter(([k]) => s[k]).map(([k, l]) => [s[k], l]);
    return out.length ? gaHtml(s.rd, out, s.fb) : '';
  }
  const busBadge = rd => { const st = ui && status(ui.sim, rd); return st && st.k !== 'ok' ? `<span class="badge" style="${ST_STYLE[st.c]}">${ui.esc(st.k === 'usine' ? FACTORY : st.k === 'modif' ? 'à reprogrammer' : st.k === 'app' ? 'sans application' : 'à vérifier')}</span>` : ''; };
  function busHtml(rd) {
    const st = status(ui.sim, rd); if (!st) return '';
    return `<h3>ETS (programmation réaliste)</h3><div class="small">État : ${stBadge(st)}</div>${etsButtons(rd)}${pendingHtml()}`;
  }

  // ---------------------------------------------------------------- événements propres au module
  function onClick(e) {
    const t = e.target.closest('[data-cfa]'); if (!t || !ui) return;
    if (t.matches('input[type=checkbox]')) return; // traité dans onChange
    const a = t.dataset.cfa, pa = t.dataset.pa;
    if (/^amb-/.test(a)) { ambianceClick(a, t); return; }
    if (a === 'cablage') { toggleCablage(); return; }
    if (pa && ['addr', 'app', 'factory'].includes(a)) selPa = pa;
    if (a === 'addr') progAddr(pa);
    else if (a === 'app') progApp(pa);
    else if (a === 'factory') { if (confirm(`Remettre ${pa} en sortie d'usine (adresse ${FACTORY}, sans application) ?`)) factory(pa); }
    else if (a === 'factory-all') { if (confirm('Remettre tous les appareils en sortie d\'usine ?')) factory(null); }
    else if (a === 'all') progAll();
    else if (a === 'cancel') { pendingAddr = null; etsLog(ui.sim, 'Programmation de l\'adresse physique annulée.'); ui.renderAll(); }
    else if (a === 'open') { const S = ui.getS(); S.ui.nav = 'programmer'; S.ui.projTab = 'appareils'; S.ui.dev = null; ui.renderAll(); }
  }
  // en programmation réaliste, « Recharger le programme » et « Remplacer l'appareil » suivent la procédure ETS
  function onClickCapture(e) {
    const t = e.target.closest('[data-act="bus-reprog"],[data-act="bus-replace"]'); if (!t || !ui) return;
    const sim = ui.sim, rd = sim.rt.devices.find(d => d.pa === t.dataset.pa);
    if (!real(sim) || !isPhys(rd)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (t.dataset.act === 'bus-reprog') return progApp(rd.pa);
    if (!confirm(`Remplacer l'appareil ${rd.pa} par un appareil neuf de même référence ? Il sera en sortie d'usine : il faudra programmer son adresse physique puis son application.`)) return;
    const S = ui.getS(); const f = sim.faults.find(x => x.active !== false && x.type === 'device_dead' && x.pa === rd.pa);
    if (f) { f.active = false; f.resolved = 'remplacement'; ui.applyFaults(); }
    (S.cfg.repairs = S.cfg.repairs || []).push({ pa: rd.pa, action: 'remplacement', ok: !!f, at: Date.now() });
    Object.assign(slot(sim, rd.pa), { addr: FACTORY, loaded: null });
    etsLog(sim, `${rd.pa} remplacé par un appareil neuf (${FACTORY}, sans application).`);
    ui.toast(`Appareil neuf posé à la place de ${rd.pa} : programme son adresse physique puis son application.`, 5000);
    ui.rebuild();
  }
  function onChange(e) {
    const t = e.target; if (!ui) return;
    if (t.dataset.cfa === 'real') {
      const sim = ui.sim; sim.cfg.cfaReal = t.checked; pendingAddr = null;
      if (t.checked && !Object.keys(sim.cfg.cfaProg || {}).length && confirm('Activer la programmation réaliste ?\n\nOK : tous les appareils partent en sortie d\'usine (à programmer).\nAnnuler : ils sont considérés comme déjà programmés.')) sim.cfg.cfaProg = {};
      else if (t.checked && !Object.keys(sim.cfg.cfaProg || {}).length) { for (const rd of sim.rt.devices) if (isPhys(rd)) Object.assign(slot(sim, rd.pa), { addr: rd.pa, loaded: image(rd.dev) }); }
      ui.rebuild(); return;
    }
    if (t.dataset.cfalg) {
      const [pa, u, k] = t.dataset.cfalg.split('|'); const d = ui.getS().project.devices.find(x => (x.pa || x.id) === pa);
      if (d && d.cfaLg && d.cfaLg[+u]) { d.cfaLg[+u][k] = t.value; ui.rebuild(); }
    }
  }
  document.addEventListener('click', onClickCapture, true);
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);

  // le parseur signale un nouvel import : programmation réaliste activée, appareils en sortie d'usine
  const oParse = KnxParse.parse;
  KnxParse.parse = async (...a) => { const p = await oParse(...a); pendingImport = true; return p; };

  // ---------------------------------------------------------------- vue arrière d'un appareillage (onglet Programmer)
  // Comme en vrai, le bouton Prog d'un bouton-poussoir est derrière : un clic sur la plaque en 3D
  // la sort du mur, la retourne et zoome sur le mécanisme (bouton Prog, LED, bornier bus).
  let flip = null;
  const paOfPlate = (S, name) => { const e = Object.entries(S.cfg.devAssoc).find(([, v]) => v === name); return e ? e[0] : null; };
  function labelSprite(text, w, h) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d');
    g.fillStyle = 'rgba(0,53,102,.92)'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#ffd707'; g.font = 'bold 54px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 50);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); sp.scale.set(w, h, 1); sp.name = 'CFA_LABEL'; sp.renderOrder = 20; return sp;
  }
  function mechanism() {
    const g = new THREE.Group(); g.name = 'CFA_MECA';
    const mk = (name, x0, y0, z0, x1, y1, z1, col, em) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, emissive: em || 0x000000 }));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.name = name; g.add(m); return m;
    };
    mk('CFA_MECA_BOITIER', -0.03, -0.032, -0.032, -0.0046, 0.032, 0.032, 0x3a3d42);
    mk('CFA_PROG_BTN', -0.035, 0.004, -0.009, -0.03, 0.022, 0.009, 0xd32f2f);
    // LED de programmation : ronde, juste à droite du bouton, avec un halo rouge quand elle est allumée
    const led = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 24), new THREE.MeshStandardMaterial({ color: 0x3a1414, roughness: 0.3 }));
    led.rotation.z = Math.PI / 2; led.position.set(-0.032, 0.013, 0.018); led.name = 'CFA_PROG_LED'; g.add(led);
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gg = gc.getContext('2d');
    const rg = gg.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,60,60,1)'); rg.addColorStop(0.35, 'rgba(255,0,0,.55)'); rg.addColorStop(1, 'rgba(255,0,0,0)'); gg.fillStyle = rg; gg.fillRect(0, 0, 64, 64);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(0.022, 0.022, 1); glow.position.set(-0.035, 0.013, 0.018); glow.name = 'CFA_LED_GLOW'; glow.visible = false; glow.raycast = () => {}; g.add(glow);
    const l3 = labelSprite('LED', 0.014, 0.0065); l3.position.set(-0.04, 0.003, 0.018); l3.raycast = () => {}; g.add(l3);
    mk('CFA_BUS_ROUGE', -0.038, -0.026, -0.012, -0.03, -0.012, -0.002, 0xc62828);
    mk('CFA_BUS_NOIR', -0.038, -0.026, 0.002, -0.03, -0.012, 0.012, 0x111111);
    const l1 = labelSprite('PROG', 0.03, 0.011); l1.position.set(-0.04, 0.03, 0); g.add(l1);
    const l2 = labelSprite('BUS KNX', 0.034, 0.011); l2.position.set(-0.042, -0.03, 0); g.add(l2);
    return g;
  }
  const progView = S => S.ui.nav === 'programmer';
  // remise en place : la caméra repart de là où l'utilisateur l'a laissée
  function unflip(sc) { if (!flip) return; flip.camTo = sc.cam.position.clone(); flip.tgtTo = sc.controls.target.clone(); flip.dir = -1; }
  function startFlip(sc, S, obj) {
    if (flip && flip.obj === obj) { unflip(sc); return; }
    if (flip) endFlipNow(sc);
    if (sc.mode !== '3d') sc.setMode('3d');
    const tip = document.getElementById('tip'); if (tip) tip.hidden = true;
    const mech = mechanism(); obj.add(mech);
    const n = new THREE.Vector3(1, 0, 0).applyQuaternion(obj.quaternion);           // sortie du mur (repère du parent)
    const nw = new THREE.Vector3(1, 0, 0).applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()));
    const pw = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()).addScaledVector(nw, 0.12);
    flip = { obj, mech, t: 0, dir: 1, basePos: obj.position.clone(), baseQuat: obj.quaternion.clone(), n,
      camFrom: sc.cam.position.clone(), tgtFrom: sc.controls.target.clone(), camTo: pw.clone().addScaledVector(nw, 0.55).add(new THREE.Vector3(0, 0.06, 0)), tgtTo: pw };
  }
  function endFlipNow(sc) {
    if (!flip) return;
    flip.obj.position.copy(flip.basePos); flip.obj.quaternion.copy(flip.baseQuat); flip.obj.remove(flip.mech); flip.obj.updateMatrixWorld(true);
    sc.cam.position.copy(flip.camFrom); sc.controls.target.copy(flip.tgtFrom); sc.controls.update();
    flip = null;
  }
  function animFlip(sc, S) {
    if (!flip) return;
    if (!progView(S) && flip.dir >= 0) unflip(sc);
    const now = performance.now(); const dt = flip.last ? Math.min(0.1, (now - flip.last) / 1000) : 0; flip.last = now;
    const o = flip.obj;
    if (flip.dir !== 0) {
      flip.t = Math.max(0, Math.min(1, flip.t + flip.dir * dt / 0.6));
      const e = flip.t < 0.5 ? 2 * flip.t * flip.t : 1 - Math.pow(-2 * flip.t + 2, 2) / 2;
      o.position.copy(flip.basePos).addScaledVector(flip.n, 0.12 * Math.min(1, e * 1.6));
      o.quaternion.copy(flip.baseQuat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * Math.max(0, (e - 0.2) / 0.8)));
      sc.cam.position.lerpVectors(flip.camFrom, flip.camTo, e); sc.controls.target.lerpVectors(flip.tgtFrom, flip.tgtTo, e);
      sc.controls.update();
    }
    const pa = paOfPlate(S, o.name), on = pa && (ui.sim.prog || {})[pa];
    const led = flip.mech.getObjectByName('CFA_PROG_LED'); if (led) { led.material.color.set(on ? 0xff3030 : 0x3a1414); led.material.emissive.set(on ? 0xff0000 : 0x000000); }
    const glow = flip.mech.getObjectByName('CFA_LED_GLOW'); if (glow) glow.visible = !!on;
    if (flip.t >= 1 && flip.dir > 0) flip.dir = 0;            // retourné : la caméra reste libre
    if (flip.t <= 0 && flip.dir < 0) endFlipNow(sc);
  }
  // ---------------------------------------------------------------- zoom sur le tableau (onglet Programmer)
  // Un clic sur le tableau rapproche la caméra de la face avant ; on appuie ensuite sur la touche Prog
  // du bon module (petite touche grise en haut à droite, LED rouge à côté), comme pour les boutons-poussoirs.
  let zoom = null;
  const tabRoot = sc => sc.byName.TAB_Atelier || sc.byName.TAB_Cabine || Object.values(sc.byName).find(o => o.userData.knx_type === 'tableau' && /^TAB_[A-Za-z]+$/.test(o.name));
  const isTab = o => !!o && (o.userData.knx_type === 'module_knx' || o.userData.knx_type === 'tableau');
  function startZoom(sc) {
    const t = tabRoot(sc); if (!t) return false;
    if (flip) endFlipNow(sc);
    if (sc.mode !== '3d') sc.setMode('3d');
    const bt = new THREE.Box3().setFromObject(t), st = bt.getSize(new THREE.Vector3());
    // cadrage sur les modules KNX (touches Prog lisibles) ; à défaut, tout le tableau
    const mods = Object.values(sc.byName).filter(o => /^MOD_/.test(o.name) && o.userData.knx_type && o.visible !== false); // corps des modules (pas leurs pièces)
    const b = mods.length ? mods.reduce((a, o) => a.union(new THREE.Box3().setFromObject(o)), new THREE.Box3()) : bt;
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    // la face avant est perpendiculaire à l'axe le plus mince du panneau, côté caméra
    const n = st.x < st.z ? new THREE.Vector3(Math.sign(sc.cam.position.x - c.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(sc.cam.position.z - c.z) || 1);
    const w = n.x ? s.z : s.x, h = s.y, f = Math.tan(sc.cam.fov * Math.PI / 360);
    const d = Math.max(h / 2 / f, w / 2 / f / Math.max(sc.cam.aspect, 0.3)) * 1.25 + 0.05;
    zoom = { t: 0, dir: 1, camFrom: sc.cam.position.clone(), tgtFrom: sc.controls.target.clone(), camTo: c.clone().addScaledVector(n, d), tgtTo: c.clone() };
    const tip = document.getElementById('tip'); if (tip) tip.hidden = true;
    return true;
  }
  function unzoom(sc) { if (!zoom) return; zoom.camTo = sc.cam.position.clone(); zoom.tgtTo = sc.controls.target.clone(); zoom.dir = -1; }
  function animZoom(sc, S) {
    if (!zoom) return;
    if (!progView(S) && zoom.dir >= 0) unzoom(sc);
    const now = performance.now(); const dt = zoom.last ? Math.min(0.1, (now - zoom.last) / 1000) : 0; zoom.last = now;
    if (zoom.dir !== 0) {
      zoom.t = Math.max(0, Math.min(1, zoom.t + zoom.dir * dt / 0.7));
      const e = zoom.t < 0.5 ? 2 * zoom.t * zoom.t : 1 - Math.pow(-2 * zoom.t + 2, 2) / 2;
      sc.cam.position.lerpVectors(zoom.camFrom, zoom.camTo, e); sc.controls.target.lerpVectors(zoom.tgtFrom, zoom.tgtTo, e); sc.controls.update();
    }
    if (zoom.t >= 1 && zoom.dir > 0) zoom.dir = 0;             // zoomé : la caméra reste libre
    if (zoom.t <= 0 && zoom.dir < 0) zoom = null;
  }
  function progPress(pa, what) {
    const sim = ui.sim;
    if (!(sim.voltage(pa) > 0) || sim.fault('device_dead', f => f.pa === pa)) { ui.toast('La LED de programmation ne s\'allume pas.'); return; }
    const on = !(sim.prog || {})[pa];
    etsLog(sim, `Appui sur le bouton de programmation ${what} ${pa} : LED ${on ? 'allumée' : 'éteinte'}.`);
    sim.setProg(pa, on); selPa = pa;
    ui.renderAll();
  }
  // clic dans le tableau : touche Prog d'un module, ou zoom
  function clickTab(sc, p, S) {
    const hn = (p.hit && p.hit.name) || '';
    const m = hn.match(/^(.*?)_(?:TOUCHE_)?PROG$/);
    if (zoom && zoom.dir >= 0 && m) {
      const pa = paOfPlate(S, m[1]);
      if (!pa) { ui.toast('Aucun appareil du projet n\'est associé à ce module : choisis-le dans la fiche de l\'appareil (Programmer › Appareils).', 4000); return true; }
      progPress(pa, 'du module');
      return true;
    }
    if (!zoom || zoom.dir < 0) {
      if (startZoom(sc)) ui.toast('Tableau : clique sur la touche Prog du bon module (petite touche grise en haut à droite, la LED rouge à côté s\'allume). Clique à côté du tableau pour revenir à la vue complète.', 6000);
      return true;
    }
    if (p.o.userData.knx_type === 'module_knx') {
      const pa = paOfPlate(S, p.o.name), att = pa && exoAtt(S, pa);
      ui.toast(att ? `${pa} – ${att.role}. Dans ETS : ${attTxt(att)}. Pour la programmation, clique sur sa petite touche Prog (en haut à droite du module).` : 'Clique sur la petite touche Prog en haut à droite du module.', att ? 8000 : 2500);
    }
    return true;
  }

  // clic en 3D dans l'onglet Programmer : retourne la plaque / appuie sur son bouton Prog
  function click3d(sc, p, S) {
    if (!progView(S)) return false;
    // tableau : zoom, puis touche Prog de chaque module
    if (p && p.o && isTab(p.o)) return clickTab(sc, p, S);
    if (zoom && zoom.dir >= 0) { unzoom(sc); return true; } // clic à côté du tableau : retour à la vue complète
    // clic à côté de la plaque retournée : elle se remet en place et la vue complète revient
    if (flip && flip.dir >= 0 && (!p || !p.o || p.o !== flip.obj)) { unflip(sc); return true; }
    if (!p || !p.o || p.o.userData.knx_type !== 'bouton_poussoir') return false;
    const pa = paOfPlate(S, p.o.name);
    if (p.hit && p.hit.name === 'CFA_PROG_BTN' && pa) { progPress(pa, 'de l\'appareillage'); return true; }
    if (p.hit && /^CFA_/.test(p.hit.name)) return true;
    if (pa) selPa = pa;
    startFlip(sc, S, p.o); ui.renderAll();
    const att = pa && exoAtt(S, pa); // exercice : référence à insérer dans ETS
    if (att && (!flip || flip.dir > 0)) { ui.toast(`${pa} – ${att.role}. Dans ETS : ${attTxt(att)}. Clique sur le bouton rouge PROG pour la programmation, à côté pour revenir.`, 8000); return true; }
    if (!flip || flip.dir > 0) ui.toast("Arrière de l'appareillage : clique sur le bouton rouge PROG. La LED rouge à côté s'allume en mode programmation. Clique à côté de la plaque pour revenir à la vue complète.", 5000);
    return true;
  }

  // halo jaune autour de l'appareil en 3D, uniquement dans l'onglet Programmer
  // ---------------------------------------------------------------- murs transparents
  // Un mur (ou le plafond) placé entre la caméra et le point visé devient transparent ;
  // il ne bloque plus les clics, on peut donc agir sur ce qui est derrière.
  const WALL_RX = /^(MUR|PLAFOND|CLOISON)|wall/i;
  const wallRay = new THREE.Ray();
  let wallsAt = 0;
  function fadeWall(o, on) {
    if (!!o.userData.cfaFaded === on) return;
    o.userData.cfaFaded = on;
    o.traverse(m => {
      if (!m.isMesh) return;
      if (on) {
        m.userData.cfaMat = m.material; m.userData.cfaRay = m.raycast;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material).clone();
        mat.transparent = true; mat.opacity = 0.15; mat.depthWrite = false;
        m.material = mat; m.raycast = () => {};
      } else if (m.userData.cfaMat) {
        m.material.dispose(); m.material = m.userData.cfaMat; m.raycast = m.userData.cfaRay;
        delete m.userData.cfaMat; delete m.userData.cfaRay;
      }
    });
  }
  function walls(sc) {
    const now = performance.now(); if (now - wallsAt < 80) return; wallsAt = now;
    const list = Object.values(sc.byName).filter(o => WALL_RX.test(o.name) && !/^SOL/.test(o.name));
    if (sc.mode !== '3d') { list.forEach(o => fadeWall(o, false)); return; }
    const cam = sc.cam.position, tgt = sc.controls.target, dist = cam.distanceTo(tgt);
    wallRay.origin.copy(cam); wallRay.direction.copy(tgt).sub(cam).normalize();
    const hit = new THREE.Vector3();
    for (const o of list) {
      const box = new THREE.Box3().setFromObject(o);
      const p = box.containsPoint(cam) ? cam : wallRay.intersectBox(box, hit);
      fadeWall(o, !!p && cam.distanceTo(p) < dist - 0.02);
    }
  }

  // luminaires gris (une seule fois) pour les distinguer du plafond blanc ; allumés, ils deviennent lumineux
  function greyLamps(sc) {
    for (const L of Object.values(sc.loads || {})) {
      if (!/^eclairage/.test(L.type) || !L.obj || L.obj.userData.cfaGris) continue;
      L.obj.userData.cfaGris = true;
      L.obj.traverse(m => { if (m.isMesh && m.material && m.material.color) { m.material = m.material.clone(); m.material.color.set(0x7d8085); } });
    }
  }

  // ---------------------------------------------------------------- charges synchronisées avec les télégrammes 3D
  // Quand les télégrammes sont affichés, la lampe (ou le volet) ne change d'aspect qu'à l'arrivée du rond :
  // 750 ms de trajet jusqu'à l'actionneur, + 750 ms pour l'impulsion rouge module → charge.
  // Seul l'affichage 3D est retardé : la simulation, le moniteur et les états restent instantanés.
  const lastRx = {};            // canal → heure de la dernière réception d'un télégramme
  const shown = {};             // charge 3D → { last, shown, q: [{ at, st }] }
  function delayFor(sc, S, ch) {
    const n = S.cfg.devAssoc[ch.rd.pa], o = n && sc.byName[n];
    return o && o.userData.knx_type === 'module_knx' && o.visible !== false ? 1500 : 750;
  }
  function wrapApplyLoad(sc, S) {
    if (sc.cfaWrapped) return; sc.cfaWrapped = true;
    const orig = sc.applyLoad;
    sc.applyLoad = function (n, ch) {
      if (!ch) { delete shown[n]; return orig.call(this, n, ch); }
      const snap = { on: ch.st.on, level: ch.st.level, pos: ch.st.pos, slat: ch.st.slat, moving: ch.st.moving };
      const live = !this.showBus || S.ui.center === 'bus' || document.hidden;
      let d = shown[n];
      if (live || !d) { shown[n] = { last: snap, shown: snap, q: [] }; return orig.call(this, n, ch); }
      const now = performance.now();
      if (JSON.stringify(snap) !== JSON.stringify(d.last)) {
        // retard seulement si le changement suit un télégramme (ou prolonge un mouvement déjà retardé)
        const rx = lastRx[ch.uid] || 0, fresh = now - rx < 200;
        const lag = fresh || d.q.length ? delayFor(this, S, ch) : 0;
        if (lag) d.q.push({ at: (fresh ? rx : now) + lag, st: snap }); else d.shown = snap;   // compté depuis le télégramme
        d.last = snap;
      }
      while (d.q.length && d.q[0].at <= now) d.shown = d.q.shift().st;
      return orig.call(this, n, { ...ch, st: { ...ch.st, ...d.shown } });
    };
  }

  // ---------------------------------------------------------------- AMBIANCE : météo et jour / nuit visibles en 3D
  // Pluie qui tombe (poussée par le vent), nuages, ciel qui grisonne et lumière réduite avec la couverture nuageuse,
  // soleil, lune et étoiles, éclairs en cas d'orage, bandeau météo sur la vue 3D.
  // Rien ne change dans les calculs : la luminosité, le vent et la pluie lus par les capteurs sont ceux de la maquette.
  const AMB = { t: 0, rain: null, clouds: [], stars: null, sun: null, moon: null, flashUntil: 0, nextFlash: 0, chipAt: 0 };
  function softTex(r, g, b) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.45, `rgba(${r},${g},${b},.55)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }
  // position du soleil (même formule que la maquette : Bretagne, 47,66° N) — recalculée ici pour être juste
  // dès le changement d'heure, sans attendre la boucle de simulation
  function sunAt(t, lat = 47.66, lon = -2.76) {
    const d = new Date(t), rad = Math.PI / 180, start = Date.UTC(d.getUTCFullYear(), 0, 0), doy = (t - start) / 864e5;
    const decl = -23.44 * Math.cos(rad * (360 / 365) * (doy + 10)), utcH = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    const B = rad * (360 / 365) * (doy - 81), eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const ha = ((utcH * 60 + lon * 4 + eot) / 4 - 180) * rad, la = lat * rad, de = decl * rad;
    const el = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha));
    let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(de) - Math.sin(el) * Math.sin(la)) / (Math.cos(el) * Math.cos(la))))); if (ha > 0) az = 2 * Math.PI - az;
    return { az, el };
  }
  function sunEvents(t) {   // minutes (heure locale) du lever et du coucher du soleil
    const d = new Date(t); d.setHours(0, 0, 0, 0); let rise = 450, set = 1170, prev = null;
    for (let m = 0; m <= 1440; m += 5) { const up = sunAt(d.getTime() + m * 60000).el > 0; if (prev === false && up) rise = m; if (prev === true && !up) set = m; prev = up; }
    return { rise, set };
  }
  function sunInfo() {
    const { el, az } = sunAt(ui.sim.time), se = Math.sin(el), day = Math.max(0, Math.min(1, (se + 0.05) / 0.35));
    const d = new Date(ui.sim.time), am = d.getHours() < 12;
    const phase = se > 0.1 ? ['☀️', 'Jour'] : se > -0.1 ? ['🌅', am ? 'Lever du jour' : 'Coucher du soleil'] : ['🌙', 'Nuit'];
    return { el, az, se, day, phase };
  }
  function ambianceInit(sc) {
    const sz = sc.bbox.getSize(new THREE.Vector3()), c = sc.bbox.getCenter(new THREE.Vector3());
    AMB.c = c; AMB.R = Math.max(sz.x, sz.z) / 2 + 0.6; AMB.ground = sc.bbox.min.y; AMB.top = sc.bbox.max.y + 5;
    // pluie : 1400 gouttes autour de la cabine (pas dedans)
    const N = 1400, pos = new Float32Array(N * 6), drops = [];
    for (let i = 0; i < N; i++) {
      let x, z; do { x = c.x + (Math.random() * 2 - 1) * (AMB.R + 6); z = c.z + (Math.random() * 2 - 1) * (AMB.R + 6); } while (Math.abs(x - c.x) < sz.x / 2 + 0.15 && Math.abs(z - c.z) < sz.z / 2 + 0.15);
      drops.push({ x, z, y: AMB.ground + Math.random() * (AMB.top - AMB.ground), v: 7 + Math.random() * 3 });
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    AMB.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xa9c4dc, transparent: true, opacity: 0.55, depthWrite: false }));
    AMB.rain.frustumCulled = false; AMB.rain.raycast = () => {}; AMB.drops = drops;
    // nuages : taches douces au-dessus de la cabine, qui dérivent avec le vent
    const ct = softTex(255, 255, 255);
    AMB.clouds = Array.from({ length: 16 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, opacity: 0 }));
      const a = i / 16 * Math.PI * 2 + Math.random(), r = 10 + Math.random() * 18;
      s.position.set(c.x + Math.cos(a) * r, c.y + 9 + Math.random() * 6, c.z + Math.sin(a) * r); const k = 9 + Math.random() * 8; s.scale.set(k * 1.6, k * 0.7, 1);
      s.raycast = () => {}; s.renderOrder = -1; return s;
    });
    // étoiles
    const sp = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) { const u = Math.random() * Math.PI * 2, v = Math.acos(Math.random() * 0.95); sp.set([c.x + 80 * Math.sin(v) * Math.cos(u), c.y + 80 * Math.cos(v), c.z + 80 * Math.sin(v) * Math.sin(u)], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    AMB.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, opacity: 0, depthWrite: false }));
    AMB.stars.raycast = () => {};
    // soleil et lune
    AMB.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(255, 230, 150), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    AMB.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(225, 232, 255), transparent: true, depthWrite: false }));
    AMB.sun.raycast = AMB.moon.raycast = () => {};
    // vent : traînées d'air qui filent autour de la cabine (sens +x, comme la pluie)
    const WN = 170, wpos = new Float32Array(WN * 6);
    AMB.streaks = Array.from({ length: WN }, () => {
      let x, z; do { x = c.x + (Math.random() * 2 - 1) * (AMB.R + 7); z = c.z + (Math.random() * 2 - 1) * (AMB.R + 7); } while (Math.abs(x - c.x) < sz.x / 2 + 0.2 && Math.abs(z - c.z) < sz.z / 2 + 0.2);
      return { x, z, y: AMB.ground + 0.2 + Math.random() * (sz.y + 1.5), len: 0.5 + Math.random() * 1.2, ph: Math.random() * 6.28, k: 0.7 + Math.random() * 0.6 };
    });
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
    AMB.wind = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    AMB.wind.frustumCulled = false; AMB.wind.raycast = () => {};
    AMB.xMin = c.x - AMB.R - 7; AMB.xMax = c.x + AMB.R + 7;
    // manche à air à côté de la cabine (avant droit) : pend sans vent, à l'horizontale vers 40 km/h
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 160; const cx = cv.getContext('2d');
    for (let i = 0; i < 5; i++) { cx.fillStyle = i % 2 ? '#ffffff' : '#e8441e'; cx.fillRect(0, i * 32, 16, 32); }
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.05, 0.95, 18, 1, true).translate(0, -0.475, 0), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.DoubleSide, roughness: 0.8 }));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 2.6, 10).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.4, roughness: 0.5 }));
    const head = new THREE.Group(); head.position.y = 2.55; head.add(sock);
    AMB.sock = new THREE.Group(); AMB.sock.add(pole, head); AMB.sockHead = head; AMB.sockMesh = sock;
    AMB.sock.position.set(sc.bbox.max.x + 1.1, AMB.ground, sc.bbox.max.z + 0.6);
    AMB.sock.traverse(m => { m.raycast = () => {}; });
    AMB.sc = sc;
  }
  function ambiance(sc) {
    if (!sc.ready || !sc.bbox || !ui) return;
    if (AMB.sc !== sc || !AMB.c || !sc.bbox.getCenter(new THREE.Vector3()).equals(AMB.c)) ambianceInit(sc);
    for (const o of [AMB.rain, AMB.stars, AMB.sun, AMB.moon, AMB.wind, AMB.sock, ...AMB.clouds]) if (o.parent !== sc.scene) sc.scene.add(o);
    {   // vent : traînées et manche à air
      const now0 = performance.now(), wkm = +ui.env.weather.wind || 0, f = Math.min(1, wkm / 90), planV = sc.mode === 'plan';
      const dtw = AMB.tw ? Math.min(0.1, (now0 - AMB.tw) / 1000) : 0; AMB.tw = now0;
      const nVis = Math.round(AMB.streaks.length * Math.min(1, wkm / 70)), speed = 1.5 + wkm / 3.6 * 0.7, p = AMB.wind.geometry.attributes.position.array;
      AMB.wind.visible = !planV && nVis > 0 && !ui.env.weather.rain;   // sous la pluie, ce sont les gouttes qui montrent le vent
      AMB.wind.material.opacity = 0.12 + 0.38 * f;
      AMB.streaks.forEach((s, i) => {
        if (i >= nVis) { p.fill(0, i * 6, i * 6 + 6); return; }
        s.x += speed * s.k * dtw; if (s.x > AMB.xMax) s.x = AMB.xMin;
        const wy = Math.sin(now0 / 400 + s.ph) * 0.06 * (0.3 + f), L = s.len * (0.6 + f);
        p.set([s.x, s.y + wy, s.z, s.x - L, s.y + wy - 0.03, s.z], i * 6);
      });
      AMB.wind.geometry.attributes.position.needsUpdate = true;
      AMB.sock.visible = !planV;
      const lift = Math.min(1, wkm / 40), flap = Math.sin(now0 / (120 - 60 * f)) * (0.04 + 0.1 * f) * (wkm > 3 ? 1 : 0);
      AMB.sockHead.rotation.z = lift * (Math.PI / 2 - 0.08) + flap;           // 0 = pend, π/2 = à l'horizontale (sous le vent)
      AMB.sockHead.rotation.x = Math.sin(now0 / 230) * 0.05 * f;
      AMB.sockMesh.scale.set(0.55 + 0.45 * lift, 1, 0.55 + 0.45 * lift);      // se gonfle avec le vent
    }
    const now = performance.now(), dt = AMB.t ? Math.min(0.1, (now - AMB.t) / 1000) : 0; AMB.t = now;
    const w = ui.env.weather, cl = Math.max(0, Math.min(1, w.cloud / 100)), rain = !!w.rain, wind = +w.wind || 0;
    const dim = Math.max(cl, rain ? 0.85 : 0), { el, az, day } = sunInfo(), plan = sc.mode === 'plan';
    // lumière : moins de soleil direct et une lumière d'ensemble plus terne quand le ciel est couvert
    sc.sunL.intensity *= 1 - 0.35 * dim; sc.hemi.intensity *= 1 - 0.3 * dim;
    // éclairs (orage : pluie + vent fort + ciel couvert)
    const storm = rain && wind >= 60 && cl >= 0.8;
    if (storm && now > AMB.nextFlash) { AMB.flashUntil = now + 90 + Math.random() * 120; AMB.nextFlash = now + 2500 + Math.random() * 6000; }
    const flash = storm && now < AMB.flashUntil;
    if (flash) sc.hemi.intensity += 2.2;
    // ciel : même dégradé que la maquette, grisé par les nuages
    if (!plan) {
      const top = new THREE.Color(0x0a1626).lerp(new THREE.Color(0x4f9fe8), day), hor = new THREE.Color(0x24324a).lerp(new THREE.Color(0xd8ecfb), day);
      const dusk = Math.max(0, 1 - Math.abs(Math.sin(el)) * 5) * (el > -0.15 ? 1 : 0); hor.lerp(new THREE.Color(0xf5a35c), dusk * 0.55 * (1 - dim));
      const grey = new THREE.Color(0x1b2026).lerp(new THREE.Color(0x8d969e), day);
      top.lerp(grey, 0.8 * dim); hor.lerp(grey.clone().lerp(new THREE.Color(0xb7bec4), 0.3 * day), 0.7 * dim);
      if (flash) { top.lerp(new THREE.Color(0xe8eeff), 0.7); hor.lerp(new THREE.Color(0xe8eeff), 0.7); }
      const bg = `linear-gradient(180deg, #${top.getHexString()} 0%, #${hor.getHexString()} 72%, #${hor.clone().lerp(new THREE.Color(0x9fb4a6), 0.35).getHexString()} 100%)`;
      if (sc.el.style.background !== bg && AMB.bg !== bg) { sc.el.style.background = bg; AMB.bg = bg; }
    }
    // soleil, lune, étoiles
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    AMB.sun.position.copy(AMB.c).addScaledVector(dir, 70); AMB.sun.scale.setScalar(16);
    AMB.sun.material.opacity = el > -0.05 ? (1 - 0.85 * dim) : 0; AMB.sun.visible = !plan && AMB.sun.material.opacity > 0.02;
    AMB.moon.position.copy(AMB.c).addScaledVector(dir.clone().negate().setY(Math.abs(dir.y) * 0.8 + 0.25).normalize(), 70); AMB.moon.scale.setScalar(7);
    AMB.moon.material.opacity = (1 - day) * (1 - 0.8 * dim); AMB.moon.visible = !plan && AMB.moon.material.opacity > 0.02;
    AMB.stars.material.opacity = Math.max(0, (1 - day * 1.6)) * (1 - cl); AMB.stars.visible = !plan && AMB.stars.material.opacity > 0.02;
    // nuages
    const nVis = Math.round(AMB.clouds.length * cl), shade = (rain ? 0.55 : 0.95) * (0.25 + 0.75 * day);
    AMB.clouds.forEach((s, i) => {
      s.visible = !plan && i < nVis; if (!s.visible) return;
      s.material.opacity = 0.55 + 0.35 * cl; s.material.color.setScalar(shade);
      s.position.x += (wind / 3.6) * 0.08 * dt + 0.05 * dt; if (s.position.x > AMB.c.x + 32) s.position.x = AMB.c.x - 32;
    });
    // pluie
    AMB.rain.visible = rain && !plan;
    if (AMB.rain.visible) {
      // sous la pluie, ce sont les gouttes qui montrent le vent : elles penchent avec lui (≈ 45° vers 85 km/h),
      // avec des rafales ; gouttes et déplacement restent alignés
      const p = AMB.rain.geometry.attributes.position.array, b = sc.bbox;
      const r = Math.min(1, wind / 85) * (1 + 0.18 * Math.sin(now / 650) * Math.min(1, wind / 40)), L = 0.3 + 0.25 * r, span = AMB.xMax - AMB.xMin;
      AMB.drops.forEach((d, i) => {
        d.y -= d.v * dt; d.x += r * d.v * dt;
        if (d.y < AMB.ground) { d.y = AMB.top; d.x -= r * (AMB.top - AMB.ground) * (0.5 + Math.random() * 0.5); }
        if (d.x > AMB.xMax) d.x -= span; else if (d.x < AMB.xMin) d.x += span;
        const inside = d.x > b.min.x - 0.05 && d.x < b.max.x + 0.05 && d.z > b.min.z - 0.05 && d.z < b.max.z + 0.05 && d.y < b.max.y + 0.1;   // pas de pluie dans la cabine
        if (inside) p.fill(0, i * 6, i * 6 + 6); else p.set([d.x, d.y, d.z, d.x - r * L, d.y + L, d.z], i * 6);
      });
      AMB.rain.geometry.attributes.position.needsUpdate = true;
      AMB.rain.material.opacity = 0.35 + 0.3 * day;
    }
    // bandeau météo sur la vue 3D
    if (now - AMB.chipAt > 400) {
      AMB.chipAt = now;
      let chip = sc.el.querySelector('#cfaMeteo');
      if (!chip) { chip = document.createElement('div'); chip.id = 'cfaMeteo'; chip.style.cssText = 'position:absolute;right:12px;bottom:12px;z-index:3;pointer-events:none;background:rgba(10,20,32,.62);color:#fff;font:600 12px/1.35 Barlow,Arial,sans-serif;padding:6px 10px;border-radius:10px;max-width:60%'; sc.el.appendChild(chip); }
      const { phase } = sunInfo(), lx = Math.round(ui.env.outdoorLux || 0);
      chip.textContent = `${phase[0]} ${phase[1]} · ${lx >= 1000 ? `${Math.round(lx / 1000)} 000` : lx} lx · ${(+w.tempExt).toFixed(1)} °C · vent ${Math.round(wind)} km/h${rain ? ' · 🌧 pluie' : ''}${storm ? ' · ⚡ orage' : ''}`;
      chip.hidden = plan && false;
    }
  }
  const METEO = {
    beau: { label: '☀️ Beau temps', w: { cloud: 5, rain: false, wind: 8, tempExt: 22 }, why: 'luminosité maximale : tester un seuil de luminosité, les stores en été' },
    couvert: { label: '☁️ Ciel couvert', w: { cloud: 90, rain: false, wind: 15, tempExt: 14 }, why: 'luminosité réduite : l\'éclairage doit-il s\'allumer ?' },
    pluie: { label: '🌧 Pluie', w: { cloud: 95, rain: true, wind: 20, tempExt: 11 }, why: 'capteur de pluie : fermeture des fenêtres de toit, remontée des stores' },
    orage: { label: '⚡ Orage', w: { cloud: 100, rain: true, wind: 85, tempExt: 16 }, why: 'alarme vent : les stores et BSO doivent remonter et se bloquer' },
    canicule: { label: '🔥 Canicule', w: { cloud: 0, rain: false, wind: 5, tempExt: 36 }, why: 'protection solaire, consigne de température' },
    gel: { label: '❄️ Gel', w: { cloud: 25, rain: false, wind: 12, tempExt: -6 }, why: 'alarme gel, chauffage hors-gel' },
  };
  function ambianceHtml() {
    const { phase, se } = sunInfo(), w = ui.env.weather;
    const d = new Date(ui.sim.time), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    // heures réelles de lever et de coucher du soleil pour la date simulée (+ 15 min pour voir le jour se lever / la lumière baisser)
    const ev = sunEvents(ui.sim.time), hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    const T = [[hhmm(ev.rise + 15), '🌅 Lever'], ['13:00', '☀️ Midi'], [hhmm(ev.set - 15), '🌇 Coucher'], ['23:00', '🌙 Nuit']];
    return `<div class="card"><div class="row between"><b>Jour / nuit</b><span class="badge" style="font-size:13px">${phase[0]} ${phase[1]} · ${hm}</span></div>
      <button class="btn pri" data-cfa="amb-daynight" style="margin-top:8px;width:100%">${se > 0 ? '🌙 Passer à la nuit' : '☀️ Passer au jour'}</button>
      <div class="row" style="margin-top:6px;flex-wrap:wrap">${T.map(([h, l]) => `<button class="btn sm" data-cfa="amb-time" data-h="${h}">${l} (${h.replace(':', ' h ')})</button>`).join('')}</div>
      <p class="muted small" style="margin:6px 0 0">Aujourd'hui en Bretagne : lever du soleil ${hhmm(ev.rise).replace(':', ' h ')}, coucher ${hhmm(ev.set).replace(':', ' h ')}. Le soleil, la lune, les étoiles et la luminosité extérieure suivent l'heure. Utile pour tester un interrupteur crépusculaire, une programmation horaire ou un éclairage extérieur.</p></div>
      <div class="card"><b>Scénarios météo pour les tests</b>
      <div class="row" style="margin-top:6px;flex-wrap:wrap">${Object.entries(METEO).map(([k, m]) => `<button class="btn sm" data-cfa="amb-meteo" data-meteo="${k}" title="${ui.esc(m.why)}">${m.label}</button>`).join('')}</div>
      <ul class="small muted" style="margin:6px 0 0 16px;padding:0">${Object.values(METEO).map(m => `<li><b>${m.label.replace(/^\S+\s/, '')}</b> : ${ui.esc(m.why)}</li>`).join('')}</ul>
      <p class="muted small" style="margin:6px 0 0">Actuellement : nuages ${w.cloud} %, ${w.rain ? 'pluie' : 'pas de pluie'}, vent ${w.wind} km/h, ${w.tempExt} °C. Les réglages fins sont juste en dessous.</p></div>`;
  }
  function ambianceClick(a, t) {
    const sim = ui.sim, env = ui.env;
    if (a === 'amb-daynight' || a === 'amb-time') {
      const d = new Date(sim.time); let h, m;
      if (a === 'amb-time') [h, m] = t.dataset.h.split(':').map(Number);
      else [h, m] = sunInfo().se > 0 ? [23, 0] : [12, 0];
      d.setHours(h, m, 0, 0); sim.time = d.getTime();
    } else if (a === 'amb-meteo') { const M = METEO[t.dataset.meteo]; if (M) Object.assign(env.weather, M.w); ui.toast(`${M.label} : ${M.why}`, 4000); }
    else return false;
    if (ui.save) ui.save(); ui.renderAll(); setTimeout(() => ui.renderAll(), 350); return true;   // 2e rendu : soleil recalculé par la boucle
  }

  // ---------------------------------------------------------------- CÂBLAGE : quelle sortie d'actionneur alimente quelle charge
  // Cabine « atelier type » : câblage FIXE, comme une vraie maquette — les lampes ne changent pas de sortie selon le
  // programme ; à l'apprenti d'aller voir sur quelle sortie est branchée la lampe et de programmer en conséquence.
  // Cabine adaptée au projet : les charges sont branchées sur les sorties utilisées par le programme.
  // Les câbles sont dessinés du module (sa LED de sortie) jusqu'à la charge, avec une étiquette « module · sortie ».
  const ATELIER_WIRING = {
    MOD_ACT_1: { 1: 'LUM_Atelier_1', 2: 'LUM_Atelier_2', 3: 'LUM_Atelier_3', 4: 'LUM_Atelier_4' },
    MOD_VAR_1: { 1: 'VAR_Atelier_1' },
    MOD_ACT_2: { 1: 'VR_Atelier', 2: 'BSO_Atelier', 3: 'CHA_Atelier' },
  };
  const COMPAT = { switch: ['eclairage_tor', 'eclairage_variation', 'chauffage', 'porte_garage', 'charge'], dimmer: ['eclairage_variation', 'eclairage_tor'], shutter: ['volet_roulant', 'bso', 'porte_garage'], bso: ['bso', 'volet_roulant'] };
  // numéro de sortie d'un canal sur son module : numéro ETS réel pour les appareils connus, sinon chiffre du nom
  function outNum(rd, ch, idx) {
    for (const ob of ch.objs) {
      if (isZennio(rd.dev)) { const z = zOff(ob.num); if (z) return z.i + 1; const s = sOff(ob.num); if (s) return s.i + 1; }
      if (isHagerBlind(rd.dev)) { const h = hOff(ob.num); if (h) return h.i + 1; }
      if (isDimBox(rd.dev)) { const d = dOff(ob.num); if (d) return d.i + 1; }
    }
    if (ch.leds && ch.leds.length) return ch.leds[0];
    const m = String(ch.label).match(/(\d+)(?!.*\d)/); return m ? +m[1] : idx + 1;
  }
  const CAB = { on: true, key: '', group: null, wires: [], syncAt: 0, info: '' };
  try { CAB.on = localStorage.getItem('cfa:cablage') !== '0'; } catch (e) { /* stockage indisponible */ }
  // atelier : l'association canal → charge découle du câblage fixe et du module où est placé chaque actionneur
  function atelierAssoc(sim, S, sc) {
    const assoc = {};
    for (const [mod, outs] of Object.entries(ATELIER_WIRING)) {
      const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === mod); const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
      if (!rd) continue;
      rd.chans.forEach((ch, idx) => {
        const load = outs[outNum(rd, ch, idx)], L = load && sc.loads[load];
        if (L && (COMPAT[ch.kind] || []).includes(L.type)) assoc[ch.uid] = load;
      });
    }
    return assoc;
  }
  // liste des câbles à dessiner : { mod, out, load, ch }
  function wiringList(sim, S, sc) {
    const list = [];
    if (S.settings.maquette === 'atelier') {
      for (const [mod, outs] of Object.entries(ATELIER_WIRING)) for (const [o, load] of Object.entries(outs)) {
        if (!sc.byName[mod] || !sc.loads[load]) continue;
        const ch = Object.values(sim.rt.chans).find(c => S.cfg.assoc[c.uid] === load) || null;
        list.push({ mod, out: +o, load, ch });
      }
    } else {
      for (const ch of Object.values(sim.rt.chans)) {
        const load = S.cfg.assoc[ch.uid], mod = S.cfg.devAssoc[ch.rd.pa];
        if (!load || !sc.loads[load] || !mod || !sc.byName[mod]) continue;
        list.push({ mod, out: outNum(ch.rd, ch, ch.rd.chans.indexOf(ch)), load, ch });
      }
    }
    return list;
  }
  const modShort = (sc, S, sim, mod, court) => { const m = mod.match(/^MOD_(ACT|VAR)_(\d+)$/); if (m) return court ? `${m[1] === 'VAR' ? 'Var.' : 'Act.'} ${m[2]}` : `${m[1] === 'VAR' ? 'Variateur' : 'Actionneur'} ${m[2]}`; const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === mod); return pa ? pa[0] : mod; };
  function textSprite(txt, h = 0.11) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); x.font = '700 34px Barlow, Arial'; const w = Math.ceil(x.measureText(txt).width) + 24;
    cv.width = w; cv.height = 52; x.font = '700 34px Barlow, Arial'; x.fillStyle = 'rgba(31,37,41,.9)'; x.beginPath(); x.roundRect ? x.roundRect(0, 0, w, 52, 10) : x.rect(0, 0, w, 52); x.fill();
    x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.fillText(txt, 12, 27);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); sp.renderOrder = 30; sp.raycast = () => {};
    sp.scale.set(h * w / 52, h, 1); return sp;
  }
  // repère d'une charge : L1, L2… (lampes), LV1 (lampe variée), VR, BSO, CH, PC1… numérotés dans l'ordre des charges
  const REP = { eclairage_tor: 'L', eclairage_variation: 'LV', volet_roulant: 'VR', bso: 'BSO', chauffage: 'CH', porte_garage: 'PG', charge: 'PC' };
  function repere(sc, load) {
    const L = sc.loads[load]; if (!L) return '?';
    const same = Object.values(sc.loads).filter(x => x.type === L.type).map(x => x.id).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    const p = REP[L.type] || 'C'; return same.length > 1 || /^(L|LV|PC)$/.test(p) ? `${p}${same.indexOf(load) + 1}` : p;
  }
  // Schéma du tableau (fenêtre sur la vue 3D) : chaque module avec ses sorties S1, S2…, et sous chaque sortie
  // le fil qui part et son repère — l'équivalent lisible des repères posés sur les conducteurs dans un vrai tableau.
  function cablePanel(sc, S, list) {
    let box = sc.el.querySelector('#cfaCable');
    if (!CAB.on) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'cfaCable'; box.style.cssText = 'position:absolute;right:12px;top:150px;z-index:4;max-width:min(340px,70%);max-height:calc(100% - 230px);overflow:auto;background:var(--surface,#fff);color:var(--text,#1C2226);border:1px solid var(--line,#D6DEE4);border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:10px 12px;font:14px Barlow,Arial,sans-serif'; sc.el.appendChild(box); }
    const sim = ui.sim, e = ui.esc;
    // modules à dessiner : ceux du câblage fixe (atelier) ou ceux qui portent un actionneur du projet
    const mods = S.settings.maquette === 'atelier' ? Object.keys(ATELIER_WIRING).filter(m => sc.byName[m]) : [...new Set(list.map(w => w.mod))];
    const nOut = m => { let n = 0; while (sc.leds && sc.leds[`${m}_LED_${n + 1}`]) n++; return Math.max(n, ...list.filter(w => w.mod === m).map(w => w.out), 1); };
    const parts = mods.map(m => {
      const n = nOut(m), W = 30 + n * 52, pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === m), rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
      const sub = rd ? `${rd.pa} · ${rd.dev.name || rd.dev.product || ''}` : 'aucun actionneur du projet';
      let svg = `<svg width="${W}" height="118" viewBox="0 0 ${W} 118" style="display:block;max-width:100%">`;
      svg += `<rect x="1" y="1" width="${W - 2}" height="46" rx="8" fill="#F3F6F8" stroke="#5B666C" stroke-width="1.5"/>`;
      for (let o = 1; o <= n; o++) {
        const x = 15 + (o - 1) * 52 + 26, w = list.find(z => z.mod === m && z.out === o), rep = w ? repere(sc, w.load) : '';
        svg += `<rect x="${x - 15}" y="26" width="30" height="16" rx="3" fill="#fff" stroke="#5B666C"/><text x="${x}" y="38" text-anchor="middle" font-size="11" font-weight="700" fill="#1C2226">S${o}</text>`;
        if (w) {
          svg += `<line ${w.ch ? `data-wire="${e(w.ch.uid)}"` : ''} x1="${x}" y1="42" x2="${x}" y2="80" stroke="#8a949a" stroke-width="3" stroke-linecap="round"/>`;
          svg += `<rect x="${x - 23}" y="80" width="46" height="26" rx="6" fill="#1F2529"/><text x="${x}" y="98" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${e(rep)}</text>`;
        } else svg += `<text x="${x}" y="64" text-anchor="middle" font-size="11" fill="#9AA7AD">libre</text>`;
      }
      svg += `<text x="10" y="18" font-size="13" font-weight="700" fill="#1C2226">${e(modShort(sc, S, sim, m))}</text></svg>`;
      return `<div style="margin:8px 0 4px"><div style="font-size:12px;color:var(--text-2,#5B666C);margin-bottom:3px">${e(sub)}</div>${svg}</div>`;
    }).join('');
    box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="font:600 16px 'Barlow Semi Condensed',Barlow,sans-serif">Tableau · repères des fils</b><button data-cfa="cablage" title="Fermer" style="border:0;background:none;font-size:20px;cursor:pointer;color:inherit">×</button></div>
      <div style="font-size:12.5px;color:var(--text-2,#5B666C);margin-top:2px">Chaque fil part d'une sortie et porte un repère. Le même repère est inscrit sur la charge dans la 3D. Fil orange = sortie active.</div>${parts || '<p class="small">Aucun module dans le tableau.</p>'}`;
  }
  function cablage(sc, S) {
    const sim = ui.sim, now = performance.now();
    if (now - CAB.syncAt > 400) {
      CAB.syncAt = now;
      // atelier : câblage fixe → associations imposées
      if (S.settings.maquette === 'atelier' && Object.keys(sc.loads || {}).length) {
        const a = atelierAssoc(sim, S, sc);
        if (JSON.stringify(a) !== JSON.stringify(S.cfg.assoc)) { S.cfg.assoc = a; if (ui.save) ui.save(); }
      }
      const list = wiringList(sim, S, sc), key = JSON.stringify([CAB.on, S.settings.maquette, list.map(w => [w.mod, w.out, w.load, w.ch && w.ch.uid])]);
      if (key !== CAB.key) {
        CAB.key = key;
        if (CAB.group) { CAB.group.traverse(o => { if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } if (o.geometry) o.geometry.dispose(); }); CAB.group.parent && CAB.group.parent.remove(CAB.group); }
        CAB.group = new THREE.Group(); CAB.group.name = 'CFA_CABLES'; CAB.wires = [];
        if (CAB.on) {
          // en 3D : seulement le repère inscrit sur chaque charge (L1, LV1, VR…) — aucun fil dans la pièce
          const tagged = new Set();
          list.forEach(w => {
            if (tagged.has(w.load)) return; tagged.add(w.load);
            const lb = new THREE.Box3().setFromObject(sc.loads[w.load].obj), lc = lb.getCenter(new THREE.Vector3());
            const t2 = textSprite(repere(sc, w.load), 0.07); t2.position.set(lc.x, lb.min.y - 0.06, lc.z); CAB.group.add(t2);
          });
        }
        cablePanel(sc, S, list);                                                   // schéma lisible du tableau
      }
    }
    if (CAB.group && CAB.group.parent !== sc.scene) sc.scene.add(CAB.group);
    // fil sous tension : orange quand la sortie est active
    if (CAB.on && now - (CAB.liveAt || 0) > 250) {
      CAB.liveAt = now;
      for (const el of document.querySelectorAll('#cfaCable [data-wire]')) {
        const ch = sim.rt.chans[el.dataset.wire], st = ch && ch.st;
        const live = st && (ch.kind === 'dimmer' ? st.level > 0 : (ch.kind === 'shutter' || ch.kind === 'bso') ? !!st.moving : !!st.on);
        el.setAttribute('stroke', live ? '#E8A317' : '#8a949a'); el.setAttribute('stroke-width', live ? 4 : 3);
      }
    }
    // bouton « Câblage » à côté de « Télégrammes » et « Sans plafond »
    const bar = document.querySelector('.toggles');
    if (bar && !bar.querySelector('[data-cfa="cablage"]')) { const b = document.createElement('button'); b.className = 'pill'; b.dataset.cfa = 'cablage'; b.textContent = 'Câblage'; b.title = 'Afficher les câbles : quelle sortie d\'actionneur alimente chaque charge'; bar.appendChild(b); }
    const btn = bar && bar.querySelector('[data-cfa="cablage"]'); if (btn) { btn.classList.toggle('on', CAB.on); btn.setAttribute('aria-pressed', CAB.on); }
  }
  function cablageNote() {
    const NOM = { LUM: 'lampe', VAR: 'lampe variée', VR: 'volet roulant', BSO: 'BSO', CHA: 'chauffage' };
    const rows = Object.entries(ATELIER_WIRING).map(([mod, outs]) => `<tr><td><b>${modShort(null, ui.getS(), ui.sim, mod)}</b></td><td>${Object.entries(outs).map(([o, l]) => { const m = l.match(/^([A-Z]+)_Atelier_?(\d*)$/); return `sortie ${o} → ${m ? `${NOM[m[1]] || m[1]}${m[2] ? ` ${m[2]}` : ''}` : l}`; }).join('<br>')}</td></tr>`).join('');
    return `<div class="card" style="border-color:var(--info, #2D5F86)"><b>Cabine atelier : câblage fixe</b><div class="small" style="margin:4px 0 6px">Comme sur une vraie maquette, chaque charge est câblée sur une sortie précise et ne change pas avec le programme. Ouvre le schéma du tableau (bouton « Câblage » sous la 3D) : chaque fil qui part d'une sortie porte un repère (L1, L2, VR…), le même que celui inscrit sur la charge qu'il alimente. Trouve ainsi la sortie de chaque charge, puis programme-la dans ETS. Les choix « Objet de la maquette » sont donc imposés ici.</div>${ui.isF() ? `<div class="muted small">Corrigé (visible en mode formateur uniquement) :</div><table class="t small"><tbody>${rows}</tbody></table>` : ''}</div>`;
  }
  function toggleCablage() { CAB.on = !CAB.on; CAB.key = ''; try { localStorage.setItem('cfa:cablage', CAB.on ? '1' : '0'); } catch (e) { /* stockage indisponible */ } }

  let haloMesh = null;
  let lastSc = null;
  function halo(sc, S) {
    lastSc = sc;
    try { cablage(sc, S); } catch (e) { /* le câblage ne doit jamais bloquer la maquette */ }
    if (!sc.cfaUpd) { sc.cfaUpd = true; const ou = sc.update; sc.update = function () { const r = ou.apply(this, arguments); try { ambiance(this); } catch (e) { /* l'ambiance ne doit jamais bloquer la maquette */ } return r; }; }
    // les télégrammes de la visu (et du moniteur) partent du tableau, où se trouve l'interface KNX, et non d'un point au-dessus de la cabine
    if (!sc.cfaGw) { sc.cfaGw = true; const og = sc.gateway; sc.gateway = function () { const t = this.byName.TAB_Atelier || this.byName.TAB_Cabine; return t && t.visible !== false ? new THREE.Box3().setFromObject(t).getCenter(new THREE.Vector3()) : og.call(this); }; }
    wrapApplyLoad(sc, S);
    greyLamps(sc);
    walls(sc);
    animFlip(sc, S);
    animZoom(sc, S);
    const pa = selPa && S.ui.nav === 'programmer' && !(flip && paOfPlate(S, flip.obj.name) === selPa) ? selPa : null;
    const name = pa && S.cfg.devAssoc[pa]; const obj = name && sc.byName[name];
    if (!obj || obj.visible === false) { if (haloMesh) haloMesh.visible = false; return; }
    if (!haloMesh) {
      haloMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd707, transparent: true, opacity: 0.35, depthWrite: false }));
      haloMesh.renderOrder = 10;
    }
    if (haloMesh.parent !== sc.scene) sc.scene.add(haloMesh);
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), m = 0.025;
    haloMesh.scale.set(size.x + m, size.y + m, size.z + m);
    box.getCenter(haloMesh.position);
    haloMesh.material.opacity = 0.3 + 0.12 * Math.sin(performance.now() / 300);
    haloMesh.visible = true;
  }

  // après un nouveau rendu du panneau, la fiche de l'appareil en cours reste au même endroit à l'écran
  function anchored(fn) {
    return (...a) => {
      const box = document.getElementById('panelBody');
      const find = () => selPa && box && box.querySelector(`[data-cfacard="${CSS.escape(selPa)}"]`);
      const el = find(), y0 = el ? el.getBoundingClientRect().top : null;
      const r = fn(...a);
      const el2 = find(); if (el2 && y0 != null) box.scrollTop += el2.getBoundingClientRect().top - y0;
      return r;
    };
  }
  function attach(fns) {
    ui = { ...fns, renderAll: anchored(fns.renderAll), rebuild: anchored(fns.rebuild) };
    // réception d'un télégramme par un actionneur : sert à synchroniser l'affichage 3D de sa charge
    fns.sim.on((ev, x) => { if (ev === 'object' && x && x.rd && x.rd.kind === 'actionneur' && !fns.sim.silent) for (const c of x.rd.chans) if (c.objs.includes(x.o)) lastRx[c.uid] = performance.now(); });
  }
  const noTip = p => !!(flip && p && p.o === flip.obj);
  return { attach, halo, click3d, progView, noTip, senderGa, exoProblems, _debug: () => ({ sc: lastSc, flip, ui, AMB }), panelTop: S => (ui ? exoCard(S) : '') + (S.ui.nav === 'ambiance' && ui ? ambianceHtml() : '') +(ui && S.ui.nav === 'programmer' && (S.ui.projTab === 'maquette' || S.ui.dev) && S.settings.maquette === 'atelier' ? cablageNote() : '') + panelTop(S), deviceHtml, keyHtml, busHtml, busBadge, progHtml, lgParamsFromEts, status: (rd) => ui && status(ui.sim, rd) };
})();
