/* ===================================================================
   Lecture d'un projet ETS (.knxproj) — ETS4/5/6
   Fonctionne dans le navigateur (DOMParser + JSZip) et sous node (tests)
   =================================================================== */
const KnxParse = (() => {
  const A = (el, n) => (el && el.hasAttribute && el.hasAttribute(n) ? el.getAttribute(n) : null);
  const tags = (el, n) => Array.from(el.getElementsByTagName(n));
  const kids = (el, n) => Array.from(el.childNodes || []).filter(c => c.nodeType === 1 && (c.localName || c.nodeName) === n);

  function gaStr(a) {
    if (a == null) return null;
    if (String(a).includes('/')) return String(a);
    const v = parseInt(a, 10);
    return `${v >> 11}/${(v >> 8) & 7}/${v & 255}`;
  }
  function normDpt(d) {
    if (!d) return null;
    const first = d.trim().split(/\s+/).find(x => /DPS?T-\d+/.test(x));
    if (!first) return null;
    const m = first.match(/DPS?T-(\d+)(?:-(\d+))?/);
    return m[2] ? `${m[1]}.${String(m[2]).padStart(3, '0')}` : `${m[1]}`;
  }
  function cleanText(t) {
    if (!t) return '';
    return t.replace(/\{\{[^}]*\}\}/g, '').replace(/\[\s*C?\s*\]/g, '').replace(/\[\]/g, '')
      .replace(/\s{2,}/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '').trim();
  }
  const flag = (v, def) => (v == null ? def : v === 'Enabled');

  async function parse(zipInput, opts = {}) {
    const JSZipLib = opts.JSZip || (typeof JSZip !== 'undefined' ? JSZip : null);
    const parseXml = opts.parseXml || (s => new DOMParser().parseFromString(s, 'application/xml'));
    const progress = opts.progress || (() => {});
    const zip = await JSZipLib.loadAsync(zipInput);
    const names = Object.keys(zip.files);
    const projZip = names.find(n => /^P-[0-9A-F]+\.zip$/i.test(n));
    const projDir = names.map(n => n.match(/^(P-[0-9A-F]+)\//i)).filter(Boolean).map(m => m[1])[0];
    if (!projDir) {
      if (projZip) throw new Error('Ce projet est protégé par un mot de passe dans ETS. Exporte-le sans mot de passe (Projet > Propriétés > supprimer le mot de passe), puis réessaie.');
      throw new Error('Fichier non reconnu : aucun projet ETS trouvé dans ce .knxproj.');
    }
    const read = async n => (zip.file(n) ? zip.file(n).async('string') : null);
    progress('Lecture du projet');
    const pxml = parseXml((await read(`${projDir}/0.xml`)).replace(/^\uFEFF/, ''));
    const root = pxml.documentElement;
    const infoXml = await read(`${projDir}/project.xml`);
    let projName = projDir;
    if (infoXml) {
      const ix = parseXml(infoXml.replace(/^\uFEFF/, ''));
      const pi = tags(ix.documentElement, 'ProjectInformation')[0];
      if (pi) projName = A(pi, 'Name') || projName;
    }
    const meta = { name: projName, ets: A(root, 'CreatedBy') || 'ETS', tool: A(root, 'ToolVersion') || '' };

    // ---- Fabricants
    const manuf = {};
    const master = await read('knx_master.xml');
    if (master) {
      const re = /<Manufacturer Id="(M-[0-9A-F]+)"[^>]*?Name="([^"]*)"/g; let m;
      while ((m = re.exec(master))) manuf[m[1]] = m[2];
    }

    // ---- Adresses de groupe
    const gaById = {}; const gas = {};
    function walk(el, path) {
      for (const c of Array.from(el.childNodes || [])) {
        if (c.nodeType !== 1) continue;
        const n = c.localName || c.nodeName;
        if (n === 'GroupRange') walk(c, path.concat(A(c, 'Name') || ''));
        else if (n === 'GroupAddress') {
          const addr = gaStr(A(c, 'Address'));
          const g = { addr, name: A(c, 'Name') || '', dpt: normDpt(A(c, 'DatapointType')), path, desc: A(c, 'Description') || '' };
          gas[addr] = g;
          const id = A(c, 'Id'); gaById[id] = addr; gaById[id.split('_').pop()] = addr;
        }
      }
    }
    for (const grs of tags(root, 'GroupRanges')) walk(grs, []);
    // ranges (pour l'arborescence, même vides)
    const ranges = [];
    function walkR(el, depth) {
      for (const c of kids(el, 'GroupRange')) {
        ranges.push({ name: A(c, 'Name') || '', start: +A(c, 'RangeStart'), end: +A(c, 'RangeEnd'), depth });
        walkR(c, depth + 1);
      }
    }
    for (const grs of tags(root, 'GroupRanges')) walkR(grs, 0);

    // ---- Appareils
    const devEls = [];
    for (const area of tags(root, 'Area')) for (const line of kids(area, 'Line')) {
      for (const di of tags(line, 'DeviceInstance')) devEls.push({ area: A(area, 'Address'), line: A(line, 'Address'), di });
    }
    // pièces (Bâtiments)
    const roomOf = {}; const rooms = [];
    for (const sp of tags(root, 'Space')) {
      const t = A(sp, 'Type'); if (!/Room|Corridor|Stairway|DistributionBoard/i.test(t || '')) continue;
      rooms.push(A(sp, 'Name'));
      for (const dr of kids(sp, 'DeviceInstanceRef')) roomOf[A(dr, 'RefId')] = A(sp, 'Name');
    }
    // Ancien format : Locations/BuildingPart
    for (const bp of tags(root, 'BuildingPart')) {
      if (!/Room/i.test(A(bp, 'Type') || '')) continue;
      rooms.push(A(bp, 'Name'));
      for (const dr of kids(bp, 'DeviceInstanceRef')) roomOf[A(dr, 'RefId')] = A(bp, 'Name');
    }

    // ---- Programmes d'application nécessaires
    const appIds = new Set(); const hwFiles = new Set();
    for (const { di } of devEls) {
      const h2p = A(di, 'Hardware2ProgramRefId');
      if (h2p && h2p.includes('_HP-')) appIds.add(`${h2p.split('_')[0]}_A-${h2p.split('_HP-')[1]}`);
      const pr = A(di, 'ProductRefId'); if (pr) hwFiles.add(pr.split('_')[0]);
    }
    const products = {};
    for (const m of hwFiles) {
      const hx = await read(`${m}/Hardware.xml`); if (!hx) continue;
      const hd = parseXml(hx.replace(/^\uFEFF/, ''));
      for (const hw of tags(hd.documentElement, 'Hardware')) {
        for (const p of tags(hw, 'Product')) products[A(p, 'Id')] = { text: A(p, 'Text') || '', order: A(p, 'OrderNumber') || '', hw: A(hw, 'Name') || '' };
      }
    }
    const apps = {};
    let i = 0;
    for (const aid of appIds) {
      i++;
      const m = aid.split('_')[0];
      const fn = names.find(n => n.startsWith(`${m}/`) && n.endsWith('.xml') && n.includes(aid.split('_A-')[1]) && n.includes('_A-'));
      if (!fn) continue;
      progress(`Lecture des programmes d'application (${i}/${appIds.size})`);
      apps[aid] = loadApp((await read(fn)).replace(/^\uFEFF/, ''), aid);
    }

    const devices = [];
    for (const { area, line, di } of devEls) {
      const id = A(di, 'Id');
      const pa = A(di, 'Address') != null ? `${area}.${line}.${A(di, 'Address')}` : null;
      const h2p = A(di, 'Hardware2ProgramRefId') || '';
      const aid = h2p.includes('_HP-') ? `${h2p.split('_')[0]}_A-${h2p.split('_HP-')[1]}` : null;
      const app = apps[aid];
      const prod = products[A(di, 'ProductRefId')] || {};
      const mid = (A(di, 'ProductRefId') || '').split('_')[0];
      // canaux du GroupObjectTree
      const chanOf = {}; const visible = new Set();
      for (const got of tags(di, 'GroupObjectTree')) {
        const goi = A(got, 'GroupObjectInstances'); if (goi) goi.split(/\s+/).forEach(x => visible.add(x));
        for (const nd of tags(got, 'Node')) {
          const list = (A(nd, 'GroupObjectInstances') || '').split(/\s+/).filter(Boolean);
          list.forEach(x => { visible.add(x); chanOf[x] = A(nd, 'Text') || A(nd, 'RefId'); });
        }
      }
      const objects = []; const seen = new Set();
      const instEls = tags(di, 'ComObjectInstanceRef');
      const mkObj = (refId, inst) => {
        const key = refId;
        if (seen.has(key)) return; seen.add(key);
        const shortRef = refId.replace(/_M-\d+_MI-\d+/g, '');
        const ref = app ? app.refs[`${aid}_${shortRef}`] : null;
        const base = ref && app ? app.objs[ref.RefId] || {} : {};
        const tr = app ? app.tr : {};
        const pick = (k) => {
          if (inst && A(inst, k) != null) return A(inst, k);
          if (ref && ref[k] != null) return k === 'Text' || k === 'FunctionText' ? (tr[`${ref.Id}|${k}`] || ref[k]) : ref[k];
          if (base[k] != null) return k === 'Text' || k === 'FunctionText' ? (tr[`${base.Id}|${k}`] || base[k]) : base[k];
          return null;
        };
        let links = [];
        if (inst) {
          const L = A(inst, 'Links');
          if (L) links = L.split(/\s+/).map(x => gaById[x] || gaById[x.split('_').pop()]).filter(Boolean);
          else {
            const s = tags(inst, 'Send').map(x => gaById[A(x, 'GroupAddressRefId')]);
            const r = tags(inst, 'Receive').map(x => gaById[A(x, 'GroupAddressRefId')]);
            links = s.concat(r).filter(Boolean);
          }
        }
        const chanId = inst ? A(inst, 'ChannelId') : null;
        const chanName = chanOf[refId] || (chanId && app && app.chans[`${aid}_${chanId.replace(/_M-\d+_MI-\d+/g, '')}`]) || null;
        objects.push({
          key, num: base.Number != null ? +base.Number : null,
          text: cleanText(pick('Text')) || cleanText(pick('Name')) || refId,
          fn: cleanText(pick('FunctionText')),
          dpt: normDpt(pick('DatapointType')), size: pick('ObjectSize') || '',
          C: flag(pick('CommunicationFlag'), true), R: flag(pick('ReadFlag'), false), W: flag(pick('WriteFlag'), true),
          T: flag(pick('TransmitFlag'), false), U: flag(pick('UpdateFlag'), false),
          links, channel: chanName ? cleanText(chanName) : null,
        });
      };
      for (const inst of instEls) mkObj(A(inst, 'RefId'), inst);
      for (const v of visible) if (!seen.has(v) && app) mkObj(v, null);
      objects.sort((a, b) => (a.num ?? 9999) - (b.num ?? 9999));
      // paramètres
      const params = [];
      const rawParams = []; // AJOUT CFA : nom ETS + valeur brute (commandes Legrand)
      if (app) for (const pr of tags(di, 'ParameterInstanceRef')) {
        const r = app.prefs[A(pr, 'RefId')]; if (!r) continue;
        const p = app.params[r.RefId] || {};
        if (A(pr, 'Value') != null) rawParams.push({ n: p.Name || '', t: p.ParameterType || '', v: A(pr, 'Value'), c: (app.prefChan || {})[A(pr, 'RefId')] || null }); // AJOUT CFA (c = canal ETS du paramètre)
        const label = cleanText(app.tr[`${r.Id}|Text`] || r.Text || app.tr[`${p.Id}|Text`] || p.Text || p.Name || '');
        if (!label) continue;
        const val = A(pr, 'Value');
        const ty = app.types[p.ParameterType] || {};
        const lab = v => (ty[v] != null ? ty[v] : v);
        params.push({ label, value: lab(val), def: lab(r.Value != null ? r.Value : p.Value) });
      }
      devices.push({
        id, pa, name: A(di, 'Name') || A(di, 'Description') || '', desc: A(di, 'Description') || '',
        manufacturer: manuf[mid] || mid, product: prod.text || '', order: prod.order || '', hardware: prod.hw || '',
        app: app ? app.name : null, appKnown: !!app,
        loaded: A(di, 'ApplicationProgramLoaded'), room: roomOf[id] || null,
        objects, params, src: 'projet',
        appId: aid, rawParams, // AJOUT CFA
      });
    }
    return { meta, gas, ranges, devices, rooms: Array.from(new Set(rooms)) };
  }

  // Lecture rapide des programmes d'application (fichiers de plusieurs Mo) par expressions régulières
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unesc = v => v.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));
  function attrsOf(str) { const o = {}; const re = /([\w:]+)="([^"]*)"/g; let m; while ((m = re.exec(str))) o[m[1]] = unesc(m[2]); return o; }
  function eachTag(xml, name, fn) { const re = new RegExp(`<${name}\\s([^>]*?)\\/?>`, 'g'); let m; while ((m = re.exec(xml))) fn(attrsOf(m[1])); }
  function loadApp(xml, aid) {
    const out = { name: null, objs: {}, refs: {}, params: {}, prefs: {}, types: {}, chans: {}, tr: {} };
    const ap = xml.match(/<ApplicationProgram\s([^>]*?)>/); if (ap) out.name = attrsOf(ap[1]).Name;
    eachTag(xml, 'ComObject', a => { out.objs[a.Id] = a; });
    eachTag(xml, 'ComObjectRef', a => { out.refs[a.Id] = a; });
    eachTag(xml, 'Parameter', a => { out.params[a.Id] = a; });
    eachTag(xml, 'ParameterRef', a => { out.prefs[a.Id] = a; });
    eachTag(xml, 'Channel', a => { out.chans[a.Id] = a.Text || a.Name; });
    const tr = {};
    const lre = /<Language\s+Identifier="fr[^"]*">([\s\S]*?)<\/Language>/g; let lm;
    while ((lm = lre.exec(xml))) {
      const ere = /<TranslationElement\s+RefId="([^"]*)"\s*>([\s\S]*?)<\/TranslationElement>/g; let em;
      while ((em = ere.exec(lm[1]))) {
        eachTag(em[2], 'Translation', a => { if (a.AttributeName === 'Text' || a.AttributeName === 'FunctionText') tr[`${em[1]}|${a.AttributeName}`] = a.Text; });
      }
    }
    out.tr = tr;
    // AJOUT CFA : canal (onglet ETS) de chaque paramètre — certains fabricants (Hager) donnent le même nom
    // au paramètre de chaque sortie ; limité à Hager pour ne pas ralentir l'import des gros programmes
    out.prefChan = {};
    if (/^M-0009_/.test(aid || '')) {
      const dyn = xml.indexOf('<Dynamic>');
      if (dyn > 0) { const cre = /<Channel\s([^>]*)>([\s\S]*?)<\/Channel>/g; cre.lastIndex = dyn; let cm;
        while ((cm = cre.exec(xml))) { const txt = attrsOf(cm[1]).Text || ''; const rre = /ParameterRefRef\s+RefId="([^"]*)"/g; let rm; while ((rm = rre.exec(cm[2]))) out.prefChan[rm[1]] = txt; } }
    }
    const tre = /<ParameterType\s([^>]*?)>([\s\S]*?)<\/ParameterType>/g; let tm;
    while ((tm = tre.exec(xml))) {
      const id = attrsOf(tm[1]).Id; const m = {};
      eachTag(tm[2], 'Enumeration', a => { m[a.Value] = tr[`${a.Id}|Text`] || a.Text; });
      out.types[id] = m;
    }
    return out;
  }

  return { parse, gaStr, normDpt, cleanText };
})();
if (typeof module !== 'undefined') module.exports = KnxParse;

/* ===================================================================
   Moteur de simulation KNX
   - modèle : appareils du projet + appareils simulés (ajoutés dans l'appli)
   - bus : télégrammes écriture / lecture / réponse, flags C L E T A
   - diagnostic de programmation, pannes, tests d'exercice
   =================================================================== */
const Engine = (() => {
  // ---------- DPT ----------
  const mainType = d => (d ? String(d).split('.')[0] : null);
  function sizeBits(size, dpt) {
    if (size) {
      const m = String(size).match(/(\d+)\s*(bit|byte)/i);
      if (m) return /bit/i.test(m[2]) ? +m[1] : +m[1] * 8;
    }
    const mt = mainType(dpt);
    return ({ 1: 1, 2: 2, 3: 4, 5: 8, 6: 8, 7: 16, 8: 16, 9: 16, 10: 24, 11: 24, 12: 32, 13: 32, 14: 32, 16: 112, 17: 8, 18: 8, 20: 8, 232: 24 })[mt] || null;
  }
  const DPT_NAMES = {
    '1.001': 'Commutation', '1.002': 'Booléen', '1.003': 'Validation', '1.006': 'Valeur binaire', '1.007': 'Pas / Stop',
    '1.008': 'Montée / Descente', '1.009': 'Ouvert / Fermé', '1.010': 'Marche / Arrêt', '1.017': 'Déclencheur',
    '1.018': 'Occupation', '1.019': 'Fenêtre / Porte', '3.007': 'Variation relative', '3.008': 'Store relatif',
    '5.001': 'Pourcentage', '5.010': 'Compteur', '9.001': 'Température', '9.004': 'Luminosité', '9.005': 'Vitesse du vent',
    '9.008': 'Qualité d\'air', '17.001': 'Numéro de scène', '18.001': 'Commande de scène',
  };
  const dptName = d => DPT_NAMES[d] || (d ? `DPT ${d}` : 'sans DPT');

  function fmtValue(v, dpt) {
    if (v === undefined || v === null) return '—';
    const mt = mainType(dpt);
    if (mt === '1' || typeof v === 'boolean') {
      const b = v ? 1 : 0;
      switch (dpt) {
        case '1.008': return b ? 'Descente' : 'Montée';
        case '1.007': return b ? 'Pas + / Stop' : 'Pas − / Stop';
        case '1.009': return b ? 'Fermé' : 'Ouvert';
        case '1.019': return b ? 'Ouvert' : 'Fermé';
        case '1.018': return b ? 'Occupé' : 'Inoccupé';
        case '1.010': return b ? 'Marche' : 'Arrêt';
        case '1.003': return b ? 'Activé' : 'Désactivé';
        default: return b ? 'On (1)' : 'Off (0)';
      }
    }
    if (mt === '3') {
      const n = +v; const step = n & 7;
      if (!step) return 'Stop variation';
      return `${n & 8 ? 'Augmenter' : 'Diminuer'} ${Math.round(100 / Math.pow(2, step - 1))} %`;
    }
    if (mt === '5') return `${Math.round(v)} %`;
    if (dpt === '9.001') return `${(+v).toFixed(1)} °C`;
    if (dpt === '9.004') return `${Math.round(v)} lx`;
    if (dpt === '9.005') return `${(+v).toFixed(1)} m/s`;
    if (dpt === '9.008') return `${Math.round(v)} ppm`;
    if (mt === '17') return `Scène ${(+v) + 1}`;
    if (mt === '18') return `${(+v) & 128 ? 'Mémoriser' : 'Appeler'} scène ${((+v) & 63) + 1}`;
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
    return String(v);
  }
  function parseValue(str, dpt) {
    const s = String(str).trim().toLowerCase();
    const mt = mainType(dpt);
    if (mt === '1' || !mt) {
      if (['1', 'on', 'true', 'oui', 'marche', 'descente', 'fermé', 'ferme'].includes(s)) return 1;
      if (['0', 'off', 'false', 'non', 'arrêt', 'arret', 'montée', 'montee', 'ouvert'].includes(s)) return 0;
    }
    const n = parseFloat(s.replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  // ---------- classification ----------
  const RX = {
    status: /(status|état|etat|state|retour|feedback|rückmeld|indication|signalisation|voyant|led|actuelle|current|statut)/i,
    infra: /(alim|power supply|ps hw|interface|router|routeur|coupleur|coupler|linienkoppler|ifusb|ip-?interface)/i,
    actuator: /(actuat|aktor|actionneur|minibox|dimmer|variateur|master|jax|msx|mgx|relais|relay|jalousie|blind actuator|dimming)/i,
    sensor: /(command|push|poussoir|bouton|taster|button|wkt|tmd|commande|tasterinterface|\bta \d|thermostat|detect|détect|capteur|sensor|wetter|weather|meteo|station|emx|whx)/i,
    visu: /(z50|z41|z35|ecran|écran|screen|touch ?panel|visu|ecran)/i,
    lock: /(bloq|verrou|lock|blocage|sperr|sécurité|securite|alarm|forçage|forcage|priorit)/i,
    move: /(move|mouvement|montée|monter|descente|up ?\/ ?down|haut ?\/ ?bas|auf ?\/ ?ab|longue|long)/i,
    stop: /(stop|step|pas\b|lamelle|courte|kurz|arrêt)/i,
    slat: /(lamel|slat|lame\b|orientation|wendung)/i,
    pos: /(position|hauteur|height|höhe)/i,
    scene: /(scène|scene|szene)/i,
  };
  function classifyDevice(dev) {
    if (dev.kindOverride) return dev.kindOverride;
    if (dev.src === 'sim') return dev.cfg.type;
    const t = `${dev.hardware} ${dev.product} ${dev.app || ''} ${dev.name}`;
    if (RX.infra.test(t) && !RX.actuator.test(t)) return 'infra';
    if (RX.actuator.test(t)) return 'actionneur';
    if (RX.visu.test(t)) return 'visu';
    if (RX.sensor.test(t)) return 'bouton';
    const linked = dev.objects.filter(o => o.links.length);
    if (!linked.length) return 'autre';
    const w = linked.filter(o => o.W && !o.T).length, t2 = linked.filter(o => o.T).length;
    return w > t2 ? 'actionneur' : 'bouton';
  }
  function chanKey(o) {
    if (o.chanLabel) return o.chanLabel;
    if (o.channel && !/^(MD-|CH-|O-)/i.test(o.channel)) return o.channel;
    const t = o.text || '';
    let m = t.match(/(sortie(?: maître| ext\.?)?\s*\d*\s*(?:sortie)?|output|channel|canal|voie|bouton poussoir|bouton|button|touche|taste|key|entrée|input|c\.)\s*\.?\s*(\d+)/i);
    if (m) return m[0].replace(/\s+/g, ' ').trim();
    m = t.match(/^\[([A-Z]+\d+)\]/i); if (m) return m[1];
    m = t.match(/^\[?C(\d+)\]?/); if (m) return `C${m[1]}`;
    return t;
  }
  function objRole(o, devKind) {
    if (o.roleOverride) return o.roleOverride;
    const t = `${o.text} ${o.fn || ''}`;
    const mt = mainType(o.dpt) || ({ 1: '1', 4: '3', 8: '5', 16: '9' })[sizeBits(o.size)] || null;
    const isStatus = RX.status.test(o.fn || '') || (RX.status.test(o.text) && !o.W) || (o.T && !o.W && devKind === 'actionneur');
    if (RX.lock.test(t) && mt === '1') return 'lock';
    if (RX.scene.test(t) || mt === '17' || mt === '18') return 'scene';
    if (mt === '3') return 'dimRel';
    if (mt === '5') {
      if (RX.slat.test(t)) return isStatus ? 'slatStatus' : 'slat';
      if (RX.pos.test(t)) return isStatus ? 'posStatus' : 'pos';
      return isStatus ? 'levelStatus' : 'level';
    }
    if (mt === '1') {
      if (o.dpt === '1.008' || (RX.move.test(t) && !isStatus)) return 'move';
      if (o.dpt === '1.007' || (RX.stop.test(t) && !isStatus && devKind === 'actionneur')) return 'stop';
      return isStatus ? 'switchStatus' : 'switch';
    }
    if (mt === '9') return 'value';
    return 'other';
  }

  // ---------- appareils simulés ----------
  function synthObjects(dev) {
    const c = dev.cfg; const objs = [];
    const mk = (key, text, fn, dpt, flags, ga, chanLabel) => objs.push({
      key, num: objs.length, text, fn, dpt, size: ({ 1: '1 Bit', 3: '4 Bit', 5: '1 Byte', 9: '2 Bytes', 17: '1 Byte' })[mainType(dpt)] || '',
      C: true, R: !!flags.R, W: !!flags.W, T: !!flags.T, U: false, links: ga ? (Array.isArray(ga) ? ga.filter(Boolean) : [ga]) : [], chanLabel,
    });
    if (c.type === 'actionneur') {
      (c.chans || []).forEach((ch, i) => {
        const L = ch.label || `Canal ${i + 1}`, g = ch.ga || {};
        if (ch.kind === 'switch') {
          mk(`c${i}sw`, L, 'Commutation', '1.001', { W: 1 }, g.switch, L);
          mk(`c${i}st`, L, 'Retour d\'état', '1.001', { R: 1, T: 1 }, g.status, L);
        } else if (ch.kind === 'dimmer') {
          mk(`c${i}sw`, L, 'Commutation', '1.001', { W: 1 }, g.switch, L);
          mk(`c${i}dr`, L, 'Variation relative', '3.007', { W: 1 }, g.dimRel, L);
          mk(`c${i}lv`, L, 'Valeur', '5.001', { W: 1 }, g.level, L);
          mk(`c${i}st`, L, 'Retour d\'état commutation', '1.001', { R: 1, T: 1 }, g.status, L);
          mk(`c${i}ls`, L, 'Retour d\'état valeur', '5.001', { R: 1, T: 1 }, g.levelStatus, L);
        } else {
          mk(`c${i}mv`, L, 'Montée / Descente', '1.008', { W: 1 }, g.move, L);
          mk(`c${i}sp`, L, 'Stop / pas', '1.007', { W: 1 }, g.stop, L);
          mk(`c${i}ps`, L, 'Position', '5.001', { W: 1 }, g.pos, L);
          if (ch.kind === 'bso') mk(`c${i}sl`, L, 'Position lamelles', '5.001', { W: 1 }, g.slat, L);
          mk(`c${i}pst`, L, 'Retour d\'état position', '5.001', { R: 1, T: 1 }, g.posStatus, L);
          if (ch.kind === 'bso') mk(`c${i}slt`, L, 'Retour d\'état lamelles', '5.001', { R: 1, T: 1 }, g.slatStatus, L);
        }
      });
    } else if (c.type === 'bouton' || c.type === 'visu') {
      (c.chans || []).forEach((ch, i) => {
        const L = ch.label || `Touche ${i + 1}`, g = ch.ga || {};
        if (ch.kind === 'shutter') {
          mk(`b${i}mv`, L, 'Montée / Descente', '1.008', { T: 1 }, g.move, L);
          mk(`b${i}sp`, L, 'Stop / pas', '1.007', { T: 1 }, g.stop, L);
          if (g.pos) mk(`b${i}ps`, L, 'Position', '5.001', { T: 1 }, g.pos, L);
          if (g.posStatus) mk(`b${i}pst`, L, 'État position', '5.001', { W: 1 }, g.posStatus, L);
        } else if (ch.kind === 'scene') {
          mk(`b${i}sc`, L, 'Scène', '17.001', { T: 1 }, g.scene, L);
        } else {
          mk(`b${i}sw`, L, 'Commutation', '1.001', { T: 1 }, g.switch, L);
          mk(`b${i}fb`, L, 'Retour d\'état reçu', '1.001', { W: 1 }, g.fb, L);
          if (ch.kind === 'dim') {
            mk(`b${i}dr`, L, 'Variation relative', '3.007', { T: 1 }, g.dimRel, L);
            if (g.level) mk(`b${i}lv`, L, 'Valeur', '5.001', { T: 1 }, g.level, L);
          }
        }
      });
    } else if (c.type === 'capteur') {
      const S = SENSOR_TYPES[c.sensor] || SENSOR_TYPES.temp_int;
      mk('out', c.label || S.label, S.label, S.dpt, { T: 1, R: 1 }, c.ga, 'Capteur');
    } else if (c.type === 'logique') {
      const L = LOGIC_TYPES[c.logic] || LOGIC_TYPES.and;
      (c.inputs || []).forEach((ga, i) => mk(`in${i}`, `Entrée ${i + 1}`, L.inLabel ? L.inLabel(i) : 'Entrée', (L.inDpt && L.inDpt(i, c)) || '1.001', { W: 1 }, ga, 'Entrées'));
      if (L.hasOutput !== false) mk('out', 'Sortie', L.outLabel || 'Sortie', (L.outDpt && L.outDpt(c)) || '1.001', { T: 1, R: 1 }, c.output, 'Sortie');
      if (c.logic === 'scenario') (c.actions || []).forEach((a, i) => mk(`act${i}`, `Action ${i + 1}`, 'Envoi scénario', a.dpt || '1.001', { T: 1 }, a.ga, 'Actions'));
    }
    return objs;
  }
  const SENSOR_TYPES = {
    temp_int: { label: 'Température intérieure', dpt: '9.001', needs: 'piece', delta: 0.3, cycle: 300 },
    temp_ext: { label: 'Température extérieure', dpt: '9.001', delta: 0.5, cycle: 600 },
    lux: { label: 'Luminosité extérieure', dpt: '9.004', delta: 2000, cycle: 300 },
    wind: { label: 'Vitesse du vent', dpt: '9.005', delta: 1, cycle: 300 },
    rain: { label: 'Pluie', dpt: '1.001', cycle: 0 },
    presence: { label: 'Présence', dpt: '1.001', needs: 'piece', cycle: 0 },
    window: { label: 'Contact de fenêtre', dpt: '1.019', needs: 'fen', cycle: 0 },
    co2: { label: 'CO₂', dpt: '9.008', needs: 'piece', delta: 100, cycle: 600 },
  };
  const LOGIC_TYPES = {
    and: { label: 'ET', min: 2 }, or: { label: 'OU', min: 2 }, xor: { label: 'OU exclusif', min: 2 }, not: { label: 'NON', min: 1, max: 1 },
    minuterie: { label: 'Minuterie (escalier)', min: 1, max: 1, inLabel: () => 'Déclenchement' },
    retard: { label: 'Temporisation (retard)', min: 1, max: 1 },
    seuil: { label: 'Seuil', min: 1, max: 1, inDpt: (i, c) => c.inDpt || '9.005', outDpt: c => c.outDpt || '1.008', inLabel: () => 'Valeur mesurée' },
    thermostat: { label: 'Thermostat', min: 1, max: 2, inDpt: i => '9.001', inLabel: i => (i ? 'Consigne' : 'Température mesurée') },
    scenario: { label: 'Scénario', min: 1, max: 1, hasOutput: false, inDpt: (i, c) => c.inDpt || '1.001', inLabel: () => 'Déclenchement' },
    horloge: { label: 'Programmation horaire', min: 0, max: 0, outDpt: c => c.outDpt || '1.001' },
  };

  // ---------- construction du modèle d'exécution ----------
  function build(project, cfg) {
    const rt = { devices: [], byGa: {}, chans: {}, senders: {}, objIndex: {} };
    for (const dev of project.devices) {
      if (dev.src === 'sim') dev.objects = synthObjects(dev);
      const kind = classifyDevice(dev);
      const rd = { dev, kind, pa: dev.pa || dev.id, chans: [], senders: [], indicators: [] };
      for (const o of dev.objects) {
        o.role = objRole(o, kind);
        o.uid = `${rd.pa}|${o.key}`;
        rt.objIndex[o.uid] = { rd, o };
      }
      const groups = {};
      for (const o of dev.objects) { const k = chanKey(o); (groups[k] = groups[k] || []).push(o); }
      if (kind === 'actionneur') {
        for (const [k, objs] of Object.entries(groups)) {
          if (!objs.some(o => o.links.length) && dev.src !== 'sim') continue;
          const roles = {}; objs.forEach(o => (roles[o.role] = roles[o.role] || []).push(o));
          let ck = 'switch';
          if (roles.move || roles.stop || roles.pos) ck = roles.slat || roles.slatStatus ? 'bso' : 'shutter';
          else if (roles.dimRel || roles.level) ck = 'dimmer';
          if (dev.src === 'sim') { const sc = (dev.cfg.chans || []).find(c => (c.label || '') === k); if (sc) ck = sc.kind; }
          if (!(roles.switch || roles.level || roles.dimRel || roles.move || roles.pos)) continue;
          const uid = `${rd.pa}#${k}`;
          const ch = { uid, label: k, kind: ck, rd, roles, objs, st: { on: false, level: 0, lastLevel: 100, pos: 0, slat: 0, target: null, slatTarget: null, ramp: 0, locked: false } };
          const p = (cfg.loadParams || {})[uid] || {};
          ch.params = { travel: p.travel || 20, slatTime: p.slatTime || 2, dimTime: p.dimTime || 5, power: p.power || null };
          if (dev.src === 'sim') { const sc = (dev.cfg.chans || []).find(c => (c.label || '') === k); if (sc && sc.leds) ch.leds = sc.leds; }
          rd.chans.push(ch); rt.chans[uid] = ch;
        }
      } else if (kind === 'bouton' || kind === 'visu') {
        for (const [k, objs] of Object.entries(groups)) {
          const sendObjs = objs.filter(o => o.T && ['switch', 'dimRel', 'move', 'stop', 'scene', 'level', 'pos', 'slat'].includes(o.role) && !(o.W && RX.status.test(`${o.text} ${o.fn || ''}`) && dev.src !== 'sim'));
          const fb = objs.filter(o => o.W && !o.T && ['switchStatus', 'switch'].includes(o.role) && o.links.length);
          if (!sendObjs.length) { fb.forEach(o => rd.indicators.push(o)); continue; }
          const uid = `${rd.pa}#${k}`;
          const s = { uid, label: k, rd, objs: sendObjs, fb, mem: 0, sw: sendObjs.find(o => o.role === 'switch'), dim: sendObjs.find(o => o.role === 'dimRel'),
            move: sendObjs.find(o => o.role === 'move'), stop: sendObjs.find(o => o.role === 'stop'), scene: sendObjs.find(o => o.role === 'scene'),
            level: sendObjs.find(o => o.role === 'level'), pos: sendObjs.find(o => o.role === 'pos') };
          rd.senders.push(s); rt.senders[uid] = s;
        }
        // mode par défaut : deux touches sur la même adresse => ON / OFF
        const byGa = {};
        rd.senders.forEach(s => { if (s.sw && s.sw.links[0]) (byGa[s.sw.links[0]] = byGa[s.sw.links[0]] || []).push(s); });
        rd.senders.forEach(s => {
          let mode = 'toggle';
          if (s.sw && byGa[s.sw.links[0]] && byGa[s.sw.links[0]].length === 2) mode = byGa[s.sw.links[0]][0] === s ? 'on' : 'off';
          if (dev.src === 'sim') { const sc = (dev.cfg.chans || []).find(c => (c.label || '') === s.label); if (sc && sc.mode) mode = sc.mode; }
          s.autoMode = mode;
          s.mode = (cfg.senderModes || {})[s.uid] || mode;
        });
        dev.objects.filter(o => o.W && !o.T && RX.status.test(`${o.text} ${o.fn}`) && o.links.length && !rd.indicators.includes(o) && !rd.senders.some(s => s.fb.includes(o))).forEach(o => rd.indicators.push(o));
      }
      rt.devices.push(rd);
      for (const o of dev.objects) o.links.forEach((ga, i) => (rt.byGa[ga] = rt.byGa[ga] || []).push({ rd, o, first: i === 0 }));
    }
    return rt;
  }

  // ---------- Simulateur ----------
  class Sim {
    constructor() { this.listeners = []; this.monitor = []; this.objVal = {}; this.time = Date.now(); this.speed = 1; this.paused = false; this.silent = false; this.tSeq = 0; }
    on(fn) { this.listeners.push(fn); }
    emit(ev, data) { this.listeners.forEach(f => f(ev, data)); }
    load(project, cfg, env) {
      this.project = project; this.cfg = cfg; this.env = env;
      const prev = this.rt;
      this.rt = build(project, cfg);
      if (prev) for (const [uid, ch] of Object.entries(this.rt.chans)) { const p = prev.chans[uid]; if (p) Object.assign(ch.st, p.st); }
      this.faults = cfg.faults || [];
      this.logicState = this.logicState || {};
      this.sensorState = this.sensorState || {};
      this.emit('model');
    }
    fault(type, pred) { return this.faults.some(f => f.active !== false && f.type === type && pred(f)); }
    devOff(rd) { return this.fault('device_off', f => f.pa === rd.pa) || this.fault('device_dead', f => f.pa === rd.pa) || this.fault('unprogrammed', f => f.pa === rd.pa); }
    // ---------- mesures / outils de mise en service
    voltage(pa) {
      if (this.fault('device_off', f => f.pa === pa)) return 0;
      const h = String(pa).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
      return 28.4 + (h % 13) / 10;
    }
    setProg(pa, on) { this.prog = this.prog || {}; if (on) this.prog[pa] = true; else delete this.prog[pa]; }
    readPA() {
      const res = [];
      for (const pa of Object.keys(this.prog || {})) {
        const rd = this.rt.devices.find(d => d.pa === pa); if (!rd) continue;
        if (this.fault('device_off', f => f.pa === pa) || this.fault('device_dead', f => f.pa === pa)) continue;
        res.push(this.fault('unprogrammed', f => f.pa === pa) ? '15.15.255' : pa);
      }
      this.log({ type: 'sys', src: 'ETS', ga: '—', value: `Lecture des adresses physiques en mode programmation : ${res.length ? res.join(', ') : 'aucune réponse'}` });
      return res;
    }
    deviceInfo(pa) {
      const rd = this.rt.devices.find(d => d.pa === pa);
      let r;
      if (!rd) r = { ok: false, msg: 'Appareil inconnu.' };
      else if (this.fault('device_off', f => f.pa === pa) || this.fault('device_dead', f => f.pa === pa)) r = { ok: false, msg: `Aucune réponse de ${pa}.` };
      else if (this.fault('unprogrammed', f => f.pa === pa)) r = { ok: false, msg: `Aucune réponse à l'adresse ${pa}. Un appareil répond à 15.15.255 : programme d'application absent.` };
      else r = { ok: true, msg: `${pa} répond : ${rd.dev.manufacturer || ''} ${rd.dev.product || ''}${rd.dev.app ? `, application ${rd.dev.app}` : ''}, programme chargé.` };
      this.log({ type: 'sys', src: 'ETS', ga: '—', value: `Infos appareil ${pa} : ${r.msg}` });
      return r;
    }
    flagOn(rd, o, fl) { return o[fl] && !this.fault('flag_off', f => f.uid === o.uid && f.flag === fl); }
    linkCut(o, ga) { return this.fault('link_cut', f => f.uid === o.uid && f.ga === ga); }
    gaDpt(ga) { const g = this.project.gas[ga]; return g && g.dpt; }

    log(t) {
      if (this.silent) return;
      t.id = ++this.tSeq; t.time = this.time;
      this.monitor.push(t); if (this.monitor.length > 8000) this.monitor.splice(0, 1000);
      this.emit('telegram', t);
    }
    // écriture sur le bus (src : objet émetteur ou 'Visu' / 'Moniteur')
    write(ga, value, src, type = 'write') {
      if (!ga) return;
      const srcLabel = src && src.rd ? src.rd.pa : (src || 'Visu');
      const dpt = this.gaDpt(ga) || (src && src.o && src.o.dpt) || null;
      this.log({ type, src: srcLabel, srcUid: src && src.o ? src.o.uid : null, srcName: src && src.rd ? (src.rd.dev.name || src.rd.dev.product) : '', ga, value, dpt });
      const targets = this.rt.byGa[ga] || [];
      for (const tg of targets) {
        if (src && src.o && tg.o === src.o) continue;
        if (this.devOff(tg.rd) || this.linkCut(tg.o, ga)) continue;
        if (!this.flagOn(tg.rd, tg.o, 'C')) continue;
        const accept = type === 'response' ? (this.flagOn(tg.rd, tg.o, 'U') || this.flagOn(tg.rd, tg.o, 'W')) : this.flagOn(tg.rd, tg.o, 'W');
        if (!accept) continue;
        this.receive(tg.rd, tg.o, value, ga);
      }
    }
    read(ga, src = 'Moniteur') {
      this.log({ type: 'read', src, ga, value: null, dpt: this.gaDpt(ga) });
      for (const tg of this.rt.byGa[ga] || []) {
        if (this.devOff(tg.rd) || this.linkCut(tg.o, ga)) continue;
        if (this.flagOn(tg.rd, tg.o, 'C') && this.flagOn(tg.rd, tg.o, 'R')) {
          const v = this.objVal[tg.o.uid];
          this.write(ga, v === undefined ? 0 : v, { rd: tg.rd, o: tg.o }, 'response');
        }
      }
    }
    send(rd, o, value) {
      if (!o || this.devOff(rd)) return false;
      this.objVal[o.uid] = value;
      if (!this.flagOn(rd, o, 'C') || !this.flagOn(rd, o, 'T')) return false;
      const ga = o.links.find(g => !this.linkCut(o, g));
      if (!ga || ga !== o.links[0]) { if (!ga) return false; }
      this.write(ga, value, { rd, o });
      return true;
    }
    receive(rd, o, v, ga) {
      this.objVal[o.uid] = v;
      if (rd.kind === 'actionneur') {
        const ch = rd.chans.find(c => c.objs.includes(o)); if (!ch) return;
        this.actuate(ch, o.role, v);
      } else if (rd.kind === 'logique') {
        this.logicInput(rd, o, v);
      }
      this.emit('object', { rd, o });
    }
    actuate(ch, role, v) {
      const st = ch.st;
      if (role === 'lock') { st.locked = !!v; return; }
      if (st.locked) return;
      const on = !!(+v);
      switch (role) {
        case 'switch':
          if (ch.kind === 'dimmer') { if (on) { st.level = st.lastLevel || 100; st.on = true; } else { if (st.level > 0) st.lastLevel = st.level; st.level = 0; st.on = false; } st.ramp = 0; }
          else if (ch.kind === 'shutter' || ch.kind === 'bso') { st.target = on ? 100 : 0; }
          else st.on = on;
          break;
        case 'level': st.level = Math.max(0, Math.min(100, +v)); st.on = st.level > 0; if (st.level > 0) st.lastLevel = st.level; st.ramp = 0; break;
        case 'dimRel': { const n = +v; const step = n & 7; st.ramp = step ? (n & 8 ? 1 : -1) : 0; if (st.ramp > 0 && !st.on) { st.on = true; st.level = Math.max(st.level, 1); } break; }
        case 'move': st.target = on ? 100 : 0; if (ch.kind === 'bso') st.slatTarget = on ? 100 : 0; break;
        case 'stop':
          if (st.target !== null && Math.abs(st.target - st.pos) > 0.01) { st.target = null; st.slatTarget = null; this.statusShutter(ch); }
          else if (ch.kind === 'bso') st.slatTarget = Math.max(0, Math.min(100, st.slat + (on ? 20 : -20)));
          break;
        case 'pos': st.target = Math.max(0, Math.min(100, +v)); break;
        case 'slat': st.slatTarget = Math.max(0, Math.min(100, +v)); break;
        default: break;
      }
      this.statusLight(ch);
    }
    statusLight(ch) {
      const st = ch.st, r = ch.roles;
      (r.switchStatus || []).forEach(o => { const v = (ch.kind === 'shutter' || ch.kind === 'bso') ? (st.pos > 0 ? 1 : 0) : (st.on ? 1 : 0); if (this.objVal[o.uid] !== v) this.send(ch.rd, o, v); });
      if (ch.kind === 'dimmer' && !st.ramp) (r.levelStatus || []).forEach(o => { const v = Math.round(st.level); if (this.objVal[o.uid] !== v) this.send(ch.rd, o, v); });
    }
    statusShutter(ch) {
      const st = ch.st, r = ch.roles;
      (r.posStatus || r.levelStatus || []).forEach(o => { const v = Math.round(st.pos); if (this.objVal[o.uid] !== v) this.send(ch.rd, o, v); });
      (r.slatStatus || []).forEach(o => { const v = Math.round(st.slat); if (this.objVal[o.uid] !== v) this.send(ch.rd, o, v); });
    }

    // ---------- appuis sur les boutons ----------
    sendValue(uid, role, v) {
      const s = this.rt.senders[uid]; if (!s || !s[role] || this.devOff(s.rd)) return;
      this.send(s.rd, s[role], Math.max(0, Math.min(100, +v)));
    }
    press(uid, action) {
      const s = this.rt.senders[uid]; if (!s) return;
      const rd = s.rd;
      if (this.devOff(rd)) return; // comme en vrai : rien ne part sur le bus
      const mode = s.mode;
      if (action === 'short' || action === 'on' || action === 'off') {
        if (s.sw) {
          let v;
          if (action === 'on' || mode === 'on') v = 1;
          else if (action === 'off' || mode === 'off') v = 0;
          else {
            const fb = s.fb.find(o => this.objVal[o.uid] !== undefined);
            let cur;
            if (fb) cur = this.objVal[fb.uid];
            else if (this.flagOn(rd, s.sw, 'W') && this.objVal[s.sw.uid] !== undefined) cur = this.objVal[s.sw.uid];
            else cur = s.mem;
            v = cur ? 0 : 1;
          }
          s.mem = v; this.send(rd, s.sw, v);
        } else if (s.stop) this.send(rd, s.stop, 1);
        else if (s.scene) this.send(rd, s.scene, 0);
      } else if (action === 'longUp' && s.dim) this.send(rd, s.dim, 9);
      else if (action === 'longDown' && s.dim) this.send(rd, s.dim, 1);
      else if (action === 'release' && s.dim) this.send(rd, s.dim, (this.objVal[s.dim.uid] & 8) ? 8 : 0);
      else if (action === 'up' && s.move) this.send(rd, s.move, 0);
      else if (action === 'down' && s.move) this.send(rd, s.move, 1);
      else if (action === 'stop' && s.stop) this.send(rd, s.stop, 1);
    }

    // ---------- logique ----------
    logicInput(rd, o, v) {
      const c = rd.dev.cfg; const L = this.logicState[rd.pa] = this.logicState[rd.pa] || { out: null, timer: null };
      const ins = rd.dev.objects.filter(x => x.key.startsWith('in')).map(x => this.objVal[x.uid]);
      const outObj = rd.dev.objects.find(x => x.key === 'out');
      const out = val => { if (L.out !== val) { L.out = val; this.send(rd, outObj, val); } };
      const b = ins.map(x => !!(+x || 0));
      switch (c.logic) {
        case 'and': out(b.every(Boolean) ? 1 : 0); break;
        case 'or': out(b.some(Boolean) ? 1 : 0); break;
        case 'xor': out(b.filter(Boolean).length % 2 ? 1 : 0); break;
        case 'not': out(b[0] ? 0 : 1); break;
        case 'minuterie': if (+v) { L.out = null; out(1); L.timer = this.time + (c.duration || 120) * 1000; } break;
        case 'retard': L.pending = { v: +v, at: this.time + (c.duration || 10) * 1000 }; break;
        case 'seuil': {
          const x = +ins[0]; const hi = +c.hi, lo = c.lo != null && c.lo !== '' ? +c.lo : hi;
          if (x >= hi && L.side !== 'hi') { L.side = 'hi'; L.out = null; out(c.valHi != null ? +c.valHi : 1); }
          else if (x < lo && L.side !== 'lo') { L.side = 'lo'; if (c.valLo !== '' && c.valLo != null) { L.out = null; out(+c.valLo); } }
          break;
        }
        case 'thermostat': {
          const t = +ins[0]; const sp = ins[1] != null && !isNaN(+ins[1]) ? +ins[1] : (+c.setpoint || 20); const h = +c.hyst || 0.5;
          if (isNaN(t)) break;
          if (t <= sp - h / 2) out(1); else if (t >= sp + h / 2) out(0);
          break;
        }
        case 'scenario': {
          const want = c.match != null && c.match !== '' ? +c.match : 1;
          if (+v === want) (c.actions || []).forEach((a, i) => { const ao = rd.dev.objects.find(x => x.key === `act${i}`); this.send(rd, ao, +a.value); });
          break;
        }
        default: break;
      }
    }
    logicTick() {
      for (const rd of this.rt.devices) {
        if (rd.kind !== 'logique' || this.devOff(rd)) continue;
        const c = rd.dev.cfg; const L = this.logicState[rd.pa] = this.logicState[rd.pa] || {};
        const outObj = rd.dev.objects.find(x => x.key === 'out');
        if (c.logic === 'minuterie' && L.timer && this.time >= L.timer) { L.timer = null; L.out = 0; this.send(rd, outObj, 0); }
        if (c.logic === 'retard' && L.pending && this.time >= L.pending.at) { const v = L.pending.v; L.pending = null; L.out = v; this.send(rd, outObj, v); }
        if (c.logic === 'horloge') {
          const d = new Date(this.time); const hm = d.getHours() * 60 + d.getMinutes();
          (c.events || []).forEach((e, i) => {
            const [h, m] = String(e.time || '00:00').split(':').map(Number); const key = `${d.toDateString()}#${i}`;
            if (hm === h * 60 + m && L.last !== key) { L.last = key; this.send(rd, outObj, +e.value); }
          });
        }
      }
    }

    // ---------- capteurs simulés ----------
    sensorValue(c) {
      const e = this.env;
      switch (c.sensor) {
        case 'temp_int': return +(e.rooms[c.piece] ? e.rooms[c.piece].T : 20).toFixed(1);
        case 'temp_ext': return +(+e.weather.tempExt).toFixed(1);
        case 'lux': return Math.round(e.outdoorLux || 0);
        case 'wind': return +((+e.weather.wind || 0) / 3.6).toFixed(1);
        case 'rain': return e.weather.rain ? 1 : 0;
        case 'presence': return e.rooms[c.piece] && e.rooms[c.piece].presence ? 1 : 0;
        case 'window': return e.windows[c.fen] ? 1 : 0;
        case 'co2': return Math.round(e.rooms[c.piece] ? e.rooms[c.piece].co2 : 450);
        default: return 0;
      }
    }
    sensorTick() {
      for (const rd of this.rt.devices) {
        if (rd.kind !== 'capteur' || this.devOff(rd)) continue;
        const c = rd.dev.cfg; const S = SENSOR_TYPES[c.sensor] || {}; const o = rd.dev.objects[0];
        const force = this.sensorForce && this.sensorForce[rd.pa];
        const v = force != null ? force : this.sensorValue(c); const ss = this.sensorState[rd.pa] = this.sensorState[rd.pa] || { last: undefined, at: 0 };
        const cycle = (c.cycle != null && c.cycle !== '' ? +c.cycle : S.cycle) * 1000; const delta = c.delta != null && c.delta !== '' ? +c.delta : S.delta;
        let go = ss.last === undefined;
        if (!go && mainType(S.dpt) === '1') go = v !== ss.last;
        if (!go && delta && Math.abs(v - ss.last) >= delta) go = true;
        if (!go && cycle && this.time - ss.at >= cycle) go = true;
        if (go) { ss.last = v; ss.at = this.time; this.send(rd, o, v); }
        else this.objVal[o.uid] = v;
      }
    }

    // ---------- pas de temps ----------
    step(dt) {
      this.time += dt * 1000;
      const changed = [];
      for (const ch of Object.values(this.rt.chans)) {
        const st = ch.st; let moved = false;
        if (this.devOff(ch.rd)) continue;
        if (ch.kind === 'dimmer' && st.ramp) {
          st.level = Math.max(0, Math.min(100, st.level + st.ramp * dt * 100 / ch.params.dimTime));
          st.on = st.level > 0; moved = true;
          if (st.level <= 0 || st.level >= 100) { st.ramp = 0; this.statusLight(ch); }
        }
        if ((ch.kind === 'shutter' || ch.kind === 'bso') && st.target !== null) {
          const sp = dt * 100 / ch.params.travel; const d = st.target - st.pos;
          st.moving = d > 0 ? 1 : -1;
          if (Math.abs(d) <= sp) { st.pos = st.target; st.target = null; st.moving = 0; this.statusShutter(ch); this.statusLight(ch); }
          else st.pos += Math.sign(d) * sp;
          moved = true;
        } else st.moving = 0;
        if (ch.kind === 'bso' && st.slatTarget !== null) {
          const sp = dt * 100 / ch.params.slatTime; const d = st.slatTarget - st.slat;
          if (Math.abs(d) <= sp) { st.slat = st.slatTarget; st.slatTarget = null; if (st.target === null) this.statusShutter(ch); } else st.slat += Math.sign(d) * sp;
          moved = true;
        }
        if (moved) changed.push(ch);
      }
      this.logicTick();
      this.sensorTick();
      return changed;
    }
    resetStates() {
      for (const ch of Object.values(this.rt.chans)) Object.assign(ch.st, { on: false, level: 0, pos: 0, slat: 0, target: null, slatTarget: null, ramp: 0, locked: false, moving: 0 });
      this.objVal = {}; this.logicState = {}; this.sensorState = {}; this.sensorForce = {};
      for (const s of Object.values(this.rt.senders)) s.mem = 0;
    }
    snapshot() { return JSON.stringify({ st: Object.fromEntries(Object.entries(this.rt.chans).map(([k, c]) => [k, c.st])), ov: this.objVal, ls: this.logicState, ss: this.sensorState, time: this.time, mem: Object.fromEntries(Object.entries(this.rt.senders).map(([k, s]) => [k, s.mem])) }); }
    restore(js) {
      const s = JSON.parse(js);
      for (const [k, st] of Object.entries(s.st)) if (this.rt.chans[k]) Object.assign(this.rt.chans[k].st, st);
      this.objVal = s.ov; this.logicState = s.ls; this.sensorState = s.ss; this.time = s.time;
      for (const [k, m] of Object.entries(s.mem)) if (this.rt.senders[k]) this.rt.senders[k].mem = m;
    }
  }

  // ---------- tests d'exercice ----------
  function runTests(sim, tests, env) {
    const snap = sim.snapshot(); const results = [];
    sim.silent = true; sim.resetStates();
    for (const t of tests) {
      try {
        const a = t.action || {};
        if (a.type === 'none') { /* attente seule */ }
        else if (a.type === 'sensorval') { sim.sensorForce = sim.sensorForce || {}; sim.sensorForce[a.pa] = +a.value; const rd = sim.rt.devices.find(d => d.pa === a.pa); if (rd) { const ss = sim.sensorState[rd.pa] = sim.sensorState[rd.pa] || {}; ss.last = +a.value; ss.at = sim.time; sim.send(rd, rd.dev.objects[0], +a.value); } }
        else if (a.type === 'chanwrite') { const ch = sim.rt.chans[a.chan]; const o = ch && (ch.roles[a.role] || []).find(x => x.links.length); if (o) sim.write(o.links[0], +a.value, 'Test'); }
        else if (a.type === 'press') { sim.press(a.sender, a.how || 'short'); if (/^long/.test(a.how || '')) { for (let i = 0; i < (a.hold || 2) * 10; i++) sim.step(0.1); sim.press(a.sender, 'release'); } }
        else if (a.type === 'write') sim.write(a.ga, parseValue(a.value, sim.gaDpt(a.ga)), 'Test');
        else if (a.type === 'env' && env) { env.set(a.key, a.value); }
        const wait = +t.wait || 1;
        for (let i = 0; i < wait * 10; i++) sim.step(0.1);
        const ch = sim.rt.chans[t.expect.chan];
        if (!ch) { results.push({ t, ok: false, got: 'charge introuvable' }); continue; }
        const got = t.expect.prop === 'on' ? (ch.kind === 'dimmer' ? (ch.st.level > 0 ? 1 : 0) : (ch.st.on ? 1 : 0)) : Math.round(ch.st[t.expect.prop]);
        const want = +t.expect.value; const tol = t.expect.prop === 'on' ? 0 : 3;
        results.push({ t, ok: Math.abs(got - want) <= tol, got });
      } catch (e) { results.push({ t, ok: false, got: `erreur : ${e.message}` }); }
    }
    sim.silent = false; sim.sensorForce = {}; sim.restore(snap);
    return results;
  }

  // ---------- diagnostic ----------
  function diagnose(project, rt) {
    const out = []; const add = (sev, code, title, detail, refs = {}) => out.push({ sev, code, title, detail, ...refs });
    const gas = project.gas;
    const devName = rd => `${rd.pa} ${rd.dev.name || rd.dev.product || ''}`.trim();
    // index
    const usage = {};
    for (const rd of rt.devices) for (const o of rd.dev.objects) o.links.forEach((ga, i) => (usage[ga] = usage[ga] || []).push({ rd, o, first: i === 0 }));
    for (const ga of Object.keys(gas).sort(cmpGa)) {
      const g = gas[ga]; const u = usage[ga] || [];
      const label = `${ga} « ${g.name} »`;
      if (!u.length) { add('info', 'GA_UNUSED', `${label} n'est utilisée par aucun objet`, 'Adresse créée mais jamais liée. À supprimer ou à lier.', { gas: [ga] }); if (!g.dpt) add('info', 'GA_NODPT', `${label} n'a pas de DPT`, 'Sans type de donnée, ETS ne peut pas vérifier la compatibilité des objets liés.', { gas: [ga] }); continue; }
      if (!g.dpt) add('avert', 'GA_NODPT', `${label} n'a pas de DPT`, 'Sans type de donnée, ETS ne peut pas vérifier la compatibilité des objets liés.', { gas: [ga] });
      const senders = u.filter(x => x.first && x.o.T && x.o.C);
      const receivers = u.filter(x => x.o.W && x.o.C);
      const devs = new Set(u.map(x => x.rd.pa));
      const allSim = g.sim && u.every(x => x.rd.dev.src === 'sim');
      const sevNet = allSim ? 'info' : 'erreur';
      if (devs.size === 1) {
        const allStatus = u.every(x => x.o.T && !x.o.W); const allIn = u.every(x => x.o.W && !x.o.T);
        if (allStatus) add('info', 'GA_SINGLE', `${label} : retour d'état envoyé mais lu par aucun autre appareil`, `${devName(u[0].rd)} envoie l'état, seule une visu ou un superviseur pourrait l'utiliser.`, { gas: [ga], pas: [u[0].rd.pa] });
        else if (allIn) add(allSim ? 'info' : 'avert', 'GA_SINGLE', `${label} n'est commandée par aucun appareil`, `${devName(u[0].rd)} l'écoute, mais aucun bouton ni automate ne l'envoie : seule une visu ou le moniteur peut l'utiliser.`, { gas: [ga], pas: [u[0].rd.pa] });
        else add(sevNet, 'GA_SINGLE', `${label} n'est liée qu'à un seul appareil (${devName(u[0].rd)})`, 'Une adresse de groupe sert à faire communiquer au moins deux appareils : ici, rien ne peut être échangé.', { gas: [ga], pas: [u[0].rd.pa] });
      }
      else if (!senders.length) add(sevNet, 'GA_NOSENDER', `${label} n'a aucun émetteur`, `${receivers.length} objet(s) l'écoutent, mais aucun objet avec le flag T ne l'a en première position : la commande ne peut jamais partir.`, { gas: [ga], pas: [...devs] });
      else if (!receivers.some(r => !senders.some(s => s.rd === r.rd))) add(sevNet, 'GA_NORECV', `${label} n'a aucun récepteur`, `Envoyée par ${senders.map(s => devName(s.rd)).join(', ')}, mais aucun autre appareil ne l'écoute (flag E).`, { gas: [ga], pas: [...devs] });
      const readers = u.filter(x => x.o.R && x.o.C);
      if (readers.length > 1) add('avert', 'GA_MULTIREAD', `${label} : ${readers.length} objets ont le flag L`, `Une lecture recevra plusieurs réponses (${readers.map(r => `${r.rd.pa} obj. ${r.o.num ?? ''}`).join(', ')}). Seul l'objet qui détient l'état (en général le retour d'état de l'actionneur) doit avoir le flag L.`, { gas: [ga], pas: [...new Set(readers.map(r => r.rd.pa))] });
      const gBits = sizeBits(null, g.dpt);
      for (const x of u) {
        const oBits = sizeBits(x.o.size, x.o.dpt);
        if (g.dpt && x.o.dpt && mainType(g.dpt) !== mainType(x.o.dpt)) add('erreur', 'DPT_MISMATCH', `${label} (${dptName(g.dpt)}) liée à un objet ${dptName(x.o.dpt)}`, `${devName(x.rd)}, objet ${x.o.num ?? ''} « ${x.o.text} ${x.o.fn ? '– ' + x.o.fn : ''} » : les types ne sont pas compatibles.`, { gas: [ga], pas: [x.rd.pa] });
        else if (gBits && oBits && gBits !== oBits) add('erreur', 'SIZE_MISMATCH', `${label} : taille incompatible (${gBits} bits / ${oBits} bits)`, `${devName(x.rd)}, objet ${x.o.num ?? ''} « ${x.o.text} ».`, { gas: [ga], pas: [x.rd.pa] });
        else if (g.dpt && x.o.dpt && g.dpt.includes('.') && x.o.dpt.includes('.') && g.dpt !== x.o.dpt) add('info', 'DPT_SUB', `${label} : sous-type ${g.dpt} ≠ objet ${x.o.dpt}`, `${devName(x.rd)}, objet ${x.o.num ?? ''} « ${x.o.text} ». Même taille, mais pas la même signification : à harmoniser.`, { gas: [ga], pas: [x.rd.pa] });
        if (!x.o.C) add('erreur', 'FLAG_C', `Objet sans flag C lié à ${label}`, `${devName(x.rd)}, objet ${x.o.num ?? ''} : sans flag Communication, l'objet n'échange rien.`, { gas: [ga], pas: [x.rd.pa] });
      }
    }
    for (const rd of rt.devices) {
      const d = rd.dev;
      if (d.src !== 'sim' && rd.kind !== 'infra' && !d.pa) add('avert', 'NO_PA', `${d.product || d.name} n'a pas d'adresse physique`, 'L\'appareil ne pourra pas être programmé.', { pas: [] });
      if (d.src !== 'sim' && rd.kind !== 'infra' && !d.objects.some(o => o.links.length)) add('avert', 'DEV_EMPTY', `${devName(rd)} n'a aucun objet lié`, `Appareil présent dans le projet mais inutilisé (${d.product}).`, { pas: [rd.pa] });
      if (d.loaded === 'false') add('info', 'NOT_LOADED', `${devName(rd)} n'a pas été programmé`, 'ETS indique que le programme d\'application n\'a jamais été téléchargé.', { pas: [rd.pa] });
      for (const ch of rd.chans) {
        const hasCmd = ch.objs.some(o => ['switch', 'level', 'move', 'pos'].includes(o.role) && o.links.length);
        const st = (ch.roles.switchStatus || []).concat(ch.roles.levelStatus || [], ch.roles.posStatus || []);
        if (hasCmd && st.length && !st.some(o => o.links.length)) add('info', 'NO_STATUS', `${devName(rd)} – ${ch.label} : retour d'état non lié`, 'La sortie est commandée mais son état n\'est envoyé sur aucune adresse : voyants, écrans et boutons en inversion ne connaîtront pas l\'état réel.', { pas: [rd.pa] });
        for (const o of ch.objs) if (o.links.length && ['switch', 'level', 'dimRel', 'move', 'stop', 'pos', 'slat'].includes(o.role) && !o.W) add('erreur', 'FLAG_W', `${devName(rd)} – ${ch.label} : entrée sans flag E`, `Objet ${o.num ?? ''} « ${o.text} ${o.fn || ''} » : sans flag Écriture, l'actionneur ignore les commandes.`, { pas: [rd.pa], gas: o.links });
        for (const o of st) if (o.links.length && !o.T) add('erreur', 'FLAG_T', `${devName(rd)} – ${ch.label} : retour d'état sans flag T`, `Objet ${o.num ?? ''} « ${o.text} ${o.fn || ''} » : l'état ne sera jamais envoyé.`, { pas: [rd.pa], gas: o.links });
      }
      for (const s of rd.senders) {
        if (s.sw && s.mode === 'toggle' && s.sw.links.length) {
          const hasFb = s.fb.some(o => o.links.length) || (s.sw.W && s.sw.links.length > 0);
          if (!hasFb) add('avert', 'TOGGLE_NOFB', `${devName(rd)} – ${s.label} : inversion sans retour d'état`, 'Le bouton ne connaît que ce qu\'il a envoyé lui-même. Si la charge est commandée ailleurs, il faudra appuyer deux fois. Liez le retour d\'état sur l\'objet du bouton (flag E).', { pas: [rd.pa], gas: s.sw.links });
          else if (s.sw.W && s.sw.links.length === 1 && !s.fb.some(o => o.links.length)) add('info', 'TOGGLE_SELF', `${devName(rd)} – ${s.label} : inversion sans adresse d'état`, 'Le bouton se met à jour avec sa propre adresse de commande, mais pas quand une centralisation ou un autre bouton agit sur la sortie. Liez aussi l\'adresse de retour d\'état.', { pas: [rd.pa], gas: s.sw.links });
        }
        for (const o of s.objs) if (o.links.length && !o.T) add('erreur', 'SEND_NOT', `${devName(rd)} – ${s.label} : l'objet ne peut pas émettre`, 'Flag T désactivé sur un objet de commande.', { pas: [rd.pa] });
      }
    }
    const pas = {};
    rt.devices.forEach(rd => { if (rd.dev.pa && rd.dev.src !== 'sim') (pas[rd.dev.pa] = pas[rd.dev.pa] || []).push(rd); });
    Object.entries(pas).forEach(([pa, l]) => { if (l.length > 1) add('erreur', 'PA_DUP', `Adresse physique ${pa} en double`, l.map(devName).join(' / '), { pas: [pa] }); });
    const order = { erreur: 0, avert: 1, info: 2 };
    return out.sort((a, b) => order[a.sev] - order[b.sev]);
  }
  function cmpGa(a, b) { const x = a.split('/').map(Number), y = b.split('/').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; }

  return { Sim, build, diagnose, runTests, fmtValue, parseValue, dptName, mainType, cmpGa, SENSOR_TYPES, LOGIC_TYPES, synthObjects, classifyDevice, DPT_NAMES };
})();
if (typeof module !== 'undefined') module.exports = Engine;

/* ===================================================================
   Bibliothèque d'exercices BP (maquette cabine atelier)
   Chaque exercice crée des appareils simulés sans liaisons : l'apprenti
   relie les adresses de groupe du plan d'adressage, les tests vérifient.
   =================================================================== */
const KnxLibrary = (() => {
  const sw = (label, extra = {}) => ({ label, kind: 'switch', ga: {}, ...extra });
  const LIB = [
    {
      id: 'deux-endroits', title: 'Éclairage commandé de deux endroits', theme: 'Éclairage TOR', duree: '1 h',
      objectifs: 'Lier commande et retour d\'état, comprendre l\'inversion avec retour d\'état.',
      cahier: 'La lampe LUM 1 de la cabine doit s\'allumer et s\'éteindre depuis la plaque de l\'entrée ET depuis la plaque du fond, en un seul appui à chaque fois, quel que soit le dernier bouton utilisé.',
      gas: [['1/0/1', 'Éclairage cabine – commande', '1.001', ['ECLAIRAGE', 'COMMANDES']], ['1/1/1', 'Éclairage cabine – état', '1.001', ['ECLAIRAGE', 'ETATS']]],
      devices: [
        { pa: '1.1.1', name: 'Actionneur 4 sorties', cfg: { type: 'actionneur', chans: [sw('Sortie A1')] } },
        { pa: '1.1.2', name: 'Bouton entrée', cfg: { type: 'bouton', chans: [{ label: 'Touche 1', kind: 'switch', mode: 'toggle', ga: {} }] } },
        { pa: '1.1.3', name: 'Bouton fond', cfg: { type: 'bouton', chans: [{ label: 'Touche 1', kind: 'switch', mode: 'toggle', ga: {} }] } },
      ],
      solution: { '1.1.1': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.status': '1/1/1' }, '1.1.2': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.fb': '1/1/1' }, '1.1.3': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.fb': '1/1/1' } },
      assoc: { '1.1.1#Sortie A1': 'LUM_Atelier_1' }, devAssoc: { '1.1.2': 'BP_Atelier_1', '1.1.3': 'BP_Atelier_2' },
      tests: [
        { label: 'L\'entrée allume la lampe', action: { type: 'press', sender: '1.1.2#Touche 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 1 } },
        { label: 'Le fond éteint au premier appui', action: { type: 'press', sender: '1.1.3#Touche 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 0 } },
        { label: 'Le fond rallume', action: { type: 'press', sender: '1.1.3#Touche 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 1 } },
        { label: 'L\'entrée éteint au premier appui', action: { type: 'press', sender: '1.1.2#Touche 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 0 } },
      ],
    },
    {
      id: 'variation', title: 'Variation d\'éclairage', theme: 'Éclairage variation', duree: '1 h 30',
      objectifs: 'Choisir le bon DPT (1.001, 3.007, 5.001), lier les retours d\'état de commutation et de valeur.',
      cahier: 'La dalle VAR 1 est pilotée par une touche : appui court = allumer / éteindre, appui long = augmenter / diminuer. Une visu doit pouvoir imposer un niveau en %. La touche doit éteindre au premier appui même si la lampe a été allumée par la visu.',
      gas: [['1/0/1', 'Dalle – commutation', '1.001', ['ECLAIRAGE', 'COMMANDES']], ['1/2/1', 'Dalle – variation relative', '3.007', ['ECLAIRAGE', 'VARIATION']], ['1/3/1', 'Dalle – valeur', '5.001', ['ECLAIRAGE', 'VALEUR']], ['1/1/1', 'Dalle – état commutation', '1.001', ['ECLAIRAGE', 'ETATS']], ['1/4/1', 'Dalle – état valeur', '5.001', ['ECLAIRAGE', 'ETATS VALEUR']]],
      devices: [
        { pa: '1.1.1', name: 'Variateur universel', cfg: { type: 'actionneur', chans: [{ label: 'Voie 1', kind: 'dimmer', ga: {} }] } },
        { pa: '1.1.2', name: 'Bouton variation', cfg: { type: 'bouton', chans: [{ label: 'Touche variation', kind: 'dim', mode: 'toggle', ga: {} }] } },
      ],
      solution: { '1.1.1': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.dimRel': '1/2/1', 'chans.0.ga.level': '1/3/1', 'chans.0.ga.status': '1/1/1', 'chans.0.ga.levelStatus': '1/4/1' }, '1.1.2': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.dimRel': '1/2/1', 'chans.0.ga.fb': '1/1/1' } },
      assoc: { '1.1.1#Voie 1': 'VAR_Atelier_1' }, devAssoc: { '1.1.2': 'BP_Atelier_1' },
      tests: [
        { label: 'Appui court : allumage', action: { type: 'press', sender: '1.1.2#Touche variation', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Voie 1', prop: 'on', value: 1 } },
        { label: 'Appui long 2 s : la lumière baisse vers 60 %', action: { type: 'press', sender: '1.1.2#Touche variation', how: 'longDown', hold: 2 }, wait: 1, expect: { chan: '1.1.1#Voie 1', prop: 'level', value: 60 } },
        { label: 'La visu impose 25 %', action: { type: 'chanwrite', chan: '1.1.1#Voie 1', role: 'level', value: 25 }, wait: 1, expect: { chan: '1.1.1#Voie 1', prop: 'level', value: 25 } },
        { label: 'Appui court : extinction au premier appui', action: { type: 'press', sender: '1.1.2#Touche variation', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Voie 1', prop: 'on', value: 0 } },
      ],
    },
    {
      id: 'volets', title: 'Volet roulant avec centralisation', theme: 'Volets', duree: '1 h 30',
      objectifs: 'Utiliser 1.008 et 1.007, lier une commande générale sur un actionneur, comprendre stop / pas.',
      cahier: 'Le volet du fond se commande depuis une touche locale (montée, descente, stop) et depuis une commande générale « tous les volets ». Le temps de course est de 20 s.',
      gas: [['2/0/1', 'Volet fond – montée/descente', '1.008', ['VOLETS', 'MONTEE DESCENTE']], ['2/1/1', 'Volet fond – stop/pas', '1.007', ['VOLETS', 'STOP']], ['2/0/0', 'Tous les volets – montée/descente', '1.008', ['VOLETS', 'MONTEE DESCENTE']], ['2/1/0', 'Tous les volets – stop', '1.007', ['VOLETS', 'STOP']], ['2/3/1', 'Volet fond – état position', '5.001', ['VOLETS', 'ETATS']]],
      devices: [
        { pa: '1.1.1', name: 'Actionneur de volets', cfg: { type: 'actionneur', chans: [{ label: 'Volet fond', kind: 'shutter', ga: {} }] } },
        { pa: '1.1.2', name: 'Bouton local', cfg: { type: 'bouton', chans: [{ label: 'Volet fond', kind: 'shutter', ga: {} }] } },
        { pa: '1.1.3', name: 'Commande générale', cfg: { type: 'bouton', chans: [{ label: 'Tous les volets', kind: 'shutter', ga: {} }] } },
      ],
      solution: { '1.1.1': { 'chans.0.ga.move': ['2/0/1', '2/0/0'], 'chans.0.ga.stop': ['2/1/1', '2/1/0'], 'chans.0.ga.posStatus': '2/3/1' }, '1.1.2': { 'chans.0.ga.move': '2/0/1', 'chans.0.ga.stop': '2/1/1' }, '1.1.3': { 'chans.0.ga.move': '2/0/0', 'chans.0.ga.stop': '2/1/0' } },
      assoc: { '1.1.1#Volet fond': 'VR_Atelier' }, devAssoc: { '1.1.2': 'BP_Atelier_1', '1.1.3': 'BP_Atelier_2' },
      tests: [
        { label: 'Descente locale complète', action: { type: 'press', sender: '1.1.2#Volet fond', how: 'down' }, wait: 25, expect: { chan: '1.1.1#Volet fond', prop: 'pos', value: 100 } },
        { label: 'Montée générale complète', action: { type: 'press', sender: '1.1.3#Tous les volets', how: 'up' }, wait: 25, expect: { chan: '1.1.1#Volet fond', prop: 'pos', value: 0 } },
        { label: 'Descente locale pendant 5 s', action: { type: 'press', sender: '1.1.2#Volet fond', how: 'down' }, wait: 5, expect: { chan: '1.1.1#Volet fond', prop: 'pos', value: 25 } },
        { label: 'Le stop local arrête le volet', action: { type: 'press', sender: '1.1.2#Volet fond', how: 'stop' }, wait: 3, expect: { chan: '1.1.1#Volet fond', prop: 'pos', value: 25 } },
      ],
    },
    {
      id: 'bso-vent', title: 'BSO avec sécurité vent', theme: 'Protection solaire', duree: '2 h',
      objectifs: 'Associer un capteur, un seuil et un actionneur ; utiliser une deuxième adresse sur un même objet.',
      cahier: 'Le BSO du mur droit se commande depuis une touche. Au-delà de 10 m/s de vent (36 km/h), il doit remonter automatiquement. L\'anémomètre envoie la vitesse du vent, le bloc seuil envoie l\'ordre de montée.',
      gas: [['2/0/2', 'BSO – montée/descente', '1.008', ['VOLETS', 'MONTEE DESCENTE']], ['2/1/2', 'BSO – stop/lamelles', '1.007', ['VOLETS', 'STOP']], ['2/0/9', 'Sécurité vent – montée', '1.008', ['VOLETS', 'SECURITES']], ['4/0/2', 'Vitesse du vent', '9.005', ['METEO', 'MESURES']]],
      devices: [
        { pa: '1.1.1', name: 'Actionneur BSO', cfg: { type: 'actionneur', chans: [{ label: 'BSO', kind: 'bso', ga: {} }] } },
        { pa: '1.1.2', name: 'Bouton BSO', cfg: { type: 'bouton', chans: [{ label: 'BSO', kind: 'shutter', ga: {} }] } },
        { pa: '1.1.3', name: 'Anémomètre', cfg: { type: 'capteur', sensor: 'wind', ga: null, cycle: 300, delta: 1 } },
        { pa: '1.1.4', name: 'Seuil sécurité vent', cfg: { type: 'logique', logic: 'seuil', inputs: [null], output: null, hi: 10, lo: 8, valHi: 0, valLo: '', inDpt: '9.005', outDpt: '1.008' } },
      ],
      solution: { '1.1.1': { 'chans.0.ga.move': ['2/0/2', '2/0/9'], 'chans.0.ga.stop': '2/1/2' }, '1.1.2': { 'chans.0.ga.move': '2/0/2', 'chans.0.ga.stop': '2/1/2' }, '1.1.3': { ga: '4/0/2' }, '1.1.4': { 'inputs.0': '4/0/2', output: '2/0/9' } },
      assoc: { '1.1.1#BSO': 'BSO_Atelier' }, devAssoc: { '1.1.2': 'BP_Atelier_1', '1.1.3': 'CAP_METEO_Ext' },
      tests: [
        { label: 'Le BSO descend', action: { type: 'press', sender: '1.1.2#BSO', how: 'down' }, wait: 25, expect: { chan: '1.1.1#BSO', prop: 'pos', value: 100 } },
        { label: 'Vent à 15 m/s : remontée automatique', action: { type: 'sensorval', pa: '1.1.3', value: 15 }, wait: 25, expect: { chan: '1.1.1#BSO', prop: 'pos', value: 0 } },
      ],
    },
    {
      id: 'chauffage', title: 'Régulation de chauffage', theme: 'Chauffage', duree: '1 h 30',
      objectifs: 'Utiliser une mesure (9.001), une régulation tout ou rien et un retour d\'état.',
      cahier: 'Le convecteur de la cabine est régulé à 20 °C (hystérésis 0,6 °C). La sonde envoie la température, le thermostat commande la sortie de l\'actionneur.',
      gas: [['3/2/1', 'Température cabine', '9.001', ['CHAUFFAGE', 'MESURES']], ['3/0/1', 'Convecteur – commande', '1.001', ['CHAUFFAGE', 'COMMANDES']], ['3/1/1', 'Convecteur – état', '1.001', ['CHAUFFAGE', 'ETATS']]],
      devices: [
        { pa: '1.1.1', name: 'Sonde de température', cfg: { type: 'capteur', sensor: 'temp_int', piece: 'Atelier', ga: null, cycle: 300, delta: 0.3 } },
        { pa: '1.1.2', name: 'Thermostat', cfg: { type: 'logique', logic: 'thermostat', inputs: [null], output: null, setpoint: 20, hyst: 0.6 } },
        { pa: '1.1.3', name: 'Actionneur chauffage', cfg: { type: 'actionneur', chans: [sw('Convecteur')] } },
      ],
      solution: { '1.1.1': { ga: '3/2/1' }, '1.1.2': { 'inputs.0': '3/2/1', output: '3/0/1' }, '1.1.3': { 'chans.0.ga.switch': '3/0/1', 'chans.0.ga.status': '3/1/1' } },
      assoc: { '1.1.3#Convecteur': 'CHA_Atelier' }, devAssoc: { '1.1.1': 'CAP_TEMP_Atelier' },
      tests: [
        { label: '17 °C mesurés : chauffage en marche', action: { type: 'sensorval', pa: '1.1.1', value: 17 }, wait: 2, expect: { chan: '1.1.3#Convecteur', prop: 'on', value: 1 } },
        { label: '22 °C mesurés : chauffage arrêté', action: { type: 'sensorval', pa: '1.1.1', value: 22 }, wait: 2, expect: { chan: '1.1.3#Convecteur', prop: 'on', value: 0 } },
      ],
    },
    {
      id: 'scenario', title: 'Scénario « départ »', theme: 'Scénarios', duree: '2 h',
      objectifs: 'Construire un scénario qui agit sur plusieurs fonctions (éclairage, volet).',
      cahier: 'Deux lampes se commandent chacune par une touche. Une touche « Départ » doit éteindre les deux lampes et fermer le volet du fond.',
      gas: [['1/0/1', 'LUM 1 – commande', '1.001', ['ECLAIRAGE', 'COMMANDES']], ['1/0/2', 'LUM 2 – commande', '1.001', ['ECLAIRAGE', 'COMMANDES']], ['1/1/1', 'LUM 1 – état', '1.001', ['ECLAIRAGE', 'ETATS']], ['1/1/2', 'LUM 2 – état', '1.001', ['ECLAIRAGE', 'ETATS']], ['2/0/1', 'Volet fond – montée/descente', '1.008', ['VOLETS', 'MONTEE DESCENTE']], ['0/0/1', 'Scénario départ', '1.001', ['GENERAL', 'SCENARIOS']]],
      devices: [
        { pa: '1.1.1', name: 'Actionneur éclairage', cfg: { type: 'actionneur', chans: [sw('Sortie A1'), sw('Sortie A2')] } },
        { pa: '1.1.2', name: 'Actionneur volet', cfg: { type: 'actionneur', chans: [{ label: 'Volet fond', kind: 'shutter', ga: {} }] } },
        { pa: '1.1.3', name: 'Bouton éclairage', cfg: { type: 'bouton', chans: [{ label: 'LUM 1', kind: 'switch', mode: 'toggle', ga: {} }, { label: 'LUM 2', kind: 'switch', mode: 'toggle', ga: {} }] } },
        { pa: '1.1.4', name: 'Bouton départ', cfg: { type: 'bouton', chans: [{ label: 'Départ', kind: 'switch', mode: 'on', ga: {} }] } },
        { pa: '1.1.5', name: 'Module scénario', cfg: { type: 'logique', logic: 'scenario', inputs: [null], match: 1, actions: [{ ga: null, value: 0, dpt: '1.001' }, { ga: null, value: 0, dpt: '1.001' }, { ga: null, value: 1, dpt: '1.008' }] } },
      ],
      solution: { '1.1.1': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.status': '1/1/1', 'chans.1.ga.switch': '1/0/2', 'chans.1.ga.status': '1/1/2' }, '1.1.2': { 'chans.0.ga.move': '2/0/1' }, '1.1.3': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.fb': '1/1/1', 'chans.1.ga.switch': '1/0/2', 'chans.1.ga.fb': '1/1/2' }, '1.1.4': { 'chans.0.ga.switch': '0/0/1' }, '1.1.5': { 'inputs.0': '0/0/1', 'actions.0.ga': '1/0/1', 'actions.1.ga': '1/0/2', 'actions.2.ga': '2/0/1' } },
      assoc: { '1.1.1#Sortie A1': 'LUM_Atelier_1', '1.1.1#Sortie A2': 'LUM_Atelier_2', '1.1.2#Volet fond': 'VR_Atelier' }, devAssoc: { '1.1.3': 'BP_Atelier_1', '1.1.4': 'BP_Atelier_2' },
      tests: [
        { label: 'LUM 1 s\'allume', action: { type: 'press', sender: '1.1.3#LUM 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 1 } },
        { label: 'LUM 2 s\'allume', action: { type: 'press', sender: '1.1.3#LUM 2', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A2', prop: 'on', value: 1 } },
        { label: 'Départ : LUM 1 éteinte', action: { type: 'press', sender: '1.1.4#Départ', how: 'short' }, wait: 25, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 0 } },
        { label: 'Départ : LUM 2 éteinte', action: { type: 'none' }, wait: 0, expect: { chan: '1.1.1#Sortie A2', prop: 'on', value: 0 } },
        { label: 'Départ : volet fermé', action: { type: 'none' }, wait: 0, expect: { chan: '1.1.2#Volet fond', prop: 'pos', value: 100 } },
        { label: 'LUM 1 se rallume au premier appui', action: { type: 'press', sender: '1.1.3#LUM 1', how: 'short' }, wait: 1, expect: { chan: '1.1.1#Sortie A1', prop: 'on', value: 1 } },
      ],
    },
    {
      id: 'presence', title: 'Éclairage sur détection de présence', theme: 'Détection', duree: '1 h',
      objectifs: 'Enchaîner détecteur, minuterie et actionneur ; régler une temporisation.',
      cahier: 'À chaque détection de présence dans la cabine, LUM 1 s\'allume pendant 60 s, puis s\'éteint seule.',
      gas: [['5/0/1', 'Présence cabine', '1.001', ['DETECTION', 'PRESENCE']], ['1/0/1', 'LUM 1 – commande', '1.001', ['ECLAIRAGE', 'COMMANDES']], ['1/1/1', 'LUM 1 – état', '1.001', ['ECLAIRAGE', 'ETATS']]],
      devices: [
        { pa: '1.1.1', name: 'Détecteur de présence', cfg: { type: 'capteur', sensor: 'presence', piece: 'Atelier', ga: null } },
        { pa: '1.1.2', name: 'Minuterie', cfg: { type: 'logique', logic: 'minuterie', inputs: [null], output: null, duration: 60 } },
        { pa: '1.1.3', name: 'Actionneur éclairage', cfg: { type: 'actionneur', chans: [sw('Sortie A1')] } },
      ],
      solution: { '1.1.1': { ga: '5/0/1' }, '1.1.2': { 'inputs.0': '5/0/1', output: '1/0/1' }, '1.1.3': { 'chans.0.ga.switch': '1/0/1', 'chans.0.ga.status': '1/1/1' } },
      assoc: { '1.1.3#Sortie A1': 'LUM_Atelier_1' }, devAssoc: { '1.1.1': 'DET_Atelier' },
      tests: [
        { label: 'Présence : la lampe s\'allume', action: { type: 'sensorval', pa: '1.1.1', value: 1 }, wait: 2, expect: { chan: '1.1.3#Sortie A1', prop: 'on', value: 1 } },
        { label: 'Après 60 s : extinction automatique', action: { type: 'none' }, wait: 62, expect: { chan: '1.1.3#Sortie A1', prop: 'on', value: 0 } },
      ],
    },
  ];
  function planText(sc) {
    return sc.gas.map(([a, n, d]) => `${a}  ${n}  (DPT ${d})`).join('\n');
  }
  function setPath(obj, path, val) {
    const ks = path.split('.'); let o = obj;
    ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
    o[ks[ks.length - 1]] = val;
  }
  function build(sc, withSolution) {
    const gas = {};
    sc.gas.forEach(([addr, name, dpt, path]) => { gas[addr] = { addr, name, dpt, path, desc: '' }; });
    const devices = sc.devices.map(d => {
      const cfg = JSON.parse(JSON.stringify(d.cfg));
      if (withSolution) for (const [k, v] of Object.entries(sc.solution[d.pa] || {})) setPath(cfg, k, v);
      return { id: d.pa, pa: d.pa, name: d.name, product: 'Appareil d\'exercice', manufacturer: 'Simulateur', hardware: '', objects: [], params: [], src: 'sim', cfg };
    });
    return { meta: { name: sc.title, ets: 'Exercice du simulateur', tool: '' }, gas, ranges: [], devices, rooms: [] };
  }
  return { LIB, build, planText };
})();

/* ===================================================================
   Catalogue d'actionneurs KNX courants (Zennio, Legrand)
   Largeurs et nombres de sorties relevés dans les documentations
   techniques des fabricants (Zennio) et le catalogue Legrand 2022-2023.
   outs = nombre de sorties, mods = largeur en modules DIN de 17,5 mm,
   type : 'multi' (commutation ou volets, 2 sorties par volet),
          'switch' (commutation seule), 'dimmer' (variation)
   =================================================================== */
const KnxCatalog = (() => {
  const LIST = [
    // ---- Zennio
    { brand: 'Zennio', ref: 'ZIO-MN20', name: 'MINiBOX 20', type: 'multi', outs: 2, mods: 2, rx: /minibox\s*20|ZIO-?MN20/i },
    { brand: 'Zennio', ref: 'ZIO-MN40', name: 'MINiBOX QUATRO', type: 'multi', outs: 4, mods: 2, rx: /minibox\s*(quatro|40|45)|ZIO-?MN4/i },
    { brand: 'Zennio', ref: 'ZN1IO-MB8', name: 'MAXinBOX 8', type: 'multi', outs: 8, mods: 5, note: '4,5 unités DIN', rx: /maxinbox\s*8\b|MB8\b/i },
    { brand: 'Zennio', ref: 'ZIOMB12', name: 'MAXinBOX 12', type: 'multi', outs: 12, mods: 6, rx: /maxinbox\s*12|ZIOMB12/i },
    { brand: 'Zennio', ref: 'ZIOMB16V3', name: 'MAXinBOX 16 v3', type: 'multi', outs: 16, mods: 8, rx: /maxinbox\s*16|MB16/i },
    { brand: 'Zennio', ref: 'ZIOMB24V2', name: 'MAXinBOX 24 v2', type: 'multi', outs: 24, mods: 12, rx: /maxinbox\s*24|MB24/i },
    { brand: 'Zennio', ref: 'ZDIDBDX1', name: 'DIMinBOX DX1', type: 'dimmer', outs: 1, mods: 2, rx: /diminbox\s*dx1|DBDX1/i },
    { brand: 'Zennio', ref: 'ZDI-DBDX2', name: 'DIMinBOX DX2', type: 'dimmer', outs: 2, mods: 5, note: '4,5 unités DIN', rx: /diminbox\s*dx2|DBDX2/i },
    { brand: 'Zennio', ref: 'ZDIDBDX4', name: 'DIMinBOX DX4', type: 'dimmer', outs: 4, mods: 8, rx: /diminbox\s*dx4|DBDX4/i },
    // ---- Zennio : écrans tactiles
    { brand: 'Zennio', ref: 'ZVI-Z41LITE', name: 'Z41 Lite', type: 'visu', outs: 0, mods: 0, note: 'écran tactile capacitif couleur 4,1"', rx: /z41\s*lite/i },
    { brand: 'Zennio', ref: 'ZVI-Z41PRO', name: 'Z41 Pro', type: 'visu', outs: 0, mods: 0, note: 'écran tactile capacitif couleur 4,1", connexion IP', rx: /z41\s*pro/i },
    { brand: 'Zennio', ref: 'ZVI-Z41COM', name: 'Z41 COM', type: 'visu', outs: 0, mods: 0, note: 'écran tactile 4,1", IP et appels VoIP', rx: /z41\s*com/i },
    // ---- Legrand
    { brand: 'Legrand', ref: '0 026 80', name: 'Contrôleur ON/OFF 4 sorties 16 A', type: 'switch', outs: 4, mods: 4, rx: /\b0?02680\b|0 026 80/ },
    { brand: 'Legrand', ref: '0 026 72', name: 'Contrôleur multi-applications 8 sorties 16 A', type: 'multi', outs: 8, mods: 6, rx: /\b0?02672\b|0 026 72/ },
    { brand: 'Legrand', ref: '0 026 73', name: 'Contrôleur multi-applications 8 sorties + 8 entrées', type: 'multi', outs: 8, mods: 6, rx: /\b0?02673\b|0 026 73/ },
    { brand: 'Legrand', ref: '0 026 74', name: 'Contrôleur multi-applications 12 sorties 16 A', type: 'multi', outs: 12, mods: 6, rx: /\b0?02674\b|0 026 74/ },
    { brand: 'Legrand', ref: '0 026 76', name: 'Contrôleur multi-applications 16 sorties 16 A', type: 'multi', outs: 16, mods: 10, rx: /\b0?02676\b|0 026 76/ },
    { brand: 'Legrand', ref: '0 026 78', name: 'Contrôleur multi-applications 20 sorties 16 A', type: 'multi', outs: 20, mods: 10, rx: /\b0?02678\b|0 026 78/ },
    { brand: 'Legrand', ref: '0 026 54', name: 'Variateur universel 2 sorties 2 x 300 W', type: 'dimmer', outs: 2, mods: 4, rx: /\b0?02654\b|0 026 54|RLCX/i },
    { brand: 'Legrand', ref: '0 026 86', name: 'Variateur 2 sorties 2 x 500 VA', type: 'dimmer', outs: 2, mods: 8, rx: /\b0?02686\b|0 026 86/ },
    { brand: 'Legrand', ref: '0 026 87', name: 'Variateur 4 sorties', type: 'dimmer', outs: 4, mods: 12, rx: /\b0?02687\b|0 026 87/ },
    // ---- Hager (gamme tebis KNX)
    { brand: 'Hager', ref: 'TXA204C', name: 'Module 4 sorties 16 A', type: 'switch', outs: 4, mods: 4, rx: /TXA\s?204/i },
    { brand: 'Hager', ref: 'TXA206A', name: 'Module 6 sorties 4 A', type: 'switch', outs: 6, mods: 4, rx: /TXA\s?206/i },
    { brand: 'Hager', ref: 'TXA207C', name: 'Module 10 sorties 16 A', type: 'switch', outs: 10, mods: 6, rx: /TXA\s?207/i },
    { brand: 'Hager', ref: 'TXA223', name: 'Module 4 sorties volets roulants', type: 'shutters', outs: 4, mods: 4, rx: /TXA\s?223/i },
    { brand: 'Hager', ref: 'TXA224', name: 'Module 4 sorties stores', type: 'shutters', bso: true, outs: 4, mods: 4, rx: /TXA\s?224/i },
    { brand: 'Hager', ref: 'TXA624C', name: 'Actionneur 4 volets / stores 6 A', type: 'shutters', outs: 4, mods: 4, rx: /TXA\s?624/i }, // AJOUT CFA
    // ---- Schneider Electric (SpaceLogic KNX, ex-Merten)
    { brand: 'Schneider', ref: 'MTN647593', name: 'Actionneur REG-K/4x230/16 à commande manuelle', type: 'switch', outs: 4, mods: 4, rx: /MTN6475|REG-K\/4x230\/16/i },
    { brand: 'Schneider', ref: 'MTN649212', name: 'Actionneur REG-K/12x230/10 à commande manuelle', type: 'switch', outs: 12, mods: 6, rx: /MTN649212|REG-K\/12x230\/10/i },
    // ---- MDT technologies
    { brand: 'MDT', ref: 'AKS-0216.03', name: 'Actionneur de commutation 2 voies', type: 'switch', outs: 2, mods: 2, rx: /AKS-?0216/i },
    { brand: 'MDT', ref: 'AKS-0416.03', name: 'Actionneur de commutation 4 voies', type: 'switch', outs: 4, mods: 4, rx: /AKS-?0416/i },
    { brand: 'MDT', ref: 'AKS-0816.03', name: 'Actionneur de commutation 8 voies', type: 'switch', outs: 8, mods: 6, rx: /AKS-?0816/i },
    { brand: 'MDT', ref: 'AKS-1216.03', name: 'Actionneur de commutation 12 voies', type: 'switch', outs: 12, mods: 8, rx: /AKS-?1216/i },
    { brand: 'MDT', ref: 'AKS-1616.03', name: 'Actionneur de commutation 16 voies', type: 'switch', outs: 16, mods: 8, rx: /AKS-?1616/i },
    { brand: 'MDT', ref: 'AKS-2016.03', name: 'Actionneur de commutation 20 voies', type: 'switch', outs: 20, mods: 12, rx: /AKS-?2016/i },
    { brand: 'MDT', ref: 'AKS-2416.03', name: 'Actionneur de commutation 24 voies', type: 'switch', outs: 24, mods: 12, rx: /AKS-?2416/i },
    // ---- Theben (gamme MIX2)
    { brand: 'Theben', ref: '4930223', name: 'RMG 4 U KNX', type: 'switch', outs: 4, mods: 4, rx: /RMG\s?4\s?U|4930223/i },
    { brand: 'Theben', ref: '4930220', name: 'RMG 8 S KNX', type: 'switch', outs: 8, mods: 4, rx: /RMG\s?8\s?S|4930220/i },
    { brand: 'Theben', ref: '4930200', name: 'RMG 8 T KNX (8 sorties ou 4 volets)', type: 'multi', outs: 8, mods: 4, rx: /RMG\s?8\s?T|4930200/i },
    { brand: 'Theben', ref: '4930250', name: 'JMG 4 T KNX (4 volets)', type: 'shutters', outs: 4, mods: 4, note: 'largeur relevée sur le JM 4 T de la même gamme', rx: /JMG\s?4\s?T|4930250/i },
  ];
  function find(dev) {
    const t = `${dev.order || ''} ${dev.product || ''} ${dev.hardware || ''} ${dev.name || ''} ${(dev.cfg && dev.cfg.catRef) || ''}`;
    return LIST.find(p => (dev.cfg && dev.cfg.catRef === p.ref) || p.rx.test(t)) || null;
  }
  return { LIST, find };
})();

/* ===================================================================
   Cabine générée à partir du projet : luminaires, volets, BSO,
   chauffage, plaques de commande, tableau et capteurs.
   Repère three.js : x = largeur (gauche → droite), y = hauteur,
   z = profondeur (0 = face ouverte, -D = mur du fond).
   =================================================================== */
const AutoCabin = (() => {
  const H = 2.5, EP = 0.1, F = EP / 2;
  const RX = {
    chauffage: /(chauff|convect|radiat|plancher|s[eè]che|clim|vmc|thermo)/i,
    charge: /(porte|portail|garage|g[aâ]che|prise|ballon|cumulus|pompe|arrosage|impulsion|sonnette|alarme)/i,
    detect: /(d[ée]tect|pr[ée]sence|mouvement|pir\b|motion)/i,
    meteo: /(m[ée]t[ée]o|wetter|weather|station|an[ée]mom|emx|whx)/i,
    thermostat: /(thermostat|sonde|temp[ée]rature)/i,
    alim: /(alim|power supply|640|320 ?ma|ps hw)/i,
    ip: /(ip|routeur|router|interface|usb|coupleur|coupler)/i,
  };
  const san = s => String(s).replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
  function mat(color, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...extra }); }

  function build(project, rt, prev = {}) {
    const root = new THREE.Group(); root.name = 'CABINE';
    const assoc = {}, devAssoc = {}, plates = [];
    const box = (name, x0, y0, z0, x1, y1, z1, color, ud = {}, parent = null) => {
      const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
      const m = new THREE.Mesh(g, typeof color === 'object' ? color : mat(color));
      m.name = name; m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      Object.assign(m.userData, ud);
      if (parent) { m.position.sub(parent.position); parent.add(m); } else root.add(m);
      return m;
    };
    const cyl = (name, x, y0, y1, z, r, color, ud = {}, parent = null) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 28), typeof color === 'object' ? color : mat(color));
      m.name = name; m.position.set(x, (y0 + y1) / 2, z); Object.assign(m.userData, ud);
      if (parent) { m.position.sub(parent.position); parent.add(m); } else root.add(m);
      return m;
    };

    // ---------- inventaire du projet
    const lights = [], volets = [], heaters = [], charges = [], modules = [], platesSrc = [], detectors = [], stations = [], sondes = [];
    const gaNames = ch => ch.objs.flatMap(o => o.links).map(g => (project.gas[g] || {}).name || '').join(' ');
    const chanNum = (ch, i) => { const m = String(ch.label).match(/(\d+)\s*$/); return m ? +m[1] : i + 1; };
    for (const rd of rt.devices) {
      const d = rd.dev; const txt = `${d.name} ${d.product} ${d.hardware} ${d.app || ''}`;
      if (rd.kind === 'actionneur') {
        const nCh = rd.chans.length; let maxNum = 0;
        rd.chans.forEach((ch, i) => {
          maxNum = Math.max(maxNum, chanNum(ch, i));
          const t = `${ch.label} ${gaNames(ch)}`;
          const item = { ch, id: `${san(rd.pa)}_${chanNum(ch, i)}`, label: `${ch.label}` };
          if (ch.kind === 'shutter' || ch.kind === 'bso') volets.push(item);
          else if (ch.kind === 'dimmer') lights.push({ ...item, dim: true });
          else if (RX.chauffage.test(t)) heaters.push(item);
          else if (RX.charge.test(t)) charges.push(item);
          else lights.push(item);
        });
        const cat = typeof KnxCatalog !== 'undefined' ? KnxCatalog.find(d) : null;
        const voies = cat ? (cat.type === 'shutters' ? cat.outs * 2 : cat.outs) : Math.max(nCh, maxNum, 1);
        const mods = cat ? cat.mods : Math.max(4, Math.min(12, Math.ceil(voies / 2) * 2));
        modules.push({ rd, mods, voies: Math.min(voies, 24), kind: (cat ? cat.type === 'dimmer' : rd.chans.some(c => c.kind === 'dimmer')) ? 'var' : 'act' });
      } else if (rd.kind === 'infra') {
        const isAlim = RX.alim.test(txt);
        modules.push({ rd, mods: isAlim ? 4 : 2, voies: 0, kind: isAlim ? 'alim' : 'ip' });
      } else if (rd.kind === 'capteur') {
        const c = d.cfg || {};
        if (c.sensor === 'presence') detectors.push(rd);
        else if (c.sensor === 'temp_int' || c.sensor === 'co2') sondes.push(rd);
        else if (c.sensor === 'window') { /* pas de fenêtre dans la cabine */ }
        else stations.push(rd);
      } else if (rd.kind === 'bouton' || rd.kind === 'visu') {
        if (!rd.senders.length && !rd.indicators.length) continue;
        if (RX.detect.test(txt)) detectors.push(rd);
        else if (RX.meteo.test(txt)) stations.push(rd);
        else if (RX.thermostat.test(txt) && rd.kind !== 'visu') sondes.push(rd);
        else platesSrc.push(rd);
      }
    }

    // ---------- dimensions : on agrandit la cabine jusqu'à ce que tout tienne
    const plateW = 0.30, voletW = 0.9, gap = 0.25, heatW = 0.8;
    const modTotal = modules.reduce((a, m) => a + m.mods, 0);
    const perRow = modTotal > 52 ? 18 : 13;
    const rows = Math.max(1, Math.ceil(modTotal / perRow) + 1);
    const TW = perRow * 0.0175 + 0.09, TH = rows * 0.15 + 0.06;
    let W = 2.4, D = 1.8;
    const lightSlots = (w, d) => (Math.floor((w - 0.7) / 0.6) + 1) * (Math.floor((d - 0.7) / 0.6) + 1);
    for (let k = 0; k < 40; k++) {
      const per = 2 * (D - 0.3) + (W - 0.3) - (TW + 0.3);
      const okL = lightSlots(W, D) >= lights.length + Math.min(detectors.length, 2);
      const okP = per >= platesSrc.length * plateW + sondes.length * 0.15;
      const okV = per >= volets.length * (voletW + gap);
      const okH = 2 * (D - 0.3) + (W - 0.3) >= heaters.length * (heatW + gap) + charges.length * 0.3;
      if (okL && okP && okV && okH) break;
      W = +(W + 0.6).toFixed(2); D = +(D + 0.4).toFixed(2);
    }

    // ---------- enveloppe
    const cMur = 0xd8d6cf, cSol = 0x8c7a66;
    box('SOL', -F, -0.05, 0.3, W + F, 0, -D - F, cSol, { knx_type: 'structure' });
    box('PLAFOND', -F, H, 0, W + F, H + 0.05, -D - F, 0xf1f1f1, { knx_type: 'structure' });
    box('MUR_Gauche', -F, 0, 0, F, H, -D - F, cMur, { knx_type: 'structure' });
    box('MUR_Fond', -F, 0, -D + F, W + F, H, -D - F, cMur, { knx_type: 'structure' });
    box('MUR_Droit', W - F, 0, 0, W + F, H, -D - F, cMur, { knx_type: 'structure' });
    const piece = new THREE.Object3D(); piece.name = 'PIECE_Atelier'; piece.position.set(W / 2, 0, -D / 2);
    Object.assign(piece.userData, { knx_type: 'piece', piece: 'Atelier' }); root.add(piece);

    // ---------- pistes le long des murs (abscisse curviligne)
    const tabX0 = 0.3, tabX1 = tabX0 + TW;
    const segs = band => {
      const left = { wall: 'gauche', a0: 0.25, a1: D - 0.25, len: D };
      const right = { wall: 'droit', a0: 0.25, a1: D - 0.25, len: D };
      const backA = { wall: 'fond', a0: 0.25, a1: W - 0.25, len: W };
      const backs = band === 'low' ? [backA] : [{ ...backA, a0: tabX1 + 0.2 }].filter(s => s.a1 - s.a0 > 0.3);
      if (band === 'up') return [right, ...backs, left];
      if (band === 'mid') return [left, ...backs, right];
      return [right, left, ...backs];
    };
    function allocator(band) {
      const list = segs(band); let i = 0, cur = list[0] ? list[0].a0 : 0;
      return (w, g) => {
        while (i < list.length) {
          const s = list[i];
          if (cur + w <= s.a1) { const c = cur + w / 2; cur += w + g; return { wall: s.wall, a: c, len: s.len }; }
          i++; cur = list[i] ? list[i].a0 : 0;
        }
        return null;
      };
    }
    // position monde d'un point sur une face de mur (a = abscisse le long du mur, y = hauteur, off = décalage vers l'intérieur)
    function onWall(wall, a, y, off) {
      if (wall === 'gauche') return { x: F + off, y, z: -a, axis: 'z' };
      if (wall === 'droit') return { x: W - F - off, y, z: -a, axis: 'z' };
      return { x: a, y, z: -D + F + off, axis: 'x' };
    }
    const wallBox = (name, wall, a, w, y0, y1, off0, off1, color, ud = {}, parent = null) => {
      const p0 = onWall(wall, a, 0, off0), p1 = onWall(wall, a, 0, off1);
      if (p0.axis === 'z') return box(name, p0.x, y0, -(a - w / 2), p1.x, y1, -(a + w / 2), color, ud, parent);
      return box(name, a - w / 2, y0, p0.z, a + w / 2, y1, p1.z, color, ud, parent);
    };

    // ---------- tableau électrique
    const tabY0 = Math.max(0.55, 1.85 - TH), tabY1 = tabY0 + TH;
    const zF = -D + F;
    const T = 'TAB_Cabine';
    box(T, tabX0, tabY0, zF, tabX1, tabY1, zF + 0.008, 0xf2f2f0, { knx_type: 'tableau', piece: 'Atelier', info: `Tableau ${rows} rangées x ${perRow} modules` });
    [['G', tabX0, tabX0 + 0.012, tabY0, tabY1], ['D', tabX1 - 0.012, tabX1, tabY0, tabY1]].forEach(([n, a, b, c, e]) => box(`${T}_COFFRET_${n}`, a, c, zF, b, e, zF + 0.11, 0xf2f2f0, { knx_type: 'tableau' }));
    [['H', tabY1 - 0.012, tabY1], ['B', tabY0, tabY0 + 0.012]].forEach(([n, c, e]) => box(`${T}_COFFRET_${n}`, tabX0, c, zF, tabX1, e, zF + 0.11, 0xf2f2f0, { knx_type: 'tableau' }));
    const P = 0.0175, rail0 = tabX0 + 0.045;
    const rowY = r => tabY1 - 0.03 - (r + 0.5) * 0.15;
    const zr = zF + 0.022, zc = zr + 0.045, zn = zr + 0.064;
    const cKnx = 0xcfd0cf, cFace = 0xb7b9b9, cBlanc = 0xf5f5f3;
    function din(name, r, slot, n, kind, info, ud = {}, voies = 0) {
      const y = rowY(r), xa = rail0 + slot * P + 0.0004, xb = rail0 + (slot + n) * P - 0.0004, xm = (xa + xb) / 2;
      if (kind === 'obt') return box(name, xa, y - 0.0225, zc + 0.004, xb, y + 0.0225, zc + 0.007, 0xe4e4e2, { knx_type: 'tableau', info: 'Obturateur' });
      const knx = ['alim', 'act', 'var', 'ip'].includes(kind);
      const body = box(name, xa, y - 0.044, zr, xb, y + 0.044, zc, knx ? cKnx : cBlanc, { knx_type: knx && ud.knx_id ? 'module_knx' : 'tableau', info, ...ud });
      box(`${name}_NEZ`, xa + 0.0005, y - 0.0225, zc, xb - 0.0005, y + 0.0225, zn, knx ? cFace : cBlanc, {}, body);
      for (let k = 0; k < n; k++) { const xk = xa + (k + 0.5) * P; [y + 0.036, y - 0.036].forEach((yy, j) => box(`${name}_BORNE_${k}_${j}`, xk - 0.004, yy - 0.003, zc, xk + 0.004, yy + 0.003, zc + 0.001, 0x4c4d50, {}, body)); }
      if (kind === 'disj' || kind === 'diff') {
        const xl = kind === 'disj' ? xm : xa + P / 2;
        box(`${name}_MANETTE`, xl - 0.0035, y + 0.002, zn, xl + 0.0035, y + 0.017, zn + 0.012, 0x2a2b2e, {}, body);
        box(`${name}_ETIQ`, xa + 0.002, y - 0.019, zn, xb - 0.002, y - 0.012, zn + 0.0005, 0x336bbf, {}, body);
        if (kind === 'diff') box(`${name}_TEST`, xa + 1.5 * P - 0.003, y - 0.006, zn, xa + 1.5 * P + 0.003, y, zn + 0.004, 0xf2b31a, {}, body);
      }
      if (knx) {
        box(`${name}_BUS_R`, xa + 0.003, y + 0.024, zc, xa + 0.008, y + 0.031, zc + 0.006, 0xcc1a1a, {}, body);
        box(`${name}_BUS_N`, xa + 0.009, y + 0.024, zc, xa + 0.014, y + 0.031, zc + 0.006, 0x141414, {}, body);
        box(`${name}_TOUCHE_PROG`, xb - 0.012, y + 0.012, zn, xb - 0.006, y + 0.018, zn + 0.002, 0x5a5b5e, {}, body);
        box(`${name}_PROG`, xb - 0.0045, y + 0.013, zn, xb - 0.0015, y + 0.017, zn + 0.002, 0x591414, {}, body);
      }
      if (kind === 'alim') box(`${name}_RUN`, xa + 0.006, y + 0.002, zn, xa + 0.010, y + 0.006, zn + 0.002, 0x144d1a, {}, body);
      if (kind === 'ip') box(`${name}_RJ45`, xm - 0.007, y - 0.016, zn, xm + 0.007, y - 0.004, zn + 0.001, 0x1f1f21, {}, body);
      if (kind === 'act' || kind === 'var') {
        const pv = (xb - xa - 0.006) / Math.max(voies, 1);
        for (let v = 0; v < voies; v++) {
          const xv = xa + 0.003 + (v + 0.5) * pv, s = Math.min(0.002, pv / 3);
          box(`${name}_LED_${v + 1}`, xv - s, y, zn, xv + s, y + 0.004, zn + 0.002, 0x4d4714, {}, body);
          box(`${name}_MANU_${v + 1}`, xv - s * 1.6, y - 0.012, zn, xv + s * 1.6, y - 0.005, zn + 0.003, 0x5a5b5e, {}, body);
        }
      }
      return body;
    }
    for (let r = 0; r < rows; r++) box(`${T}_RAIL_${r + 1}`, rail0 - 0.01, rowY(r) - 0.0175, zr - 0.0075, rail0 + perRow * P + 0.01, rowY(r) + 0.0175, zr, 0x9fa1a5, { knx_type: 'tableau' });
    let r = 0, slot = 0;
    const order = modules.slice().sort((a, b) => ['alim', 'ip', 'act', 'var'].indexOf(a.kind) - ['alim', 'ip', 'act', 'var'].indexOf(b.kind));
    for (const m of order) {
      const n = Math.min(m.mods, perRow);
      if (slot + n > perRow) { for (; slot < perRow; slot++) din(`${T}_OBT_${r}_${slot}`, r, slot, 1, 'obt'); r++; slot = 0; }
      if (r >= rows - 1) break;
      const name = `MOD_${san(m.rd.pa)}`;
      din(name, r, slot, n, m.kind, `${m.rd.dev.product || m.rd.dev.name || 'Appareil KNX'} (${m.rd.pa})`, { knx_id: name }, m.voies);
      devAssoc[m.rd.pa] = name; slot += n;
    }
    for (; slot < perRow; slot++) din(`${T}_OBT_${r}_${slot}`, r, slot, 1, 'obt');
    for (r = r + 1; r < rows - 1; r++) for (let k = 0; k < perRow; k++) din(`${T}_OBT_${r}_${k}`, r, k, 1, 'obt');
    // rangée de protection
    const pr = rows - 1, circuits = Math.min(perRow - 2, Math.max(3, Math.ceil((lights.length + heaters.length + volets.length) / 4)));
    din(`${T}_ID`, pr, 0, 2, 'diff', 'Interrupteur différentiel 40 A 30 mA type A');
    for (let k = 0; k < circuits; k++) din(`${T}_DJ_${k + 1}`, pr, 2 + k, 1, 'disj', `Disjoncteur 1P+N – circuit ${k + 1}`);
    for (let k = 2 + circuits; k < perRow; k++) din(`${T}_OBT_P_${k}`, pr, k, 1, 'obt');

    // ---------- luminaires au plafond
    const cols = Math.max(1, Math.floor((W - 0.7) / 0.6) + 1), rws = Math.max(1, Math.floor((D - 0.7) / 0.6) + 1);
    let spots = [];
    const cx = W / 2, cz = -D / 2;
    if (lights.length <= 5 && W >= 1.9 && D >= 1.6) {
      const cross = [[0, 0], [-0.6, 0], [0.6, 0], [0, -0.6], [0, 0.6]];
      spots = cross.slice(0, lights.length).map(([dx, dz]) => [cx + dx, cz + dz]);
    } else {
      const n = lights.length; const c = Math.min(cols, Math.ceil(Math.sqrt(n * W / D)) || 1); const rr = Math.ceil(n / c);
      for (let i = 0; i < n; i++) { const ix = i % c, iz = Math.floor(i / c); spots.push([(ix + 0.5) * W / c, -(iz + 0.5) * D / Math.max(rr, 1)]); }
    }
    const varFirst = lights.slice().sort((a, b) => (b.dim ? 1 : 0) - (a.dim ? 1 : 0));
    varFirst.forEach((L, i) => {
      const [x, z] = spots[i]; const name = `${L.dim ? 'VAR' : 'LUM'}_${L.id}`;
      const ud = { knx_type: L.dim ? 'eclairage_variation' : 'eclairage_tor', knx_id: name, piece: 'Atelier', info: L.label };
      if (L.dim) box(name, x - 0.15, H - 0.03, z - 0.15, x + 0.15, H, z + 0.15, 0xfff0d0, ud);
      else { const s = cyl(name, x, H - 0.012, H, z, 0.04, 0xfff0d0, ud); cyl(`${name}_COLLERETTE`, x, H - 0.004, H, z, 0.055, 0xebebeb, {}, s); }
      assoc[L.ch.uid] = name;
    });
    detectors.forEach((rd, i) => {
      const corners = [[0.35, -0.35], [W - 0.35, -0.35], [0.35, -D + 0.35], [W - 0.35, -D + 0.35]];
      const [x, z] = corners[i % 4]; const name = `DET_${san(rd.pa)}`;
      cyl(name, x, H - 0.04, H, z + (i >= 4 ? 0.15 : 0), 0.05, 0xfafafa, { knx_type: 'detecteur_presence', piece: 'Atelier', knx_id: name });
      devAssoc[rd.pa] = name;
    });

    // ---------- volets et BSO (bande haute)
    const allocUp = allocator('up');
    for (const V of volets) {
      const spot = allocUp(voletW, gap); if (!spot) break;
      const isBso = V.ch.kind === 'bso'; const id = `${isBso ? 'BSO' : 'VR'}_${V.id}`;
      const yTop = 2.15, yBot = 1.35, w = voletW - 0.1;
      wallBox(`${id}_COFFRE`, spot.wall, spot.a, voletW, yTop, yTop + 0.18, 0, 0.17, 0x7a7d82, { knx_type: 'structure' });
      if (!isBso) {
        const p = onWall(spot.wall, spot.a, yTop, 0.085);
        const g = p.axis === 'z' ? new THREE.BoxGeometry(0.02, yTop - yBot, w) : new THREE.BoxGeometry(w, yTop - yBot, 0.02);
        g.translate(0, -(yTop - yBot) / 2, 0);
        const m = new THREE.Mesh(g, mat(0x777a80)); m.name = `${id}_TABLIER`; m.position.set(p.x, yTop, p.z);
        Object.assign(m.userData, { knx_type: 'volet_roulant', knx_id: id, piece: 'Atelier', info: V.label }); root.add(m);
      } else {
        const p = onWall(spot.wall, spot.a, yTop, 0.11);
        const grp = new THREE.Object3D(); grp.name = id; grp.position.set(p.x, yTop, p.z);
        Object.assign(grp.userData, { knx_type: 'bso', knx_id: id, piece: 'Atelier', info: V.label }); root.add(grp);
        const n = Math.floor((yTop - yBot) / 0.08);
        for (let i = 0; i < n; i++) {
          const g = p.axis === 'z' ? new THREE.BoxGeometry(0.08, 0.006, w) : new THREE.BoxGeometry(w, 0.006, 0.08);
          const l = new THREE.Mesh(g, mat(0xb4b7ba)); l.name = `${id}_LAM_${String(i + 1).padStart(2, '0')}`; l.position.set(0, -(i + 0.5) * 0.08, 0);
          l.userData.knx_type = 'bso_lamelle'; grp.add(l);
        }
      }
      assoc[V.ch.uid] = id;
    }

    // ---------- chauffage et autres charges (bande basse)
    const allocLow = allocator('low');
    for (const C of heaters) {
      const spot = allocLow(heatW, gap); if (!spot) break;
      const name = `CHA_${C.id}`;
      wallBox(name, spot.wall, spot.a, heatW, 0.15, 0.65, 0.05, 0.13, 0xf7f7f7, { knx_type: 'chauffage', knx_id: name, piece: 'Atelier', info: C.label });
      assoc[C.ch.uid] = name;
    }
    for (const C of charges) {
      const spot = allocLow(0.12, 0.18); if (!spot) break;
      const name = `CHG_${C.id}`;
      wallBox(name, spot.wall, spot.a, 0.08, 0.3, 0.38, 0, 0.04, 0xf4f4f4, { knx_type: 'charge', knx_id: name, piece: 'Atelier', info: C.label });
      assoc[C.ch.uid] = name;
    }

    // ---------- plaques de commande (bande médiane) et sondes
    const allocMid = allocator('mid'); const m = 0.15;
    const style = rd => {
      const t = `${rd.dev.manufacturer} ${rd.dev.product} ${rd.dev.hardware}`;
      if (rd.kind === 'visu') return 'ecran';
      if (/zennio/i.test(t)) return 'verre';
      if (/legrand/i.test(t)) return /c[eé]liane/i.test(t) ? 'titane' : 'mosaic';
      if (/schneider|merten/i.test(t)) return 'anthracite';
      return 'blanc';
    };
    const COL = { blanc: [0xf6f6f4, 0xfcfcfa], mosaic: [0xf6f6f4, 0xfdfdfb], titane: [0x939397, 0xfcfcfa], verre: [0x0d0f12, 0x1b1d22], anthracite: [0x3a3c40, 0x55575c], ecran: [0x111317, 0x16324d] };
    for (const rd of platesSrc) {
      const spot = allocMid(plateW, 0.02) || { wall: 'gauche', a: 0.4, len: D };
      const name = `BP_${san(rd.pa)}`; const st = style(rd); const [cp, ck] = COL[st];
      const nk = rd.kind === 'visu' ? 0 : Math.min(8, Math.max(1, rd.senders.length));
      const pw = st === 'ecran' ? 0.13 : 0.086, ph = st === 'ecran' ? 0.09 : (nk > 4 ? 0.12 : 0.086);
      const plate = box(name, -0.0045, -ph / 2, -pw / 2, 0.0045, ph / 2, pw / 2, cp, { knx_type: 'bouton_poussoir', knx_id: name, piece: 'Atelier', info: `${rd.dev.product || rd.dev.name} (${rd.pa})` });
      if (st === 'ecran') box(`${name}_DALLE`, 0.0045, -0.035, -0.055, 0.0055, 0.035, 0.055, ck, {}, plate);
      const colsK = nk <= 1 ? 1 : 2, rowsK = Math.ceil(nk / colsK);
      const iw = pw - 0.014, ih = ph - 0.014, kw = iw / colsK, kh = ih / rowsK, ep = st === 'verre' ? 0.0008 : 0.005;
      for (let i = 0; i < nk; i++) {
        const c = i % colsK, rr = Math.floor(i / colsK);
        const zc0 = -iw / 2 + c * kw, yc0 = ih / 2 - (rr + 1) * kh;
        box(`${name}_KEY_${i + 1}`, 0.0045, yc0 + 0.0012, -(zc0 + 0.0012), 0.0045 + ep, yc0 + kh - 0.0012, -(zc0 + kw - 0.0012), ck, {}, plate);
        const ly = yc0 + kh - 0.006, lz = -(zc0 + kw - 0.006);
        box(`${name}_LED_${i + 1}`, 0.0045 + ep, ly - 0.0018, lz - 0.0018, 0.005 + ep, ly + 0.0018, lz + 0.0018, 0x4d3f1a, {}, plate);
      }
      plate.position.set(0, 0, 0);
      plate.userData.def = { wall: spot.wall, pos: Math.max(0, Math.min(1, (spot.a - m) / (spot.len - 2 * m))), z: 1.1 };
      devAssoc[rd.pa] = name;
      plates.push({ n: name, label: `${rd.pa} · ${rd.dev.name || rd.dev.product}`, short: `plaque ${rd.pa}` });
    }
    for (const rd of sondes) {
      const spot = allocMid(0.15, 0.05) || { wall: 'gauche', a: 0.6, len: D };
      const name = `CAP_TEMP_${san(rd.pa)}`;
      wallBox(name, spot.wall, spot.a, 0.08, 1.46, 1.54, 0, 0.025, 0x2f6fb3, { knx_type: 'capteur_temperature', knx_id: name, piece: 'Atelier' });
      devAssoc[rd.pa] = name;
    }
    stations.forEach((rd, i) => {
      const name = `CAP_METEO_${san(rd.pa)}`; const x = W - 0.3 - i * 0.3;
      box(name, x - 0.1, 2.2, -D - F - 0.12, x + 0.1, 2.35, -D - F, 0x2f6fb3, { knx_type: 'station_meteo', knx_id: name, piece: 'Exterieur' });
      devAssoc[rd.pa] = name;
    });

    root.userData.dims = { W, D, H };
    root.userData.counts = { lumieres: lights.length, volets: volets.length, chauffages: heaters.length, autres: charges.length, plaques: platesSrc.length, modules: modules.length };
    void prev;
    return { root, assoc, devAssoc, plates, dims: { W, D } };
  }
  return { build };
})();

/* ===================================================================
   Simulateur KNX — interface, scène 3D, boucle de simulation
   =================================================================== */
(() => {
  const D = window.__DATA;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const E = Engine;
  const STORE = 'knxsim:v1';
  const TYPES3D = {
    charge: 'Charge commandée (prise, portail…)', eclairage_tor: 'Éclairage TOR', eclairage_variation: 'Éclairage variation', volet_roulant: 'Volet roulant', bso: 'BSO',
    chauffage: 'Chauffage', porte_garage: 'Porte de garage', bouton_poussoir: 'Bouton-poussoir', bouton_scenario: 'Bouton scénario',
    capteur_temperature: 'Sonde de température', tableau: 'Tableau électrique', module_knx: 'Module KNX du tableau', capteur_luminosite: 'Capteur de luminosité', station_meteo: 'Station météo', detecteur_presence: 'Détecteur de présence',
  };
  const KIND_LABEL = { actionneur: 'Actionneur', bouton: 'Bouton / entrée', visu: 'Écran / visu', capteur: 'Capteur simulé', logique: 'Bloc logique', infra: 'Infrastructure', autre: 'Autre' };
  const CHAN_LABEL = { switch: 'Commutation', dimmer: 'Variation', shutter: 'Volet', bso: 'BSO' };
  const LOAD_COMPAT = { switch: ['eclairage_tor', 'eclairage_variation', 'chauffage', 'porte_garage', 'charge'], dimmer: ['eclairage_variation', 'eclairage_tor'], shutter: ['volet_roulant', 'bso', 'porte_garage'], bso: ['bso', 'volet_roulant'] };
  const FAULT_TYPES = {
    device_off: 'Appareil sans alimentation bus (bus coupé)',
    device_dead: 'Appareil défectueux (bus présent, ne répond plus)',
    unprogrammed: 'Appareil non programmé (programme effacé)',
    link_cut: 'Adresse de groupe déliée d\'un objet',
    flag_off: 'Flag désactivé sur un objet',
    load_hs: 'Charge défectueuse (lampe HS, moteur bloqué)',
    mode_change: 'Bouton mal paramétré',
  };

  // ---------------------------------------------------------------- état
  let S; // état persistant
  const sim = new E.Sim();
  const env = {
    weather: { tempExt: 12, wind: 5, rain: false, cloud: 20 }, rooms: {}, windows: {}, outdoorLux: 0, sun: { az: 0, el: 0 },
    set(k, v) { if (k in this.weather) this.weather[k] = v; },
  };
  let energy = { wh: 0, byLoad: {} };
  let diag = [];

  function demoState() {
    const project = JSON.parse(JSON.stringify(D.demo));
    const simGa = (addr, name, dpt, path) => { project.gas[addr] = { addr, name, dpt, path: ['Ajouté dans le simulateur', path], desc: '', sim: true }; };
    simGa('2/0/1', 'Volet atelier – montée/descente', '1.008', 'Volets');
    simGa('2/1/1', 'Volet atelier – stop', '1.007', 'Volets');
    simGa('2/2/1', 'Volet atelier – position', '5.001', 'Volets');
    simGa('2/3/1', 'Volet atelier – état position', '5.001', 'Volets');
    simGa('2/0/2', 'BSO atelier – montée/descente', '1.008', 'Volets');
    simGa('2/1/2', 'BSO atelier – stop / lamelles', '1.007', 'Volets');
    simGa('2/2/2', 'BSO atelier – position', '5.001', 'Volets');
    simGa('2/4/2', 'BSO atelier – lamelles', '5.001', 'Volets');
    simGa('2/3/2', 'BSO atelier – état position', '5.001', 'Volets');
    simGa('2/5/2', 'BSO atelier – état lamelles', '5.001', 'Volets');
    simGa('3/0/1', 'Convecteur atelier – commande', '1.001', 'Chauffage');
    simGa('3/1/1', 'Convecteur atelier – état', '1.001', 'Chauffage');
    simGa('3/2/1', 'Température atelier', '9.001', 'Chauffage');
    simGa('4/0/1', 'Luminosité extérieure', '9.004', 'Météo');
    simGa('4/0/2', 'Vitesse du vent', '9.005', 'Météo');
    simGa('4/1/1', 'Présence atelier', '1.001', 'Capteurs');
    const sim = (pa, name, cfg) => project.devices.push({ id: pa, pa, name, product: 'Simulé', manufacturer: 'Simulateur', hardware: '', objects: [], params: [], src: 'sim', cfg });
    sim('S.1', 'Actionneur volets + chauffage (simulé)', { type: 'actionneur', chans: [
      { label: 'Volet roulant fond', kind: 'shutter', ga: { move: '2/0/1', stop: '2/1/1', pos: '2/2/1', posStatus: '2/3/1' } },
      { label: 'BSO mur droit', kind: 'bso', ga: { move: '2/0/2', stop: '2/1/2', pos: '2/2/2', slat: '2/4/2', posStatus: '2/3/2', slatStatus: '2/5/2' } },
      { label: 'Convecteur', kind: 'switch', ga: { switch: '3/0/1', status: '3/1/1' } }] });
    sim('S.2', 'Commande volets (simulée)', { type: 'bouton', chans: [
      { label: 'Volet', kind: 'shutter', ga: { move: '2/0/1', stop: '2/1/1' } },
      { label: 'BSO', kind: 'shutter', ga: { move: '2/0/2', stop: '2/1/2' } }] });
    sim('S.3', 'Sonde de température atelier', { type: 'capteur', sensor: 'temp_int', piece: 'Atelier', ga: '3/2/1', cycle: 300, delta: 0.3 });
    sim('S.4', 'Thermostat atelier', { type: 'logique', logic: 'thermostat', inputs: ['3/2/1'], output: '3/0/1', setpoint: 20, hyst: 0.6 });
    sim('S.5', 'Anémomètre', { type: 'capteur', sensor: 'wind', ga: '4/0/2', cycle: 300, delta: 1 });
    sim('S.6', 'Sécurité vent BSO', { type: 'logique', logic: 'seuil', inputs: ['4/0/2'], output: '2/0/2', hi: 10, lo: 8, valHi: 0, valLo: '', inDpt: '9.005', outDpt: '1.008' });
    sim('S.7', 'Capteur de luminosité', { type: 'capteur', sensor: 'lux', ga: '4/0/1', cycle: 300, delta: 2000 });
    sim('S.8', 'Détecteur de présence atelier', { type: 'capteur', sensor: 'presence', piece: 'Atelier', ga: '4/1/1' });
    return {
      v: 1, project,
      cfg: {
        assoc: { '1.1.2#Sortie 1': 'LUM_Atelier_1', '1.1.2#Sortie 2': 'LUM_Atelier_2', '1.1.2#Sortie 4': 'VAR_Atelier_1', 'S.1#Volet roulant fond': 'VR_Atelier', 'S.1#BSO mur droit': 'BSO_Atelier', 'S.1#Convecteur': 'CHA_Atelier' },
        devAssoc: { '1.1.4': 'BP_Atelier_1', '1.1.5': 'BP_Atelier_2', '1.1.3': 'BP_Atelier_3', 'S.2': 'BP_Atelier_4', '1.1.2': 'MOD_ACT_1', '1.1.1': 'MOD_VAR_1', 'S.1': 'MOD_ACT_2', 'S.3': 'CAP_TEMP_Atelier', 'S.5': 'CAP_METEO_Ext', 'S.7': 'CAP_LUX_Ext', 'S.8': 'DET_Atelier' },
        senderModes: {}, loadParams: {}, faults: [],
        exercise: {
          title: 'Exercice 1 BP – éclairage atelier',
          consigne: 'Vérifier que chaque commande pilote la bonne sortie et que les retours d\'état reviennent sur les boutons.\nLancer les tests, puis corriger le projet dans l\'onglet Projet jusqu\'à obtenir 100 %.',
          tests: [
            { label: 'BP1 Hager allume la lampe 3', action: { type: 'press', sender: '1.1.4#Bouton poussoir 1', how: 'short' }, wait: 1, expect: { chan: '1.1.2#Sortie 4', prop: 'on', value: 1 } },
            { label: 'BP2 Hager éteint la lampe 3', action: { type: 'press', sender: '1.1.4#Bouton poussoir 2', how: 'short' }, wait: 1, expect: { chan: '1.1.2#Sortie 4', prop: 'on', value: 0 } },
            { label: 'Mosaic canal 1 allume la lampe 1', action: { type: 'press', sender: '1.1.5#Canal 1', how: 'short' }, wait: 1, expect: { chan: '1.1.2#Sortie 1', prop: 'on', value: 1 } },
            { label: 'Éclairage total (BP3) allume la lampe 2', action: { type: 'press', sender: '1.1.4#Bouton poussoir 3', how: 'short' }, wait: 1, expect: { chan: '1.1.2#Sortie 2', prop: 'on', value: 1 } },
            { label: 'Mosaic canal 3 éteint la lampe 2 dès le premier appui', action: { type: 'press', sender: '1.1.5#Canal 3', how: 'short' }, wait: 1, expect: { chan: '1.1.2#Sortie 2', prop: 'on', value: 0 } },
            { label: 'La lampe 3 se règle à 50 % depuis l\'adresse de variation', action: { type: 'write', ga: '1/3/3', value: '50' }, wait: 1, expect: { chan: '1.1.2#Sortie 4', prop: 'level', value: 50 } },
            { label: 'Le volet descend complètement', action: { type: 'press', sender: 'S.2#Volet', how: 'down' }, wait: 25, expect: { chan: 'S.1#Volet roulant fond', prop: 'pos', value: 100 } },
          ],
        },
        answers: [], results: null,
      },
      settings: { maquette: 'atelier', pin: '0000', diagApprenti: false, theme: 'auto', plateScale: 1.6 },
      mode: 'formateur', time: new Date(new Date().setHours(9, 0, 0, 0)).getTime(),
      env: { weather: { tempExt: 12, wind: 5, rain: false, cloud: 20 } },
      ui: { nav: 'piloter', projTab: 'appareils', dev: null, monMin: true },
    };
  }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && s.v === 1 && s.project) return s; } catch (e) { /* stockage indisponible */ }
    return demoState();
  }
  let saveT;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try { S.time = sim.time; S.env = { weather: env.weather }; localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* quota ou stockage bloqué */ }
    }, 800);
  }

  // ---------------------------------------------------------------- outils
  function toast(msg, ms = 2800) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }
  function modal(html, onMount) {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.addEventListener('click', e => { if (e.target === bg) close(); });
    bg.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    onMount && onMount(bg.firstChild, close);
    const f = bg.querySelector('input,select,button'); f && f.focus();
    return close;
  }
  let downloads = null;
  async function offerFile(filename, data) {
    if (!downloads) {
      try {
        const blob = new Blob([data], { type: /\.json$/.test(filename) ? 'application/json' : /\.html?$/.test(filename) ? 'text/html' : 'text/plain;charset=utf-8' });
        const r = await enregistrerFichier(blob, filename, 'mev-knx');
        if (r === 'choisi') toast(`${filename} enregistré`); else if (r === 'telecharge') toast(`${filename} enregistré dans les téléchargements`);
      } catch (e) { toast('Impossible d\'enregistrer le fichier sur ce poste.'); }
      return;
    }
    try { await downloads.save({ filename, data }); toast(`${filename} enregistré`); } catch (e) {
      if (e && e.code === 'declined') return;
      toast(e && e.code === 'rate_limited' ? 'Un enregistrement est déjà en cours, réessaie dans un instant.' : 'Impossible d\'enregistrer le fichier ici.');
    }
  }
  function pickFile(accept) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
      i.onchange = () => res(i.files[0] || null); i.click();
    });
  }
  const gaOk = s => /^\d{1,2}\/\d\/\d{1,3}$/.test(s) && s.split('/').map(Number).every((n, i) => n <= [31, 7, 255][i]);
  const gaLabel = ga => { const g = S.project.gas[ga]; return g ? `${ga} ${g.name}` : `${ga} (inconnue)`; };
  const fmtTime = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const devTitle = rd => esc(rd.dev.name || rd.dev.product || rd.pa);
  const isFormateur = () => S.mode === 'formateur';
  // corrigés masqués pour les apprenants dont le groupe n'a pas « exemples et corrigés » (compte du site MEV)
  const corrigesMasques = () => { try { const a = JSON.parse(localStorage.getItem('mev:acces')); return !!(a && a.role === 'apprenant' && !a.exemples); } catch (e) { return false; } };

  // ---------------------------------------------------------------- environnement
  function sunPos(t, lat = 47.66, lon = -2.76) {
    const d = new Date(t); const rad = Math.PI / 180;
    const start = Date.UTC(d.getUTCFullYear(), 0, 0); const doy = (t - start) / 864e5;
    const decl = -23.44 * Math.cos(rad * (360 / 365) * (doy + 10));
    const utcH = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    const B = rad * (360 / 365) * (doy - 81); const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const solarT = utcH * 60 + lon * 4 + eot; const ha = (solarT / 4 - 180) * rad;
    const la = lat * rad, de = decl * rad;
    const el = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha));
    let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(de) - Math.sin(el) * Math.sin(la)) / (Math.cos(el) * Math.cos(la)))));
    if (ha > 0) az = 2 * Math.PI - az;
    return { az, el };
  }
  function envStep(dt) {
    env.sun = sunPos(sim.time);
    const w = env.weather; const se = Math.sin(env.sun.el);
    env.outdoorLux = se > 0 ? 110000 * Math.pow(se, 1.15) * (1 - 0.72 * w.cloud / 100) * (w.rain ? 0.55 : 1) + 400 : Math.max(0, 400 + se * 4000);
    const heat = {};
    for (const ch of Object.values(sim.rt.chans)) {
      const L = scene3d.loads[S.cfg.assoc[ch.uid]];
      if (!L || L.type !== 'chauffage') continue;
      const p = L.piece; if (ch.st.on && !faultHS(ch)) heat[p] = (heat[p] || 0) + 1;
    }
    for (const [name, r] of Object.entries(env.rooms)) {
      const open = Object.entries(env.windows).some(([f, v]) => v && scene3d.byName[f] && scene3d.byName[f].userData.piece === name);
      r.T += ((w.tempExt - r.T) / (6 * 3600) * (open ? 6 : 1) + (heat[name] || 0) * 2.2 / 3600) * dt;
      r.co2 += (r.presence ? 0.11 : 0) * dt - (r.co2 - 420) / (open ? 400 : 2400) * dt;
    }
  }
  const faultHS = ch => sim.faults.some(f => f.active !== false && f.type === 'load_hs' && f.chan === ch.uid);

  // ---------------------------------------------------------------- scène 3D
  const scene3d = {
    byName: {}, lights: {}, labels: [], ready: false, mode: '3d', ceiling: true,
    loads: {}, // CORRECTIF CFA : évitait un plantage au rechargement (onglet Piloter, cabine automatique)
    init(el) {
      this.el = el;
      const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setClearColor(0x000000, 0);
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      r.outputEncoding = THREE.sRGBEncoding;
      el.appendChild(r.domElement);
      this.scene = new THREE.Scene();
      this.cam = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
      this.ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
      this.controls = new THREE.OrbitControls(this.cam, r.domElement);
      this.controls.enableDamping = true;
      this.oc = new THREE.OrbitControls(this.ortho, r.domElement); this.oc.enableRotate = false; this.oc.enabled = false;
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN; this.oc.mouseButtons.MIDDLE = THREE.MOUSE.PAN; // AJOUT CFA : clic molette = déplacer
      r.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // AJOUT CFA : pas de défilement automatique du navigateur
      this.hemi = new THREE.HemisphereLight(0xdfe9f3, 0x6b6257, 0.55); this.scene.add(this.hemi);
      this.sunL = new THREE.DirectionalLight(0xfff3dd, 1); this.scene.add(this.sunL); this.scene.add(this.sunL.target);
      this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2();
      new ResizeObserver(() => this.resize()).observe(el);
      r.domElement.addEventListener('pointermove', e => this.hover(e));
      r.domElement.addEventListener('pointerdown', e => {
        if (e.button === 1) { this.downAt = null; return; } // AJOUT CFA : le clic molette sert à déplacer la vue, il n'appuie sur rien
        this.downAt = [e.clientX, e.clientY]; this.holdDone = false;
        const sd = this.ready && this.keySender(e);
        if (sd && CFA.progView(S)) return; // AJOUT CFA : onglet Programmer, un clic retourne la plaque (voir click)
        if (sd && sd.lg) { this.controls.enabled = false; this.holdDone = sd; sim.press(sd.uid, 'lgdown'); return; } // AJOUT CFA : touche Legrand, durée d'appui réelle
        if (sd && sd.dim) {
          this.controls.enabled = false;
          this.holdT = setTimeout(() => {
            const fb = sd.fb.find(x => sim.objVal[x.uid] !== undefined);
            const isOn = fb ? !!(+sim.objVal[fb.uid]) : !!sd.mem;
            sd.dimNext = sd.dimNext ? (sd.dimNext === 'longUp' ? 'longDown' : 'longUp') : (isOn ? 'longDown' : 'longUp');
            sim.press(sd.uid, sd.dimNext); this.holdDone = sd; toast(sd.dimNext === 'longUp' ? 'Variation : augmentation… relâche pour arrêter' : 'Variation : diminution… relâche pour arrêter', 1200);
          }, 420);
        }
      });
      const endHold = () => { clearTimeout(this.holdT); if (this.holdDone) { sim.press(this.holdDone.uid, 'release'); } this.controls.enabled = this.mode === '3d'; };
      r.domElement.addEventListener('pointerup', e => {
        const held = this.holdDone; endHold();
        if (held) { this.holdDone = false; return; }
        if (this.downAt && Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 5) this.click(e);
      });
      r.domElement.addEventListener('pointerleave', () => { if (this.holdDone) { endHold(); this.holdDone = false; } else clearTimeout(this.holdT); this.controls.enabled = this.mode === '3d'; });
      this.resize();
    },
    resize() {
      const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
      this.renderer.setSize(w, h, false);
      this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
      this.fitOrtho();
    },
    async loadGlb(b64OrBuf, name) {
      $('#loading').hidden = false;
      const buf = typeof b64OrBuf === 'string' ? Uint8Array.from(atob(b64OrBuf), c => c.charCodeAt(0)).buffer : b64OrBuf;
      const gltf = await new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, '', res, rej));
      this.setupRoot(gltf.scene);
    },
    loadAuto(applyAssoc) {
      $('#loading').hidden = false;
      const g = AutoCabin.build(S.project, sim.rt);
      this.autoPlates = g.plates;
      if (applyAssoc) { S.cfg.assoc = g.assoc; S.cfg.devAssoc = g.devAssoc; }
      this.setupRoot(g.root);
      return g;
    },
    setupRoot(newRoot) {
      if (this.root) { this.scene.remove(this.root); Object.values(this.lights).forEach(l => this.scene.remove(l)); }
      this.root = newRoot; this.scene.add(this.root);
      this.byName = {}; this.loads = {}; this.lights = {}; this.lamellas = {}; this.labels.forEach(l => l.el.remove()); this.labels = [];
      this.root.traverse(o => {
        if (o.name) this.byName[o.name] = o;
        const lt = o.userData && o.userData.knx_type;
        if (['eclairage_tor', 'eclairage_variation', 'volet_roulant', 'bso', 'chauffage', 'porte_garage', 'charge'].includes(lt)) {
          const id = /_TABLIER$/.test(o.name) ? (o.userData.knx_id || o.name) : o.name;
          this.loads[id] = { id, type: lt, piece: o.userData.piece || '', obj: o };
        }
        if (o.isMesh) {
          o.material = o.material.clone();
          if (/^MAT_VERRE/.test(o.material.name)) { o.material.transparent = true; o.material.opacity = 0.28; o.material.depthWrite = false; }
          o.userData.baseEmissive = o.material.emissive ? o.material.emissive.clone() : null;
        }
      });
      // origine des noms : objets parents portant les extras
      for (const [n, o] of Object.entries(this.byName)) {
        const t = o.userData.knx_type;
        if ((t === 'eclairage_tor' || t === 'eclairage_variation') && Object.values(this.byName).filter(x => /^eclairage/.test(x.userData.knx_type || '')).length <= 12) {
          const l = new THREE.PointLight(0xffe2b0, 0, 7, 2);
          const p = new THREE.Vector3(); o.getWorldPosition(p); l.position.copy(p).add(new THREE.Vector3(0, -0.25, 0));
          this.scene.add(l); this.lights[n] = l;
        }
        if (t === 'bso') {
          const lams = o.children.filter(c => /_LAM_/.test(c.name)).sort((a, b) => b.position.y - a.position.y);
          lams.forEach(l => { l.userData.y0 = l.position.y; l.geometry && l.geometry.computeBoundingBox(); const bb = l.geometry ? l.geometry.boundingBox : null; l.userData.axis = bb && (bb.max.x - bb.min.x) > (bb.max.z - bb.min.z) ? 'x' : 'z'; });
          this.lamellas[n] = lams;
        }
        if (/_TABLIER$/.test(n)) o.userData.s0 = o.scale.y;
        if (/^PIECE_/.test(n)) {
          const el = document.createElement('div'); el.className = 'rlabel'; el.textContent = o.userData.piece || n.slice(6);
          this.el.appendChild(el); this.labels.push({ el, o });
        }
      }
      this.loadsAll = { ...this.loads }; this.applyOptions(); this.placePlates();
      this.leds = {}; Object.entries(this.byName).forEach(([n, o]) => { if (o.isMesh && /_(LED_\d+|PROG|RUN|DEF)$/.test(n)) this.leds[n] = o; });
      this.bbox = new THREE.Box3().setFromObject(this.root);
      $('#btnTab').hidden = !(this.byName.TAB_Atelier || this.byName.TAB_Cabine);
      $('#btnBp').hidden = !Object.values(this.byName).some(o => o.userData.knx_type === 'bouton_poussoir');
      this.home(); this.setMode(this.mode);
      this.ready = true; $('#loading').hidden = true;
      // pièces et fenêtres de la maquette
      const pieces = Object.values(this.byName).filter(o => /^PIECE_/.test(o.name)).map(o => o.userData.piece);
      for (const p of pieces) if (!env.rooms[p]) env.rooms[p] = { T: 18 + Math.random(), presence: false, co2: 450 };
      for (const k of Object.keys(env.rooms)) if (!pieces.includes(k)) delete env.rooms[k];
      env.windows = {}; Object.keys(this.byName).filter(n => /^FEN_/.test(n)).forEach(n => { env.windows[n] = false; });
    },
    home() {
      const c = this.bbox.getCenter(new THREE.Vector3()); const s = this.bbox.getSize(new THREE.Vector3());
      const r = Math.max(s.x, s.z);
      this.controls.target.copy(c);
      this.cam.position.set(c.x + r * 0.15, c.y + r * 0.75, c.z + r * 1.05);
      if (S.settings.maquette === 'atelier' || S.settings.maquette === 'auto') this.cam.position.set(c.x, c.y + 0.6 + r * 0.08, c.z + r * 1.5);
      else this.cam.position.set(c.x + r * 0.05, c.y + r * 0.95, c.z + r * 0.62);
      this.controls.update();
      this.oc.target.copy(c); this.ortho.position.set(c.x, c.y + 50, c.z + 0.001); this.ortho.zoom = 1; this.oc.update();
      this.fitOrtho();
    },
    fitOrtho() {
      if (!this.bbox) return;
      const s = this.bbox.getSize(new THREE.Vector3()); const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
      const half = Math.max(s.x / 2 * h / w, s.z / 2) * 1.15;
      this.ortho.left = -half * w / h; this.ortho.right = half * w / h; this.ortho.top = half; this.ortho.bottom = -half; this.ortho.updateProjectionMatrix();
    },
    setMode(m) {
      this.mode = m; this.controls.enabled = m === '3d'; this.oc.enabled = m === 'plan';
      this.applyCeiling();
      $$('#viewSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === m));
    },
    focus(name) {
      const o = this.byName[name]; if (!o) return;
      if (this.mode !== '3d') this.setMode('3d');
      const p = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      const c = this.bbox.getCenter(new THREE.Vector3());
      const d = new THREE.Vector3(c.x - p.x, 0, c.z - p.z); if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
      const bb = this.bbox; const dl = p.x - bb.min.x, dr = bb.max.x - p.x, db = p.z - bb.min.z;
      const mn = Math.min(dl, dr, db);
      if (mn === db) d.set(0, 0, 1); else if (mn === dl) d.set(1, 0, 0); else d.set(-1, 0, 0);
      const sz = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); const big = Math.max(/^TAB_/.test(name) ? 1.15 : 0.8, Math.max(sz.x, sz.y, sz.z) * 1.7);
      this.controls.target.copy(p); this.cam.position.copy(p).addScaledVector(d, big).add(new THREE.Vector3(0, 0.05, 0));
      this.controls.update();
    },
    placePlates() {
      this.plateConflicts = {};
      const PL = currentPlates(); if (!PL.length) return;
      const cfg = platesCfg(); const sc = +S.settings.plateScale || 1.6;
      const dims = (this.root && this.root.userData.dims) || { W: 2.4, D: 1.8 };
      const Wd = dims.W, Dp = dims.D, F = 0.05, m = 0.15;
      for (const P of PL) {
        const o = this.byName[P.n]; if (!o) continue;
        const c = cfg[P.n]; const t = 0.0045 * sc; const z = +c.z;
        o.scale.setScalar(sc);
        if (c.wall === 'fond') { const x = m + c.pos * (Wd - 2 * m); o.position.set(x, z, -(Dp - F) + t); o.rotation.set(0, -Math.PI / 2, 0); }
        else if (c.wall === 'droit') { const y = m + c.pos * (Dp - 2 * m); o.position.set(Wd - F - t, z, -y); o.rotation.set(0, Math.PI, 0); }
        else { const y = m + c.pos * (Dp - 2 * m); o.position.set(F + t, z, -y); o.rotation.set(0, 0, 0); }
        o.updateMatrixWorld(true);
      }
      const obst = Object.values(this.byName).filter(o => o.parent === this.root && /^(TAB_(Atelier|Cabine)$|VR_.*_(TABLIER|COFFRE)$|BSO_|CHA_|CAP_TEMP_)/.test(o.name) && o.visible !== false && (o.parent ? o.parent.visible !== false : true));
      const boxes = obst.map(o => ({ n: o.name, b: new THREE.Box3().setFromObject(o) }));
      const pb = PL.filter(P => this.byName[P.n]).map(P => ({ n: P.n, b: new THREE.Box3().setFromObject(this.byName[P.n]) }));
      for (const a of pb) {
        const hit = boxes.filter(x => x.b.intersectsBox(a.b)).map(x => obstLabel(x.n)).concat(pb.filter(x => x !== a && x.b.intersectsBox(a.b)).map(x => PL.find(P => P.n === x.n).short));
        if (hit.length) this.plateConflicts[a.n] = [...new Set(hit)];
      }
    },
    applyOptions() {
      if (!this.root) return;
      const bso = S.settings.maquette !== 'atelier' || !!S.settings.atelierBso;
      Object.values(this.byName).forEach(o => { if (/^BSO_Atelier/.test(o.name)) o.visible = bso; });
      this.loads = { ...this.loadsAll }; if (!bso) delete this.loads.BSO_Atelier;
    },
    applyCeiling() { Object.values(this.byName).forEach(o => { if (/^PLAFOND/.test(o.name)) o.visible = this.ceiling && this.mode === '3d'; }); },
    camera() { return this.mode === 'plan' ? this.ortho : this.cam; },
    pick(e) {
      const r = this.renderer.domElement.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(this.mouse, this.camera());
      const hits = this.ray.intersectObject(this.root, true);
      for (const h of hits) {
        let shown = true; for (let p = h.object; p; p = p.parent) if (!p.visible) { shown = false; break; }
        if (!shown) continue;
        let o = h.object;
        while (o && !(o.userData && o.userData.knx_type && o.userData.knx_type !== 'structure' && o.userData.knx_type !== 'bso_lamelle')) {
          if (o.userData && o.userData.knx_type === 'bso_lamelle') { o = o.parent; break; }
          o = o.parent;
        }
        if (o && o.userData.knx_type && o.userData.knx_type !== 'structure') {
          if (/_TABLIER$/.test(o.name)) o = { name: o.userData.knx_id, userData: o.userData, real: o };
          return { o, hit: h.object, x: e.clientX - r.left, y: e.clientY - r.top };
        }
        if (h.object.userData.knx_type === 'structure' && !/^FEN_/.test(h.object.name)) return null;
      }
      return null;
    },
    hover(e) {
      if (!this.ready) return;
      const p = this.pick(e); const tip = $('#tip');
      this.renderer.domElement.style.cursor = p ? 'pointer' : '';
      if (!p) { tip.hidden = true; return; }
      if (CFA.noTip(p)) { tip.hidden = true; return; } // AJOUT CFA : pas d'infobulle sur la plaque retournée
      tip.hidden = false; tip.style.left = `${p.x}px`; tip.style.top = `${p.y}px`; tip.textContent = describe3d(p.o.name, p.o.userData);
    },
    keySender(e) {
      const p = this.pick(e); const km = p && p.hit && p.hit.name.match(/^(.*)_KEY_(\d+)$/); if (!km) return null;
      const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === km[1]);
      const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
      return (rd && rd.senders[+km[2] - 1]) || null;
    },
    click(e) {
      if (!this.ready) return; const p = this.pick(e);
      if (CFA.click3d(this, p, S)) { closePop(); return; } // AJOUT CFA : vue arrière / bouton Prog / clic à côté
      if (!p) { closePop(); return; }
      const km = p.hit && p.hit.name.match(/^(.*)_KEY_(\d+)$/);
      if (km) {
        const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === km[1]);
        const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
        const sd = rd && rd.senders[+km[2] - 1];
        if (sd && (sd.sw || (sd.scene && !sd.move))) { closePop(); sim.press(sd.uid, 'short'); return; }
      }
      openPop(p.o.name, p.o.userData, p.x, p.y);
    },
    update() {
      if (!this.ready) return;
      CFA.halo(this, S); // AJOUT CFA : surbrillance jaune de l'appareil en cours de programmation
      // soleil, ciel
      const { az, el } = env.sun;
      const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      const c = this.bbox.getCenter(new THREE.Vector3());
      this.sunL.position.copy(c).addScaledVector(dir, 30); this.sunL.target.position.copy(c);
      const day = Math.max(0, Math.min(1, (Math.sin(el) + 0.05) / 0.35));
      this.sunL.intensity = 1.25 * Math.max(0, Math.sin(el)) * (1 - 0.6 * env.weather.cloud / 100);
      this.hemi.intensity = 0.12 + 0.5 * day;
      if (!Object.keys(this.lights).length) {
        const ls = Object.values(sim.rt.chans).filter(c => { const L = this.loads[S.cfg.assoc[c.uid]]; return L && /^eclairage/.test(L.type); });
        const on = ls.filter(c => (c.kind === 'dimmer' ? c.st.level > 0 : c.st.on) && !faultHS(c)).length;
        if (ls.length) this.hemi.intensity += 0.55 * on / ls.length;
      }
      const night = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--scene-bg').trim() || '#0A1C2D');
      const sky = new THREE.Color(0x0b1a2b).lerp(new THREE.Color(0xbcd3e6), day);
      this.scene.background = this.mode === 'plan' ? night : null;
      if (this.mode !== 'plan') {
        const now = performance.now();
        if (!this.skyAt || now - this.skyAt > 500) {
          this.skyAt = now;
          const top = new THREE.Color(0x0a1626).lerp(new THREE.Color(0x4f9fe8), day);
          const hor = new THREE.Color(0x24324a).lerp(new THREE.Color(0xd8ecfb), day);
          const dusk = Math.max(0, 1 - Math.abs(Math.sin(el)) * 5) * (el > -0.15 ? 1 : 0);
          hor.lerp(new THREE.Color(0xf5a35c), dusk * 0.55);
          this.el.style.background = `linear-gradient(180deg, #${top.getHexString()} 0%, #${hor.getHexString()} 72%, #${hor.clone().lerp(new THREE.Color(0x9fb4a6), 0.35).getHexString()} 100%)`;
        }
      } else this.el.style.background = '';
      void sky;
      // charges
      const shownLoads = new Set();
      for (const ch of Object.values(sim.rt.chans)) {
        const n = S.cfg.assoc[ch.uid]; if (!n || !this.loads[n]) continue;
        shownLoads.add(n); this.applyLoad(n, ch);
      }
      for (const n of Object.keys(this.loads)) if (!shownLoads.has(n)) this.applyLoad(n, null);
      // détecteurs, fenêtres
      for (const [n, o] of Object.entries(this.byName)) {
        const t = o.userData.knx_type;
        if (t === 'detecteur_presence') { const r = env.rooms[o.userData.piece]; tint(o, r && r.presence ? 0x2a7d3a : null); }
        if (/^FEN_/.test(n) && o.material) { o.material.color.set(env.windows[n] ? 0xffb347 : 0x99ccf2); }
        if (t === 'bouton_poussoir' || t === 'bouton_scenario') {
          const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === n);
          const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
          if (this.leds[`${n}_LED_1`]) {
            for (let i = 1; this.leds[`${n}_LED_${i}`]; i++) {
              const sd = rd && rd.senders[i - 1]; let on = false;
              if (sd) { const fb = sd.fb.find(x => sim.objVal[x.uid] !== undefined); const v = fb ? sim.objVal[fb.uid] : (sd.sw && sd.sw.W ? sim.objVal[sd.sw.uid] : sd.mem); on = !!(+v) && !sim.devOff(rd); }
              ledSet(this.leds[`${n}_LED_${i}`], on ? 0xffa000 : null);
            }
          } else if (this.byName[`${n}_DALLE`]) {
            const dalle = this.byName[`${n}_DALLE`];
            if (dalle.material && dalle.material.emissive) { dalle.material.emissive.set(rd && !sim.devOff(rd) ? 0x2b6cb0 : 0x000000); dalle.material.emissiveIntensity = 0.9; }
          } else {
            const on = rd && rd.indicators.concat(...rd.senders.map(s => s.fb)).some(o2 => sim.objVal[o2.uid]);
            tint(o, on ? 0xb38f00 : null);
          }
        }
        if (t === 'module_knx') {
          const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === n);
          const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
          const off = rd && sim.devOff(rd);
          for (let i = 1; this.leds[`${n}_LED_${i}`]; i++) {
            const ch = rd && voieOf(rd, i);
            const on = ch && !off && (ch.kind === 'dimmer' ? ch.st.level > 0 : (ch.kind === 'shutter' || ch.kind === 'bso') ? !!ch.st.moving : ch.st.on);
            ledSet(this.leds[`${n}_LED_${i}`], on ? 0xffd000 : null);
          }
          if (this.leds[`${n}_PROG`]) ledSet(this.leds[`${n}_PROG`], rd && (sim.prog || {})[rd.pa] ? 0xff2020 : null);
        }
      }
      for (const [n, m] of Object.entries(this.leds)) if (/_RUN$/.test(n)) ledSet(m, 0x30ff60);
      // étiquettes de pièces (vue plan)
      const cam = this.camera(); const w = this.el.clientWidth, h = this.el.clientHeight;
      for (const l of this.labels) {
        if (this.mode !== 'plan') { l.el.hidden = true; continue; }
        const v = new THREE.Vector3(); l.o.getWorldPosition(v); v.project(cam);
        l.el.hidden = false; l.el.style.left = `${(v.x + 1) / 2 * w}px`; l.el.style.top = `${(1 - v.y) / 2 * h}px`;
        const r = env.rooms[l.o.userData.piece]; l.el.textContent = `${l.o.userData.piece}${r ? ` · ${r.T.toFixed(1)} °C` : ''}`;
      }
    },
    applyLoad(n, ch) {
      const L = this.loads[n]; if (!L) return; const o = L.obj;
      const t = L.type; const hs = ch && faultHS(ch);
      if (t === 'eclairage_tor' || t === 'eclairage_variation') {
        let lvl = 0;
        if (ch && !hs) lvl = ch.kind === 'dimmer' ? ch.st.level / 100 : (ch.st.on ? 1 : 0);
        const m = o.material || (o.children[0] && o.children[0].material);
        if (m) { m.emissive.setRGB(1, 0.85, 0.55).multiplyScalar(lvl); m.emissiveIntensity = 1.2; }
        if (this.lights[n]) this.lights[n].intensity = lvl * (S.settings.maquette === 'atelier' ? 0.38 : 1.4);
      } else if (t === 'volet_roulant' || t === 'porte_garage') {
        const tab = o;
        const pos = ch ? ch.st.pos / 100 : 0; if (tab) tab.scale.y = Math.max(0.03, pos) * (tab.userData.s0 || 1);
      } else if (t === 'bso') {
        const lams = this.lamellas[n] || []; if (!lams.length) return;
        const pos = ch ? ch.st.pos / 100 : 0; const slat = ch ? ch.st.slat / 100 : 0;
        const y0 = lams[0].userData.y0, yN = lams[lams.length - 1].userData.y0; const span = y0 - yN;
        lams.forEach(l => {
          const depth = y0 - l.userData.y0; const visible = depth <= span * pos + 0.001;
          l.position.y = visible ? l.userData.y0 : y0 + 0.01 * (lams.indexOf(l) % 3);
          const ang = visible ? (slat * 80) * Math.PI / 180 : 0;
          l.rotation.set(0, 0, 0); if (l.userData.axis === 'x') l.rotation.x = ang; else l.rotation.z = ang;
        });
      } else if (t === 'chauffage') {
        tint(o, ch && ch.st.on && !hs ? 0xd94f1e : null, 0.55);
      } else if (t === 'charge') {
        tint(o, ch && ch.st.on && !hs ? 0x23b04a : null, 0.8);
      }
    },
    pulses: [], showBus: true,
    pulse(a, b, color, delay = 0, arc = 1) {
      if (this.pulses.length > 80) return;
      const sz = Math.max(this.bbox.getSize(new THREE.Vector3()).x, 3) * 0.014;
      const m = new THREE.Mesh(this.pulseGeo || (this.pulseGeo = new THREE.SphereGeometry(1, 14, 10)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false }));
      m.scale.setScalar(sz); m.renderOrder = 10;
      const lift = (this.bbox.getSize(new THREE.Vector3()).y * 0.45 + a.distanceTo(b) * 0.25) * arc;
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.y = Math.max(a.y, b.y) + lift;
      const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
      const pts = curve.getPoints(24);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false }));
      line.renderOrder = 9;
      this.scene.add(m); this.scene.add(line);
      m.visible = false; line.visible = false;
      this.pulses.push({ m, line, curve, sz, t0: performance.now() + delay, dur: 750 });
    },
    stepPulses() {
      const now = performance.now();
      this.pulses = this.pulses.filter(p => {
        const k = (now - p.t0) / p.dur;
        if (k < 0) return true;
        p.m.visible = true; p.line.visible = true;
        if (k >= 1.6) { this.scene.remove(p.m); this.scene.remove(p.line); p.m.material.dispose(); p.line.geometry.dispose(); p.line.material.dispose(); return false; }
        if (k <= 1) { p.m.position.copy(p.curve.getPoint(k)); p.m.scale.setScalar(p.sz * (0.55 + 0.95 * k)); }
        else { const f = (k - 1) / 0.6; p.m.material.opacity = Math.max(0, 1 - f); p.m.scale.setScalar(p.sz * (1.5 + 2.2 * f)); }
        p.line.material.opacity = 0.9 * Math.max(0, 1 - Math.max(0, k - 0.6));
        return true;
      });
    },
    posOf(obj) { const v = new THREE.Vector3(); obj.getWorldPosition(v); return v; },
    gateway() { const c = this.bbox.getCenter(new THREE.Vector3()); const s = this.bbox.getSize(new THREE.Vector3()); return new THREE.Vector3(this.bbox.min.x + s.x * 0.08, this.bbox.max.y + s.y * 0.25, c.z); },
    render() { if (this.ready) { this.stepPulses(); this.controls.update(); this.renderer.render(this.scene, this.camera()); } },
  };
  function chanNum(ch, i) { const m = String(ch.label).match(/(\d+)\s*$/); return m ? +m[1] : i + 1; }
  function voieOf(rd, i) {
    const byLed = rd.chans.find(c => c.leds && c.leds.includes(i)); if (byLed) return byLed;
    if (rd.chans.some(c => c.leds)) return null; const byNum = rd.chans.find(c => /(\d+)\s*$/.test(c.label) && chanNum(c) === i); return byNum || (rd.chans.every(c => !/(\d+)\s*$/.test(c.label)) ? rd.chans[i - 1] : null); }
  const PLATES = [
    { n: 'BP_Atelier_1', label: 'Plaque 4 touches (style Hager)', short: 'plaque Hager' },
    { n: 'BP_Atelier_2', label: 'Plaque 2 poussoirs (style Mosaic)', short: 'plaque Mosaic' },
    { n: 'BP_Atelier_3', label: 'Plaque 4 touches titane (style Céliane)', short: 'plaque Céliane' },
    { n: 'BP_Atelier_4', label: 'Plaque tactile verre (style Zennio)', short: 'plaque tactile' },
    { n: 'BP_Atelier_SCEN', label: 'Touche scénario', short: 'touche scénario' },
  ];
  function currentPlates() { return S.settings.maquette === 'atelier' ? PLATES : S.settings.maquette === 'auto' ? (scene3d.autoPlates || []) : []; }
  const PLATES_DEF = () => Object.fromEntries(currentPlates().map((P, i) => { const o = scene3d.byName[P.n]; return [P.n, (o && o.userData.def) || { wall: 'gauche', pos: 0.05 + i * 0.225, z: 1.1 }]; }));
  function platesCfg() { const d = PLATES_DEF(); const c = S.settings.plates || {}; return Object.fromEntries(currentPlates().map(P => [P.n, { ...d[P.n], ...(c[P.n] || {}) }])); }
  function obstLabel(n) { return /^TAB/.test(n) ? 'tableau' : /^VR/.test(n) ? 'volet roulant' : /^BSO/.test(n) ? 'BSO' : /^CHA/.test(n) ? 'convecteur' : 'sonde de température'; }
  function viewPlates() {
    const PL = currentPlates(); if (!PL.length) return '';
    const cfg = platesCfg(); const sc = +S.settings.plateScale || 1.6; const cf = scene3d.plateConflicts || {};
    return `<div class="card" style="margin-bottom:12px"><div class="row between"><b>Implantation des commandes</b><button class="btn sm" data-act="focus-bp">Voir les plaques</button></div>
      <label class="f">Taille d'affichage des plaques</label><div class="seg wide">${[[1, 'Réelle'], [1.6, '×1,6'], [2.2, '×2,2'], [3, '×3']].map(([v, l]) => `<button class="${sc === v ? 'on' : ''}" data-pscale="${v}">${l}</button>`).join('')}</div>
      ${PL.length > 6 ? `<details><summary class="small">${PL.length} plaques à placer</summary>` : ''}${PL.map(P => { const c = cfg[P.n]; return `<div class="prow"><div class="row between"><b class="small">${esc(P.label)}</b>${cf[P.n] ? `<span class="res-ko small">chevauche : ${esc(cf[P.n].join(', '))}</span>` : ''}</div>
        <div class="seg wide" style="margin:6px 0">${[['gauche', 'Mur gauche'], ['fond', 'Mur du fond'], ['droit', 'Mur droit']].map(([w, l]) => `<button class="${c.wall === w ? 'on' : ''}" data-pwall="${P.n}" data-w2="${w}">${l}</button>`).join('')}</div>
        <div class="prange"><label class="small">${c.wall === 'fond' ? 'De gauche à droite' : 'De l\'entrée vers le fond'}<input type="range" min="0" max="100" value="${Math.round(c.pos * 100)}" data-ppos="${P.n}"></label>
        <label class="small">Hauteur <b data-pzl="${P.n}">${(+c.z).toFixed(2).replace('.', ',')} m</b><input type="range" min="80" max="180" step="5" value="${Math.round(c.z * 100)}" data-pz="${P.n}"></label></div></div>`; }).join('')}${PL.length > 6 ? '</details>' : ''}
      <div class="row" style="margin-top:8px"><button class="btn sm" data-act="plates-reset">Disposition par défaut</button></div>
      <p class="muted small" style="margin:6px 0 0">Hauteur courante des commandes : 1,10 m. La taille agrandie ne sert qu'à la lisibilité à l'écran.</p></div>`;
  }
  function setPlate(n, patch) { S.settings.plates = S.settings.plates || {}; S.settings.plates[n] = { ...platesCfg()[n], ...patch }; scene3d.placePlates(); save(); }
  function ledSet(m, hex) { if (!m || !m.material || !m.material.emissive) return; if (hex == null) m.material.emissive.setRGB(0, 0, 0); else { m.material.emissive.set(hex); m.material.emissiveIntensity = 2.2; } }
  function tint(o, hex, k = 0.5) {
    const ms = []; o.traverse(x => { if (x.isMesh) ms.push(x.material); });
    ms.forEach(m => { if (!m.emissive) return; if (hex == null) m.emissive.setRGB(0, 0, 0); else m.emissive.set(hex).multiplyScalar(k); });
  }
  function describe3d(name, ud) {
    const t = TYPES3D[ud.knx_type] || ud.knx_type;
    const ch = chanFor3d(name);
    let s = ud.knx_type === 'tableau' ? (ud.info || 'Tableau électrique') : ud.knx_type === 'module_knx' ? `${ud.info}` : `${name} · ${t}`;
    if (ch) s += ` · ${loadStateText(ch)}`;
    else if (['eclairage_tor', 'eclairage_variation', 'volet_roulant', 'bso', 'chauffage', 'porte_garage'].includes(ud.knx_type)) s += ' · non associé';
    const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === name);
    if (pa) { const rd = sim.rt.devices.find(d => d.pa === pa[0]); if (rd) s += ` · ${rd.pa} ${rd.dev.name || rd.dev.product}`; }
    if (ud.knx_type === 'detecteur_presence') s += env.rooms[ud.piece] && env.rooms[ud.piece].presence ? ' · présence' : ' · personne';
    return s;
  }
  const chanFor3d = name => { const e = Object.entries(S.cfg.assoc).find(([, v]) => v === name); return e ? sim.rt.chans[e[0]] : null; };
  function loadStateText(ch) {
    const st = ch.st; if (faultHS(ch)) return st.on || st.level ? 'commandé mais ne fonctionne pas' : 'à l\'arrêt';
    if (st.locked) return 'bloqué';
    if (ch.kind === 'dimmer') return st.level > 0 ? `allumé ${Math.round(st.level)} %` : 'éteint';
    if (ch.kind === 'shutter' || ch.kind === 'bso') return `${st.moving ? (st.moving > 0 ? 'descend' : 'monte') + ' · ' : ''}fermé à ${Math.round(st.pos)} %${ch.kind === 'bso' ? ` · lames ${Math.round(st.slat)} %` : ''}`;
    return st.on ? 'en marche' : 'arrêt';
  }

  // ---------------------------------------------------------------- vue ligne bus
  let busMeas = {};
  function setCenter(m) {
    S.ui.center = m;
    $('#busView').hidden = m !== 'bus';
    $$('#viewSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === m));
    $$('.toggles').forEach(x => { x.hidden = m === 'bus'; });
    if (m === 'bus') { closePop(); $('#tip').hidden = true; renderBus(); } else scene3d.setMode(m);
  }
  const paNum = pa => String(pa).split('.').map(n => (isNaN(+n) ? 999 : +n));
  function renderBus() {
    const box = $('#busView'); if (box.hidden) return;
    const groups = {};
    sim.rt.devices.forEach(rd => { const m = String(rd.pa).match(/^(\d+)\.(\d+)\.\d+$/); const k = m ? `${m[1]}.${m[2]}` : 'sim'; (groups[k] = groups[k] || []).push(rd); });
    const keys = Object.keys(groups).sort((a, b) => (a === 'sim') - (b === 'sim') || paNum(a)[0] - paNum(b)[0] || paNum(a)[1] - paNum(b)[1]);
    const sel = S.ui.busSel && sim.rt.devices.find(d => d.pa === S.ui.busSel);
    let h = `<div class="bmain"><div class="row" style="margin-bottom:10px"><button class="btn sm pri" data-act="bus-readpa">Lire les adresses en mode programmation</button><button class="btn sm" data-act="bus-clear">Effacer les mesures</button><span class="muted small">Clique sur un appareil pour le mesurer.</span></div>`;
    for (const k of keys) {
      const list = groups[k].sort((a, b) => { const x = paNum(a.pa), y = paNum(b.pa); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
      h += `<div class="bline"><div class="blh"><b>${k === 'sim' ? 'Appareils simulés (hors ligne)' : `Ligne ${esc(k)}`}</b> <span class="muted small">${list.length} appareil(s)</span></div><div class="bdevs">${list.map(rd => {
        const ms = busMeas[rd.pa] || {}; const prog = (sim.prog || {})[rd.pa];
        return `<div class="bdev ${S.ui.busSel === rd.pa ? 'sel' : ''}" data-bdev="${esc(rd.pa)}" tabindex="0"><span class="bprog ${prog ? 'on' : ''}" title="LED de programmation"></span><b class="bpa">${esc(rd.pa)}</b><span class="bnm">${devTitle(rd)}</span><span class="badge">${esc(KIND_LABEL[rd.kind] || rd.kind)}</span>${CFA.busBadge(rd) /* AJOUT CFA */}${ms.volt != null ? `<span class="bv ${ms.volt < 21 ? 'ko' : ''}">${ms.volt.toFixed(1)} V</span>` : ''}</div>`;
      }).join('')}</div></div>`;
    }
    h += '</div>';
    if (sel) {
      const ms = busMeas[sel.pa] || {}; const prog = (sim.prog || {})[sel.pa];
      h += `<aside class="binst card"><b>${esc(sel.pa)} · ${devTitle(sel)}</b><div class="muted small">${esc(sel.dev.manufacturer || '')} ${esc(sel.dev.product || '')}</div>
        <h3>Multimètre</h3><button class="btn sm" data-act="bus-volt" data-pa="${esc(sel.pa)}">Mesurer la tension bus</button>
        ${ms.volt != null ? `<p class="${ms.volt < 21 ? 'res-ko' : 'res-ok'}">${ms.volt.toFixed(1)} V DC${ms.volt < 21 ? ' : tension insuffisante, l\'appareil n\'est pas alimenté par le bus' : ''}</p>` : '<p class="muted small">Sur site : mesure entre le fil rouge (+) et le fil noir (−) du connecteur bus, 21 à 30 V DC attendus.</p>'}
        <h3>Programmation</h3><button class="btn sm" data-act="bus-prog" data-pa="${esc(sel.pa)}">${prog ? 'Quitter le mode programmation' : 'Appuyer sur le bouton de programmation'}</button>
        <p class="small">LED de programmation : <b>${prog ? 'allumée' : 'éteinte'}</b></p>${CFA.busHtml(sel) /* AJOUT CFA */}
        <h3>ETS</h3><div class="row"><button class="btn sm" data-act="bus-info" data-pa="${esc(sel.pa)}">Lire les infos de l'appareil</button><button class="btn sm" data-act="bus-reprog" data-pa="${esc(sel.pa)}">Recharger le programme</button></div>
        <h3>Intervention</h3><button class="btn sm" data-act="bus-replace" data-pa="${esc(sel.pa)}">Remplacer l'appareil</button>
        ${ms.info ? `<p class="small ${ms.ok ? 'res-ok' : 'res-ko'}" style="font-weight:600">${esc(ms.info)}</p>` : ''}
        <div style="margin-top:10px"><button class="btn sm" data-act="bus-open" data-pa="${esc(sel.pa)}">Ouvrir la fiche</button></div></aside>`;
    }
    box.innerHTML = `<div class="bwrap ${sel ? 'with' : ''}">${h}</div>`;
  }
  function busFlash(t) {
    if (S.ui.center !== 'bus' || sim.silent) return;
    const box = $('#busView'); const q = pa => box.querySelector(`[data-bdev="${CSS.escape(pa)}"]`);
    const src = q(t.src);
    const rx = new Set();
    for (const tg of sim.rt.byGa[t.ga] || []) {
      if (tg.o.uid === t.srcUid || tg.rd.pa === t.src) continue;
      const acc = t.type === 'read' ? tg.o.R : tg.o.W || (t.type === 'response' && tg.o.U);
      if (acc && tg.o.C && !sim.devOff(tg.rd) && !sim.linkCut(tg.o, t.ga)) rx.add(tg.rd.pa);
    }
    const flash = (el, c) => { if (!el) return; el.classList.add(c); setTimeout(() => el.classList.remove(c), 700); };
    flash(src, t.type === 'read' ? 'rd' : 'tx');
    for (const pa of rx) {
      const el = q(pa); flash(el, 'rx'); if (!el) continue;
      const cont = el.parentElement; const y0 = src && src.parentElement === cont ? src.offsetTop + src.offsetHeight / 2 : 0;
      const dot = document.createElement('span'); dot.className = `bdot ${t.type}`; dot.style.top = `${y0 - 6}px`; cont.appendChild(dot);
      requestAnimationFrame(() => requestAnimationFrame(() => { dot.style.top = `${el.offsetTop + el.offsetHeight / 2 - 6}px`; }));
      setTimeout(() => dot.remove(), 800);
    }
  }

  // ---------------------------------------------------------------- télégrammes en 3D
  function obj3dForObject(rd, uid) {
    if (rd.kind === 'actionneur') {
      const ch = rd.chans.find(c => c.objs.some(o => o.uid === uid));
      const L = ch && scene3d.loads[S.cfg.assoc[ch.uid]]; if (L) return L.obj;
    }
    const n = S.cfg.devAssoc[rd.pa]; return n ? scene3d.byName[n] : null;
  }
  function modOf(rd) { const n = S.cfg.devAssoc[rd.pa]; const o = n && scene3d.byName[n]; return o && o.userData.knx_type === 'module_knx' && o.visible !== false ? o : null; }
  function loadOfObj(rd, uid) { const ch = rd.chans.find(c => c.objs.some(o => o.uid === uid)); const L = ch && scene3d.loads[S.cfg.assoc[ch.uid]]; return L ? L.obj : null; }
  function telegram3d(t) {
    if (!scene3d.ready || !scene3d.showBus || sim.silent || document.hidden) return;
    const col = t.type === 'read' ? 0x1f6fd1 : t.type === 'response' ? 0x18a34a : 0xf2a900;
    const POWER = 0xe0442e, LEG = 750;
    const srcRd = sim.rt.devices.find(d => d.pa === t.src);
    let a = null;
    if (srcRd) {
      const o = srcRd.kind === 'actionneur' ? (modOf(srcRd) || loadOfObj(srcRd, t.srcUid)) : obj3dForObject(srcRd, t.srcUid);
      if (o) a = scene3d.posOf(o);
    }
    if (!a) a = scene3d.gateway();
    const seen = new Set();
    for (const tg of sim.rt.byGa[t.ga] || []) {
      if (tg.o.uid === t.srcUid) continue;
      const acc = t.type === 'read' ? tg.o.R : tg.o.W || (t.type === 'response' && tg.o.U);
      if (!acc || !tg.o.C || sim.devOff(tg.rd) || sim.linkCut(tg.o, t.ga)) continue;
      if (tg.rd.kind === 'actionneur') {
        const mod = modOf(tg.rd); const load = t.type === 'write' ? loadOfObj(tg.rd, tg.o.uid) : null;
        if (mod) {
          const mp = scene3d.posOf(mod);
          if (!seen.has(mod) && mp.distanceTo(a) > 0.02) { seen.add(mod); scene3d.pulse(a, mp, col, 0); }
          // l'actionneur alimente ensuite la charge : deuxième étape, en rouge (circuit de puissance)
          if (load && !seen.has(load)) { seen.add(load); scene3d.pulse(mp, scene3d.posOf(load), POWER, LEG, 0.35); }
          continue;
        }
        if (load && !seen.has(load)) { seen.add(load); scene3d.pulse(a, scene3d.posOf(load), col); }
        continue;
      }
      const o = obj3dForObject(tg.rd, tg.o.uid); if (!o || seen.has(o)) continue;
      seen.add(o);
      const bb = scene3d.posOf(o); if (bb.distanceTo(a) < 0.02) continue;
      scene3d.pulse(a, bb, col);
    }
  }

  // ---------------------------------------------------------------- popup 3D
  function closePop() { const p = $('#pop'); if (p) p.remove(); }
  function openPop(name, ud, x, y) {
    closePop();
    const pop = document.createElement('div'); pop.className = 'pop'; pop.id = 'pop';
    const el = $('#scene'); const w = el.clientWidth, h = el.clientHeight;
    pop.style.left = `${Math.min(w - 290, Math.max(8, x + 12))}px`; pop.style.top = `${Math.min(h - 120, Math.max(8, y - 20))}px`;
    let body = `<button class="x" data-act="pop-close" aria-label="Fermer">×</button><b>${esc(name)}</b><div class="muted">${esc(TYPES3D[ud.knx_type] || ud.knx_type)}${ud.piece ? ` · ${esc(ud.piece)}` : ''}</div>`;
    const t = ud.knx_type;
    if (t === 'module_knx') {
      const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === name);
      const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
      if (!rd) body += `<p class="small" style="margin:8px 0">${esc(ud.info || '')}. Aucun appareil du projet n'est associé à ce module : choisis-le dans la fiche de l'actionneur (Projet › Appareils).</p>`;
      else {
        body += `<p class="small" style="margin:8px 0"><b>${esc(rd.pa)}</b> ${devTitle(rd)}</p>${rd.chans.map((c, i) => `<div class="small">Voie ${chanNum(c, i)} · ${esc(c.label)} : <span data-st="${esc(c.uid)}">${esc(loadStateText(c))}</span></div>`).join('')}
          <div class="row" style="margin-top:8px"><button class="btn sm" data-act="bus-volt" data-pa="${esc(rd.pa)}">Tension bus</button><button class="btn sm" data-act="bus-prog" data-pa="${esc(rd.pa)}">Bouton prog.</button><button class="btn sm" data-act="bus-info" data-pa="${esc(rd.pa)}">Infos ETS</button></div>`;
      }
    } else if (t === 'tableau') {
      const info = (scene3d.byName.TAB_Atelier || { userData: {} }).userData.info;
      const n = sim.rt.devices.filter(d => d.kind === 'actionneur' || d.kind === 'infra').length;
      body += `<p class="small" style="margin:8px 0">${esc(info || 'Tableau de répartition')}. ${n} appareil(s) modulaire(s) dans le projet (actionneurs, alimentation, interface).</p><button class="btn sm pri" data-act="pop-bus">Voir la ligne bus</button>`;
    } else if (t === 'bouton_poussoir' || t === 'bouton_scenario' || /^capteur|station|detecteur/.test(t)) {
      const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === name);
      const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
      if (rd && rd.senders.length && rd.kind === 'visu') body += `<div class="screen"><div class="scr-head"><span>${esc(rd.dev.product || 'Écran')}</span><span data-clockmini>${new Date(sim.time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span></div>${senderBlock(rd, true)}</div>`;
      else if (rd && rd.senders.length) body += `<div style="margin-top:8px">${senderBlock(rd, true)}</div>`;
      else if (rd) body += `<p class="small">${esc(rd.pa)} ${devTitle(rd)}</p><div class="kv small"><span>Valeur envoyée</span><span>${esc(E.fmtValue(sim.objVal[rd.dev.objects[0] && rd.dev.objects[0].uid], rd.dev.objects[0] && rd.dev.objects[0].dpt))}</span></div>`;
      else body += `<p class="small">Aucun appareil associé. Associe un appareil à cet objet dans Projet › Appareils.</p>`;
      if (rd) body += CFA.progHtml(rd); // AJOUT CFA : bouton Prog du bouton-poussoir
      if (t === 'detecteur_presence') body += `<div style="margin-top:8px"><button class="btn sm" data-act="presence" data-p="${esc(ud.piece)}">${env.rooms[ud.piece] && env.rooms[ud.piece].presence ? 'Quitter la pièce' : 'Entrer dans la pièce'}</button></div>`;
    } else if (/^FEN_/.test(name)) {
      body += `<div style="margin-top:8px"><button class="btn sm" data-act="window" data-f="${esc(name)}">${env.windows[name] ? 'Fermer la fenêtre' : 'Ouvrir la fenêtre'}</button></div>`;
    } else {
      const ch = chanFor3d(name);
      if (ch) body += `<div class="small" style="margin:6px 0">${esc(ch.rd.pa)} · ${esc(ch.label)}</div>${loadControls(ch)}`;
      else body += `<p class="small">Pas encore associé à une sortie d'actionneur. Choisis la sortie dans Projet › Appareils.</p>`;
    }
    pop.innerHTML = body; el.appendChild(pop);
  }

  // ---------------------------------------------------------------- blocs de commande
  function senderBlock(rd, compact) {
    const keys = rd.senders.map(s => {
      if (s.lg) return CFA.keyHtml(s); // AJOUT CFA : touche Legrand
      const led = s.fb.length || (s.sw && s.sw.W) ? `<span class="led" data-led="${esc(s.uid)}"></span>` : '';
      let b = '';
      if (s.move) b = `<button data-press="${esc(s.uid)}" data-how="up" title="Montée">▲</button><button data-press="${esc(s.uid)}" data-how="stop" title="Stop / pas">■</button><button data-press="${esc(s.uid)}" data-how="down" title="Descente">▼</button>`;
      else if (s.dim) b = `<button data-press="${esc(s.uid)}" data-how="short" title="Appui court : allumer / éteindre">Court</button><button data-hold="${esc(s.uid)}" data-how="longUp" title="Maintenir pour augmenter">+ plus</button><button data-hold="${esc(s.uid)}" data-how="longDown" title="Maintenir pour diminuer">− moins</button>`;
      else b = `<button data-press="${esc(s.uid)}" data-how="short">Appuyer</button>`;
      const mode = s.sw ? ({ toggle: 'inversion', on: 'ON', off: 'OFF' })[s.mode] : (s.move ? 'volet' : s.scene ? 'scène' : '');
      const sl = ['level', 'pos'].filter(r => s[r]).map(r => `<label class="small kslider">${r === 'level' ? 'Valeur' : 'Position'}<input type="range" min="0" max="100" step="5" value="50" data-sval="${esc(s.uid)}" data-srole="${r}" aria-label="${r === 'level' ? 'Valeur' : 'Position'} ${esc(s.label)}"></label>`).join('');
      return `<div class="key"><div class="kl"><span>${esc(s.label)}</span>${led}</div><div class="muted small">${esc(mode)}</div>${CFA.senderGa(s) /* AJOUT CFA : adresses envoyées */}<div class="kb">${b}</div>${sl}</div>`;
    }).join('');
    const ind = rd.indicators.map(o => `<span class="badge"><span class="led" data-ledobj="${esc(o.uid)}"></span> ${esc(o.text)}</span>`).join(' ');
    return `${compact ? '' : ''}<div class="keys">${keys}</div>${ind ? `<div class="row" style="margin-top:6px">${ind}</div>` : ''}`;
  }
  function loadControls(ch) {
    const u = esc(ch.uid);
    if (ch.kind === 'dimmer') return `<div class="tile"><div class="stt" data-st="${u}">${esc(loadStateText(ch))}</div><div></div><div class="ctl"><div class="seg"><button data-visu="${u}" data-v="on">On</button><button data-visu="${u}" data-v="off">Off</button></div><input type="range" min="0" max="100" value="${Math.round(ch.st.level)}" data-visu-level="${u}" aria-label="Niveau"></div></div>`;
    if (ch.kind === 'shutter' || ch.kind === 'bso') return `<div class="tile"><div class="stt" data-st="${u}">${esc(loadStateText(ch))}</div><div></div><div class="ctl"><div class="seg"><button data-visu="${u}" data-v="up">▲</button><button data-visu="${u}" data-v="stop">■</button><button data-visu="${u}" data-v="down">▼</button></div>${ch.roles.pos ? `<input type="range" min="0" max="100" value="${Math.round(ch.st.pos)}" data-visu-pos="${u}" aria-label="Position">` : ''}</div>${ch.kind === 'bso' && ch.roles.slat ? `<div class="ctl"><span class="small muted">Lames</span><input type="range" min="0" max="100" value="${Math.round(ch.st.slat)}" data-visu-slat="${u}" aria-label="Lamelles"></div>` : ''}</div>`;
    return `<div class="tile"><div class="stt" data-st="${u}">${esc(loadStateText(ch))}</div><div></div><div class="ctl"><div class="seg"><button data-visu="${u}" data-v="on">On</button><button data-visu="${u}" data-v="off">Off</button></div></div></div>`;
  }
  function visuSend(ch, what, val) {
    const first = role => (ch.roles[role] || []).map(o => o.links[0]).find(Boolean);
    const go = (role, v) => { const ga = first(role); if (ga) { sim.write(ga, v, 'Visu'); return true; } return false; };
    let ok = false;
    if (what === 'on' || what === 'off') ok = go('switch', what === 'on' ? 1 : 0) || go('level', what === 'on' ? 100 : 0);
    else if (what === 'up' || what === 'down') ok = go('move', what === 'down' ? 1 : 0) || go('pos', what === 'down' ? 100 : 0);
    else if (what === 'stop') ok = go('stop', 1);
    else if (what === 'level') ok = go('level', val) || go('switch', val > 0 ? 1 : 0);
    else if (what === 'pos') ok = go('pos', val);
    else if (what === 'slat') ok = go('slat', val);
    if (!ok) toast('Aucune adresse de groupe liée à cette fonction : la visu ne peut rien envoyer.');
  }

  // ---------------------------------------------------------------- reconstruction
  function rebuild(keepUi) {
    for (const d of S.project.devices) if (d.src === 'sim') d.objects = E.synthObjects(d);
    sim.load(S.project, S.cfg, env);
    diag = E.diagnose(S.project, sim.rt);
    renderAll(keepUi);
    save();
  }

  // ---------------------------------------------------------------- rendu des panneaux
  function renderAll() { renderTop(); renderLeft(); renderRight(); renderMonitorBar(); renderBus(); }
  function renderTop() {
    const T = S.mode === 'apprenti' && trainee((S.session || {}).traineeId); const w = $('#whoChip');
    if (w) { w.hidden = S.mode !== 'apprenti'; w.textContent = T ? traineeName(T) : 'Apprenti non identifié'; }
    $('#projName').textContent = S.project.meta.name;
    $$('#modeSw button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
    // AJOUT CFA : choix « Programme de l'atelier » pour revenir au programme de démonstration après un import
    if (!$('#maqSel option[value="demo-atelier"]')) $('#maqSel').insertAdjacentHTML('beforeend', '<option value="demo-atelier">↺ Recharger le programme de l\'atelier</option>');
    $('#maqSel').value = S.settings.maquette;
  }
  const ICON = {
    piloter: '<path d="M9 11V6a2 2 0 0 1 4 0v5"/><path d="M13 10a2 2 0 0 1 4 0v3"/><path d="M17 12a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.5L4 15a2 2 0 0 1 3.4-2.1L9 15"/>',
    programmer: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8 7.5l3 8M16 7.5l-3 8M8.5 6h7"/>',
    verifier: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9.5"/>',
    depanner: '<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M12 10l1.8-1.8M9 17h6"/>',
    ambiance: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    formateur: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  };
  const NAV = [
    { k: 'piloter', label: 'Piloter', desc: 'Appuie sur les touches comme sur l\'installation, ou clique directement sur la maquette.' },
    { k: 'programmer', label: 'Programmer', desc: 'Le projet ETS : appareils, objets, flags et adresses de groupe. Tout se corrige ici.' },
    { k: 'verifier', label: 'Vérifier', desc: 'Ta mission, les tests de fonctionnement et le diagnostic de la programmation.' },
    { k: 'depanner', label: 'Dépanner', desc: 'Observe le bus, mesure les appareils et trouve les pannes.' },
    { k: 'ambiance', label: 'Ambiance', desc: 'Heure, météo, présence dans les pièces et consommation.' },
    { k: 'formateur', label: 'Formateur', desc: 'Préparer l\'exercice : consigne, tests, bibliothèque et pannes.', formateur: true },
  ];
  const svgIcon = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  function navBadge(k) {
    if (k === 'verifier') {
      const R = S.cfg.results; const ko = R ? R.filter(r => !r.ok).length : 0;
      const err = (isFormateur() || S.settings.diagApprenti) ? diag.filter(d => d.sev === 'erreur').length : 0;
      return ko + err;
    }
    if (k === 'depanner') return sessionFaults().filter(f => !S.cfg.answers.some(a => a.ok && a.fault === f.id)).length;
    return 0;
  }
  function renderPanel() {
    const legacy = { projet: 'programmer', exo: 'verifier', diag: 'verifier', pannes: 'formateur' };
    if (S.ui.left && legacy[S.ui.left]) { S.ui.nav = legacy[S.ui.left]; S.ui.left = null; }
    const items = NAV.filter(n => !n.formateur || isFormateur());
    if (!items.some(n => n.k === S.ui.nav)) S.ui.nav = 'piloter';
    document.body.dataset.nav = S.ui.nav;
    $('#rail').innerHTML = items.map(n => { const bd = navBadge(n.k); return `<button style="--c:var(--c-${n.k})" class="${S.ui.nav === n.k ? 'on' : ''}" data-nav="${n.k}" aria-current="${S.ui.nav === n.k ? 'page' : 'false'}">${svgIcon(n.k)}<span>${n.label}</span>${bd ? `<i class="nb">${bd}</i>` : ''}</button>`; }).join('');
    const cur = NAV.find(n => n.k === S.ui.nav);
    let sub = '';
    if (S.ui.nav === 'programmer') sub = segHtml([['appareils', 'Appareils'], ['adresses', 'Adresses'], ['maquette', 'Liens 3D'], ['ajouter', 'Ajouter']], S.ui.projTab, 'proj');
    if (S.ui.nav === 'formateur') sub = segHtml([['exercice', 'Exercice'], ['biblio', 'Bibliothèque'], ['pannes', 'Pannes'], ['suivi', 'Suivi'], ['reglages', 'Réglages']], S.ui.fTab || 'exercice', 'ftab');
    $('#phead').innerHTML = `<div class="phrow"><span class="picon">${svgIcon(cur.k)}</span><div><h2 class="ptitle">${cur.label}</h2><p class="small pdesc">${esc(cur.desc)}</p></div></div>${sub}`;
    const b = $('#panelBody'); const st = b.scrollTop;
    let h = '';
    switch (S.ui.nav) {
      case 'piloter': h = viewMissionBanner() + viewCommandes(); break;
      case 'programmer': h = viewProjet(); break;
      case 'verifier': h = viewMission(false) + exoCorrection() + viewTests(false) + ((isFormateur() || S.settings.diagApprenti) ? `<h2>Diagnostic de la programmation</h2>${viewDiag()}` : '') + viewEvaluation(); break;
      case 'depanner': h = viewDepanner(); break;
      case 'ambiance': h = viewEnv() + viewEnergie(); break;
      case 'formateur': {
        const f = S.ui.fTab || 'exercice';
        if (f === 'exercice') h = viewMission(true) + viewTests(true) + viewEvalCfg();
        else if (f === 'suivi') h = viewSuivi();
        else if (f === 'biblio') h = viewLibrary(true);
        else if (f === 'pannes') h = viewPannes();
        else h = viewReglages();
        break;
      }
      default: break;
    }
    h = CFA.panelTop(S) + h; // AJOUT CFA : état de la programmation ETS
    b.innerHTML = h; b.scrollTop = st;
  }
  const renderLeft = renderPanel;
  function renderRight() { renderPanel(); }
  function segHtml(items, cur, attr) { return `<div class="seg wide">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-${attr}="${k}">${l}</button>`).join('')}</div>`; }
  function viewMissionBanner() {
    const X = S.cfg.exercise; if (!X || !X.title) return '';
    const R = S.cfg.results; const ok = R ? R.filter(r => r.ok).length : null;
    return `<div class="mission" data-nav="verifier" role="button" tabindex="0"><span class="muted small">Mission en cours</span><b>${esc(X.title)}</b><span class="small">${R ? `${ok} / ${R.length} tests réussis` : `${X.tests.length} test(s) à valider`} · voir Vérifier</span></div>`;
  }
  function viewMission(edit) {
    const X = S.cfg.exercise;
    if (edit) return `<label class="f">Titre de l'exercice</label><input type="text" data-exo="title" value="${esc(X.title)}" style="width:100%"><label class="f">Consigne affichée à l'apprenti</label><textarea data-exo="consigne" style="min-height:120px">${esc(X.consigne)}</textarea>`;
    return `<details class="card" ${S.ui.consOpen === false ? '' : 'open'} data-cons><summary>${esc(X.title || 'Exercice')}</summary><p style="white-space:pre-wrap;margin:8px 0 0">${esc(X.consigne || 'Pas de consigne pour cet exercice.')}</p></details>`;
  }
  function viewTests(edit) {
    const X = S.cfg.exercise; const R = S.cfg.results;
    let h = `<h2>Tests de fonctionnement</h2><div class="row" style="margin-bottom:8px"><button class="btn pri" data-act="run-tests" ${X.tests.length ? '' : 'disabled'}>Lancer les tests</button>${R ? '<button class="btn" data-act="report">Exporter le compte rendu</button>' : ''}</div>`;
    if (!X.tests.length) h += `<div class="empty">${edit ? 'Aucun test. Ajoute un test ou charge un exercice de la bibliothèque.' : 'Ton formateur n\'a pas encore défini de test.'}</div>`;
    if (R) { const ok = R.filter(r => r.ok).length; h += `<div class="score"><span class="big">${Math.round(ok / R.length * 100)} %</span><span class="muted small">${ok} / ${R.length} réussis · ${fmtTime(S.cfg.resultsAt)}</span></div>`; }
    h += X.tests.map((t, i) => {
      const r = R && R[i];
      return `<div class="test ${r ? (r.ok ? 'ok' : 'ko') : ''}"><div class="row between"><b>${i + 1}. ${esc(t.label)}</b>${r ? `<span class="${r.ok ? 'res-ok' : 'res-ko'}">${r.ok ? 'Réussi' : 'Échec'}</span>` : ''}</div>
        <div class="muted small">${esc(testText(t))}${r && !r.ok ? ` · obtenu : ${esc(r.got)}` : ''}</div>
        ${edit ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-act="test-edit" data-i="${i}">Modifier</button><button class="btn sm danger" data-act="test-del" data-i="${i}">Supprimer</button></div>` : ''}</div>`;
    }).join('');
    if (edit) h += `<button class="btn" data-act="test-new" style="margin-top:8px">Ajouter un test</button>`;
    return h;
  }
  function sessionFaults() { return (S.cfg.faults || []).filter(f => f.active !== false || f.resolved); }
  function viewDepanner() {
    const nf = sessionFaults().length;
    let h = `<div class="card"><b>Outils</b><ol class="small steps"><li>Ouvre la vue <a href="#" data-v="bus">Ligne bus</a> : chaque télégramme allume l'émetteur en orange et les récepteurs en vert.</li><li>Clique sur un appareil pour mesurer la tension bus, appuyer sur son bouton de programmation et lire ses infos ETS.</li><li>Ouvre le moniteur de bus en bas de l'écran pour lire les télégrammes un par un.</li></ol><button class="btn pri sm" data-v="bus">Afficher la ligne bus</button></div>`;
    h += `<h2>Recherche de pannes</h2>`;
    if (!nf) return h + `<div class="empty">Aucune panne en cours.${isFormateur() ? ' Ajoute-en dans Formateur › Pannes.' : ''}</div>`;
    const found = sessionFaults().filter(f => S.cfg.answers.some(a => a.ok && a.fault === f.id)).length;
    h += `<div class="card"><b>${found} / ${nf} panne(s) trouvée(s)</b><div class="progress"><span style="width:${Math.round(found / nf * 100)}%"></span></div>
      <label class="f">Appareil en cause</label><select id="ansDev" style="width:100%">${sim.rt.devices.filter(d => d.kind !== 'infra').map(d => `<option value="${esc(d.pa)}">${esc(d.pa)} · ${devTitle(d)}</option>`).join('')}</select>
      <label class="f">Type de panne</label><select id="ansType" style="width:100%">${Object.entries(FAULT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <label class="f">Ce que tu as observé</label><input type="text" id="ansWhy" placeholder="Mesure, télégramme, comportement…" style="width:100%">
      <button class="btn pri sm" data-act="answer" style="margin-top:8px">Valider le diagnostic</button></div>`;
    h += S.cfg.answers.slice().reverse().map(a => `<div class="small" style="margin-top:6px"><span class="${a.ok ? 'res-ok' : 'res-ko'}">${a.ok ? 'Juste' : 'Faux'}</span> · ${esc(a.pa)} · ${esc(FAULT_TYPES[a.type])}${a.why ? ` · « ${esc(a.why)} »` : ''} <span class="muted">${fmtTime(a.at)}</span></div>`).join('');
    return h;
  }
  // ================= ÉVALUATION CCF ET SUIVI DES APPRENTIS =================
  // Compétences du référentiel BP Électricien (annexes 2024) mobilisées par le simulateur
  const COMP = {
    C7: { label: 'Contrôler les caractéristiques de l\'installation', ep: 'E2', how: 'Mesures faites sur l\'appareil en cause avant de poser le diagnostic' },
    C8: { label: 'Régler, paramétrer les matériels de l\'installation', ep: 'E2', how: 'Programmation conforme au corrigé (adresses, flags, DPT)' },
    C9: { label: 'Valider le fonctionnement de l\'installation', ep: 'E2', how: 'Tests de fonctionnement réussis' },
    C10: { label: 'Diagnostiquer un dysfonctionnement', ep: 'E3', how: 'Pannes identifiées, avec pénalité pour les mauvaises réponses' },
    C11: { label: 'Remplacer un matériel électrique', ep: 'E3', how: 'Appareil remplacé ou reprogrammé à bon escient' },
    C12: { label: 'Communiquer entre professionnels sur l\'opération', ep: 'E3', how: 'Diagnostics justifiés par une observation écrite' },
  };
  const LEVELS = [[0.25, 'Non maîtrisé', '−−'], [0.5, 'Insuffisamment maîtrisé', '−'], [0.75, 'Maîtrisé', '+'], [1.01, 'Bien maîtrisé', '++']];
  const levelOf = sc => (sc == null ? null : LEVELS.find(l => sc < l[0]));
  const clamp01 = x => Math.max(0, Math.min(1, x));
  function evaluate(runTests = true) {
    const X = S.cfg.exercise; const out = {}; const det = {};
    if (X.tests.length && runTests) { const w = JSON.stringify(env.weather); S.cfg.results = E.runTests(sim, X.tests, env); Object.assign(env.weather, JSON.parse(w)); S.cfg.resultsAt = Date.now(); }
    const R = S.cfg.results;
    if (R && R.length) { const ok = R.filter(r => r.ok).length; out.C9 = ok / R.length; det.C9 = `${ok} / ${R.length} tests réussis`; }
    const df = diffRef();
    if (df) { const n0 = Math.max(S.cfg.diffStart || 0, (S.cfg.sabotage || []).length, df.length); out.C8 = n0 ? clamp01((n0 - df.length) / n0) : (df.length ? 0 : 1); det.C8 = `${df.length} écart(s) restant(s) sur ${n0}`; }
    const F = sessionFaults(); const ans = S.cfg.answers || []; const meas = S.cfg.measures || []; const rep = S.cfg.repairs || [];
    if (F.length) {
      const foundF = F.filter(f => ans.some(a => a.ok && a.fault === f.id)); const wrong = ans.filter(a => !a.ok).length;
      out.C10 = clamp01((foundF.length - 0.25 * wrong) / F.length); det.C10 = `${foundF.length} / ${F.length} panne(s) trouvée(s), ${wrong} réponse(s) fausse(s)`;
      const just = foundF.filter(f => { const a = ans.find(x => x.ok && x.fault === f.id); return a && (a.why || '').trim().length >= 15; }).length;
      out.C12 = foundF.length ? just / foundF.length : 0; det.C12 = `${just} diagnostic(s) justifié(s) sur ${foundF.length}`;
      const measured = foundF.filter(f => { const a = ans.find(x => x.ok && x.fault === f.id); return meas.some(m => m.pa === faultTargetPa(f) && m.at <= a.at); }).length;
      out.C7 = foundF.length ? measured / foundF.length : 0; det.C7 = `mesure faite avant ${measured} diagnostic(s) sur ${foundF.length}`;
      const need = F.filter(f => f.type === 'device_dead' || f.type === 'unprogrammed');
      if (need.length || rep.length) {
        const good = need.filter(f => f.resolved).length; const bad = rep.filter(r => !r.ok).length;
        out.C11 = need.length ? clamp01((good - 0.5 * bad) / need.length) : (bad ? 0 : null); det.C11 = `${good} / ${need.length} remise(s) en état, ${bad} intervention(s) inutile(s)`;
      }
    }
    const W = X.weights || {}; const off = X.compOff || {};
    let sw = 0, st = 0;
    for (const [k, v] of Object.entries(out)) { if (v == null || off[k]) continue; const w = W[k] != null ? +W[k] : 1; sw += w; st += w * v; }
    const note = sw ? Math.round(st / sw * 20 * 2) / 2 : null;
    return { comp: out, det, note };
  }
  function evalGrid(ev, showNote) {
    const rows = Object.keys(COMP).filter(k => ev.comp[k] != null && !((S.cfg.exercise.compOff || {})[k])).map(k => {
      const L = levelOf(ev.comp[k]);
      return `<tr><td><b>${k}</b> <span class="muted">${COMP[k].ep}</span></td><td>${esc(COMP[k].label)}<div class="muted">${esc(ev.det[k] || '')}</div></td><td><span class="lvl l${LEVELS.indexOf(L)}">${L[2]}</span> ${L[1]}</td></tr>`;
    }).join('');
    return `<table class="t evalt"><thead><tr><th>Comp.</th><th>Intitulé du référentiel</th><th>Niveau</th></tr></thead><tbody>${rows || '<tr><td colspan="3">Aucune compétence évaluable : ajoute des tests, un corrigé ou des pannes.</td></tr>'}</tbody></table>${showNote && ev.note != null ? `<div class="score"><span class="big">${String(ev.note).replace('.', ',')} / 20</span><span class="muted small">note proposée, à valider par le formateur</span></div>` : ''}`;
  }
  const trainee = id => (S.trainees || []).find(t => t.id === id);
  const traineeName = t => (t ? `${t.prenom} ${t.nom}`.trim() : 'Anonyme');
  function viewEvaluation() {
    const T = trainee((S.session || {}).traineeId);
    return `<h2>Évaluation</h2><div class="card"><p class="small" style="margin:0 0 8px">${T ? `Apprenti : <b>${esc(traineeName(T))}</b>${T.groupe ? ` (${esc(T.groupe)})` : ''}` : 'Aucun apprenti identifié sur ce poste.'}</p>
      <p class="muted small" style="margin:0 0 8px">Quand tu as terminé, enregistre ton évaluation : les tests sont relancés et tes compétences sont calculées.</p>
      <button class="btn pri" data-act="eval-save">Terminer et enregistrer l'évaluation</button></div>`;
  }
  function saveEvaluation() {
    const ev = evaluate(true); const T = trainee((S.session || {}).traineeId);
    const X = S.cfg.exercise; const F = sessionFaults();
    const entry = {
      id: `e${Date.now()}`, traineeId: T ? T.id : null, nom: T ? T.nom : '', prenom: T ? T.prenom : (isFormateur() ? 'Essai formateur' : 'Anonyme'), groupe: T ? T.groupe : '',
      exo: X.title, projet: S.project.meta.name, date: Date.now(), duree: S.session && S.session.start ? Math.round((Date.now() - S.session.start) / 60000) : null,
      comp: ev.comp, det: ev.det, note: ev.note, poste: S.settings.poste || '',
      tests: S.cfg.results ? { ok: S.cfg.results.filter(r => r.ok).length, total: S.cfg.results.length } : null,
      pannes: F.length ? { total: F.length, trouvees: F.filter(f => (S.cfg.answers || []).some(a => a.ok && a.fault === f.id)).length, fausses: (S.cfg.answers || []).filter(a => !a.ok).length } : null,
      reponses: (S.cfg.answers || []).map(a => ({ pa: a.pa, type: a.type, why: a.why, ok: a.ok })),
    };
    (S.history = S.history || []).push(entry); save(); renderPanel();
    const show = isFormateur() || S.settings.showNote;
    modal(`<h2>Évaluation enregistrée</h2><p class="small">${esc(traineeName(T))} · ${esc(X.title)} · ${new Date().toLocaleString('fr-FR')}</p>${evalGrid(ev, show)}
      <div class="row" style="margin-top:14px"><button class="btn" id="evExp">Exporter mon relevé</button><button class="btn pri" id="evOk">Fermer</button></div>`, (m, close) => {
      $('#evOk', m).onclick = close;
      $('#evExp', m).onclick = () => offerFile(`releve_${san2(traineeName(T))}_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ type: 'releve-simulateur-knx', v: 1, trainees: T ? [T] : [], history: [entry] }, null, 1));
    });
  }
  const san2 = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
  // ---- séance d'un apprenti
  function snapshotBase() { S.cfg.exoBase = { project: JSON.parse(JSON.stringify(S.project)), faults: JSON.parse(JSON.stringify(S.cfg.faults || [])) }; }
  function startSession(t) {
    if (S.cfg.exoBase) {
      S.project = JSON.parse(JSON.stringify(S.cfg.exoBase.project));
      S.cfg.faults = JSON.parse(JSON.stringify(S.cfg.exoBase.faults)).map(f => ({ ...f, active: f.active !== false || !!f.resolved, resolved: undefined }));
    }
    Object.assign(S.cfg, { answers: [], measures: [], repairs: [], results: null });
    S.session = { traineeId: t ? t.id : null, start: Date.now() };
    monRows.length = 0; monDirty = true; busMeas = {}; sim.prog = {};
    rebuild(); sim.resetStates(); applyFaults();
    if (S.settings.maquette === 'auto') scene3d.loadAuto(false);
    S.ui.nav = 'piloter'; renderAll(); save();
    toast(t ? `Bonne séance, ${t.prenom || t.nom} !` : 'Séance démarrée.');
  }
  function whoModal(onDone) {
    const L = (S.trainees || []).slice().sort((a, b) => `${a.groupe}${a.nom}`.localeCompare(`${b.groupe}${b.nom}`));
    modal(`<h2>Qui travaille sur ce poste ?</h2>
      ${L.length ? `<label class="f">Choisis ton nom</label><select id="wSel" style="width:100%"><option value="">—</option>${L.map(t => `<option value="${esc(t.id)}">${esc(t.nom)} ${esc(t.prenom)}${t.groupe ? ` · ${esc(t.groupe)}` : ''}</option>`).join('')}</select><p class="muted small" style="margin:10px 0 4px">ou inscris-toi :</p>` : ''}
      <div class="row"><input type="text" id="wNom" placeholder="Nom" style="flex:1"><input type="text" id="wPre" placeholder="Prénom" style="flex:1"></div>
      <input type="text" id="wGrp" placeholder="Groupe (ex. BP1 A)" style="width:100%;margin-top:8px" value="${esc((L[0] || {}).groupe || '')}">
      <div class="row" style="margin-top:14px"><button class="btn pri" id="wOk">Commencer</button><button class="btn" id="wNo">Continuer sans nom</button></div>`, (m, close) => {
      $('#wNo', m).onclick = () => { close(); onDone(null); };
      $('#wOk', m).onclick = () => {
        const id = ($('#wSel', m) || {}).value; let t = id && trainee(id);
        if (!t) {
          const nom = $('#wNom', m).value.trim(), prenom = $('#wPre', m).value.trim();
          if (!nom && !prenom) { toast('Choisis ton nom dans la liste ou inscris-toi.'); return; }
          t = { id: `a${Date.now()}`, nom: nom.toUpperCase(), prenom, groupe: $('#wGrp', m).value.trim() }; (S.trainees = S.trainees || []).push(t);
        }
        close(); onDone(t);
      };
    });
  }
  // ---- vue Formateur › Suivi
  function viewSuivi() {
    const H = (S.history || []).slice().sort((a, b) => b.date - a.date);
    const groups = [...new Set((S.trainees || []).map(t => t.groupe).concat(H.map(h => h.groupe)).filter(Boolean))].sort();
    const g = S.ui.sGroup || ''; const HF = H.filter(h => !g || h.groupe === g);
    const T = (S.trainees || []).filter(t => !g || t.groupe === g).sort((a, b) => a.nom.localeCompare(b.nom));
    let h = `<div class="row" style="margin-bottom:10px"><select data-sgroup="1"><option value="">Tous les groupes</option>${groups.map(x => `<option ${x === g ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <button class="btn sm" data-act="hist-csv">Exporter les notes (CSV)</button><button class="btn sm" data-act="hist-import">Importer des relevés</button><button class="btn sm" data-act="hist-export">Tout exporter</button></div>`;
    h += `<h2>Évaluations (${HF.length})</h2>`;
    h += HF.length ? `<div style="overflow-x:auto"><table class="t"><thead><tr><th>Date</th><th>Apprenti</th><th>Exercice</th><th>Note</th><th>Compétences</th><th></th></tr></thead><tbody>${HF.map(e => `<tr><td>${new Date(e.date).toLocaleDateString('fr-FR')}<div class="muted">${new Date(e.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div></td><td><b>${esc(e.nom)} ${esc(e.prenom)}</b><div class="muted">${esc(e.groupe || '')}</div></td><td>${esc(e.exo)}</td><td><b>${e.note != null ? String(e.note).replace('.', ',') : '—'}</b></td><td>${Object.keys(COMP).filter(k => e.comp[k] != null).map(k => { const L = levelOf(e.comp[k]); return `<span class="lvl l${LEVELS.indexOf(L)}" title="${k} ${esc(COMP[k].label)} : ${L[1]}">${k} ${L[2]}</span>`; }).join(' ')}</td><td><button class="btn sm" data-act="hist-fiche" data-id="${e.id}">Fiche</button><button class="btn sm danger" data-act="hist-del" data-id="${e.id}" aria-label="Supprimer">×</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Aucune évaluation enregistrée. Les apprentis enregistrent la leur depuis Vérifier.</div>';
    h += `<h2>Apprentis (${T.length})</h2><div class="card"><div class="row"><input type="text" id="tNom" placeholder="Nom" style="flex:1"><input type="text" id="tPre" placeholder="Prénom" style="flex:1"><input type="text" id="tGrp" placeholder="Groupe" style="width:90px" value="${esc(g)}"><button class="btn sm pri" data-act="tr-add">Ajouter</button></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-act="tr-csv">Importer une liste (CSV Nom;Prénom;Groupe)</button></div></div>
      ${T.map(t => { const n = (S.history || []).filter(e => e.traineeId === t.id && e.note != null); const moy = n.length ? Math.round(n.reduce((a, e) => a + e.note, 0) / n.length * 2) / 2 : null; return `<div class="li" style="cursor:default"><span class="t"><b>${esc(t.nom)} ${esc(t.prenom)}</b><span class="muted small">${esc(t.groupe || 'sans groupe')} · ${n.length} évaluation(s)${moy != null ? ` · moyenne ${String(moy).replace('.', ',')}/20` : ''}</span></span><button class="btn sm danger" data-act="tr-del" data-id="${t.id}" aria-label="Retirer">×</button></div>`; }).join('')}`;
    return h;
  }
  function viewEvalCfg() {
    const X = S.cfg.exercise; const W = X.weights || {}; const off = X.compOff || {}; const ev = evaluate(false);
    return `<h2>Évaluation CCF</h2><div class="card"><p class="muted small" style="margin:0 0 8px">Compétences du BP Électricien évaluées automatiquement dans cet exercice. Décoche celles que tu ne veux pas noter et ajuste leur poids.</p>
      <table class="t"><thead><tr><th></th><th>Compétence</th><th>Poids</th></tr></thead><tbody>${Object.entries(COMP).map(([k, c]) => `<tr><td><input type="checkbox" data-compon="${k}" ${off[k] ? '' : 'checked'} aria-label="Évaluer ${k}"></td><td><b>${k}</b> ${esc(c.label)} <span class="muted">(${c.ep})</span><div class="muted">${esc(c.how)}${ev.comp[k] == null ? ' · non évaluable pour l\'instant' : ''}</div></td><td><input type="number" min="0" max="5" step="0.5" value="${W[k] != null ? W[k] : 1}" data-compw="${k}" style="width:56px"></td></tr>`).join('')}</tbody></table>
      <label class="row small" style="margin-top:8px"><input type="checkbox" data-act="show-note" ${S.settings.showNote ? 'checked' : ''}> Afficher la note proposée à l'apprenti</label></div>`;
  }
  function ficheHtml(e) {
    const rows = Object.keys(COMP).filter(k => e.comp[k] != null).map(k => { const L = levelOf(e.comp[k]); return `<tr><td>${k}</td><td>${COMP[k].label}<br><small>${(e.det || {})[k] || ''}</small></td><td>${COMP[k].ep}</td>${LEVELS.map(l => `<td style="text-align:center">${l === L ? '✕' : ''}</td>`).join('')}</tr>`; }).join('');
    return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Fiche d'évaluation – ${e.nom} ${e.prenom}</title><style>body{font:14px/1.45 "Segoe UI",Arial,sans-serif;margin:32px;color:#1c2226}h1{font-size:20px}table{border-collapse:collapse;width:100%;margin-top:12px}td,th{border:1px solid #9aa7ad;padding:6px 8px;vertical-align:top}th{background:#e6eae8}.note{font-size:22px;font-weight:600;margin-top:16px}small{color:#5b666c}</style></head><body>
      <h1>Fiche d'évaluation – simulateur KNX</h1><p><b>Apprenti :</b> ${e.nom} ${e.prenom} ${e.groupe ? `(${e.groupe})` : ''}<br><b>Exercice :</b> ${e.exo}<br><b>Projet :</b> ${e.projet || ''}<br><b>Date :</b> ${new Date(e.date).toLocaleString('fr-FR')}${e.duree != null ? ` · durée ${e.duree} min` : ''}</p>
      <table><thead><tr><th>Comp.</th><th>Intitulé (référentiel BP Électricien)</th><th>Épreuve</th>${LEVELS.map(l => `<th>${l[1]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      ${e.note != null ? `<p class="note">Note proposée : ${String(e.note).replace('.', ',')} / 20</p>` : ''}
      ${(e.reponses || []).length ? `<h2 style="font-size:16px">Diagnostics proposés</h2><ul>${e.reponses.map(a => `<li>${a.ok ? 'Juste' : 'Faux'} – ${a.pa} – ${FAULT_TYPES[a.type] || a.type}${a.why ? ` : « ${a.why} »` : ''}</li>`).join('')}</ul>` : ''}
      <p style="margin-top:28px"><b>Appréciation et visa du formateur :</b></p><div style="border:1px solid #9aa7ad;height:90px"></div></body></html>`;
  }
  function viewReglages() {
    return `<div class="card"><b>Mode apprenti</b><label class="row small" style="margin-top:6px"><input type="checkbox" data-act="diag-appr" ${S.settings.diagApprenti ? 'checked' : ''}> Montrer le diagnostic automatique aux apprentis</label>
        <label class="row small"><input type="checkbox" data-act="show-note" ${S.settings.showNote ? 'checked' : ''}> Afficher la note proposée à l'apprenti</label>
        <label class="f">Nom de ce poste (apparaît dans les relevés)</label><input type="text" data-poste="1" value="${esc(S.settings.poste || '')}" placeholder="ex. PC 3 atelier"></div>
      <div class="card"><b>Exercice de référence</b><p class="muted small" style="margin:4px 0 8px">Chaque nouvel apprenti repart de l'état mémorisé ici : projet et pannes. Il est mémorisé automatiquement quand tu passes en mode apprenti.</p><button class="btn sm" data-act="base-save">Mémoriser l'état actuel</button></div>
      <div class="card"><b>Code formateur</b><div class="row" style="margin-top:6px"><input type="password" id="newPin" placeholder="Nouveau code" inputmode="numeric"><button class="btn sm" data-act="pin-save">Changer</button></div></div>
      <div class="card"><b>Projet</b><div class="row" style="margin-top:6px"><button class="btn sm" data-act="newproj">Créer un projet vierge</button><button class="btn sm danger" data-act="save-reset">Revenir à la démonstration</button></div></div>`;
  }

  // ---- Projet
  function viewProjet() {
    const sub = S.ui.projTab;
    let h = `<div class="muted small" style="margin-bottom:8px"><b>${esc(S.project.meta.name)}</b> · ${esc(S.project.meta.ets)} · ${S.project.devices.length} appareils · ${Object.keys(S.project.gas).length} adresses</div>`;
    if (sub === 'appareils') h += S.ui.dev ? viewDevice(S.ui.dev) : viewDevices();
    else if (sub === 'adresses') h += viewGas();
    else if (sub === 'ajouter') h += viewAdd();
    else h += viewAssoc();
    return h;
  }
  function viewDevices() {
    const groups = {};
    sim.rt.devices.forEach(rd => (groups[rd.kind] = groups[rd.kind] || []).push(rd));
    const order = ['actionneur', 'bouton', 'visu', 'capteur', 'logique', 'autre', 'infra'];
    return order.filter(k => groups[k]).map(k => `<h2>${KIND_LABEL[k]}s</h2><div class="list">${groups[k].map(rd => {
      const nl = rd.dev.objects.filter(o => o.links.length).length;
      const a3 = rd.kind === 'actionneur' ? rd.chans.filter(c => S.cfg.assoc[c.uid]).length + '/' + rd.chans.length + ' en 3D' : (S.cfg.devAssoc[rd.pa] ? '3D' : '');
      const errs = diag.filter(d => d.sev === 'erreur' && (d.pas || []).includes(rd.pa)).length;
      return `<div class="li" data-dev="${esc(rd.pa)}" tabindex="0"><span class="pa">${esc(rd.pa)}</span><span class="t"><b>${devTitle(rd)}</b><span class="muted small">${esc(rd.dev.manufacturer || '')} ${esc(rd.dev.product !== rd.dev.name ? rd.dev.product : '')}</span></span>${rd.dev.src === 'sim' ? '<span class="badge sim">simulé</span>' : ''}${errs ? `<span class="badge" style="color:var(--err)">${errs} err.</span>` : ''}<span class="badge">${nl} liés${a3 ? ' · ' + a3 : ''}</span></div>`;
    }).join('')}</div>`).join('') || '<div class="empty">Aucun appareil. Importe un projet ETS ou ajoute des appareils simulés.</div>';
  }
  function objects3d(types) {
    const ids = Object.values(scene3d.loads || {}).filter(l => types.includes(l.type)).map(l => l.id);
    Object.values(scene3d.byName).forEach(o => { if (types.includes(o.userData.knx_type) && !scene3d.loads[o.name] && !/_TABLIER$|_COFFRE$/.test(o.name)) ids.push(o.name); });
    return ids.filter((v, i, a) => v && a.indexOf(v) === i).sort();
  }
  function viewDevice(pa) {
    const rd = sim.rt.devices.find(d => d.pa === pa);
    if (!rd) { S.ui.dev = null; return viewDevices(); }
    const d = rd.dev; const F = isFormateur();
    let h = `<button class="btn sm" data-act="devback">‹ Retour</button>
      <h2 style="margin-top:10px">${esc(rd.pa)} · ${devTitle(rd)}</h2>
      <div class="muted small">${esc(d.manufacturer || '')} · ${esc(d.product || '')} ${d.order ? `(${esc(d.order)})` : ''}${d.app ? ` · ${esc(d.app)}` : ''}${d.room ? ` · ${esc(d.room)}` : ''}</div>
      <label class="f">Nom</label><input type="text" value="${esc(d.name)}" data-devname="${esc(pa)}" style="width:100%">
      <label class="f">Rôle dans la simulation</label>
      <select data-devkind="${esc(pa)}" ${d.src === 'sim' ? 'disabled' : ''}>${['actionneur', 'bouton', 'visu', 'infra', 'autre'].map(k => `<option value="${k}" ${rd.kind === k ? 'selected' : ''}>${KIND_LABEL[k]}</option>`).join('')}${d.src === 'sim' ? `<option selected>${KIND_LABEL[rd.kind]}</option>` : ''}</select>`;
    h += CFA.deviceHtml(rd); // AJOUT CFA : programmation ETS + paramètres Legrand
    if (rd.kind === 'actionneur') {
      const mods = objects3d(['module_knx']);
      if (mods.length) h += `<label class="f">Module dans le tableau</label><select data-devassoc="${esc(pa)}" style="width:100%"><option value="">— aucun —</option>${mods.map(n => `<option ${S.cfg.devAssoc[pa] === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
      h += `<h2>Sorties</h2>`;
      if (!rd.chans.length) h += `<div class="empty">Aucune sortie utilisée : lie au moins un objet de commande à une adresse de groupe.</div>`;
      for (const ch of rd.chans) {
        const types = LOAD_COMPAT[ch.kind] || [];
        const opts = objects3d(types);
        const p = ch.params;
        h += `<div class="card"><div class="row between"><b>${esc(ch.label)}</b><span class="badge">${CHAN_LABEL[ch.kind]}</span></div>
          <div class="muted small" data-st="${esc(ch.uid)}">${esc(loadStateText(ch))}</div>
          <label class="f">Objet de la maquette</label><select data-assoc="${esc(ch.uid)}" style="width:100%"><option value="">— aucun —</option>${opts.map(n => `<option ${S.cfg.assoc[ch.uid] === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          ${ch.kind === 'shutter' || ch.kind === 'bso' ? `<div class="row" style="margin-top:6px"><label class="small">Temps de course (s) <input type="number" min="2" max="120" value="${p.travel}" data-lp="${esc(ch.uid)}" data-k="travel" style="width:64px"></label>${ch.kind === 'bso' ? `<label class="small">Lames (s) <input type="number" min="0.5" max="10" step="0.5" value="${p.slatTime}" data-lp="${esc(ch.uid)}" data-k="slatTime" style="width:56px"></label>` : ''}</div>` : ''}
          ${ch.kind === 'dimmer' ? `<div class="row" style="margin-top:6px"><label class="small">Variation 0→100 % (s) <input type="number" min="1" max="30" value="${p.dimTime}" data-lp="${esc(ch.uid)}" data-k="dimTime" style="width:56px"></label></div>` : ''}
          <div class="row" style="margin-top:6px"><label class="small">Puissance (W) <input type="number" min="0" max="5000" value="${p.power ?? ''}" placeholder="auto" data-lp="${esc(ch.uid)}" data-k="power" style="width:72px"></label></div></div>`;
      }
    } else if (rd.kind !== 'infra') {
      const types = rd.kind === 'capteur' ? ['capteur_temperature', 'capteur_luminosite', 'station_meteo', 'detecteur_presence'] : ['bouton_poussoir', 'bouton_scenario'];
      h += `<label class="f">Objet de la maquette</label><select data-devassoc="${esc(pa)}" style="width:100%"><option value="">— aucun —</option>${objects3d(types).map(n => `<option ${S.cfg.devAssoc[pa] === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
      if (rd.senders.length) {
        h += `<h2>Touches</h2>`;
        for (const s of rd.senders) {
          h += `<div class="card"><div class="row between"><b>${esc(s.label)}</b>${s.sw && !s.lg /* AJOUT CFA */ ? `<select data-mode="${esc(s.uid)}">${[['toggle', 'Inversion'], ['on', 'ON seul'], ['off', 'OFF seul']].map(([v, l]) => `<option value="${v}" ${s.mode === v ? 'selected' : ''}>${l}${s.autoMode === v ? ' (déduit)' : ''}</option>`).join('')}</select>` : ''}</div>
            <div class="muted small">Émet sur ${s.objs.map(o => esc(o.links[0] || 'aucune adresse')).join(', ')}${s.fb.length ? ` · état reçu sur ${s.fb.map(o => esc(o.links.join(', '))).join(', ')}` : ''}</div></div>`;
        }
      }
    }
    if (d.src === 'sim') h += simConfigForm(d);
    // objets
    const objs = d.objects;
    if (/griesser/i.test(d.manufacturer || '') && objs.some(o => /^GO\d+/i.test(o.text))) h += `<div class="sev avert" style="cursor:default;margin-top:12px"><b>Objets génériques Griesser</b><span class="muted small">Cet actionneur est configuré par l'application Griesser intégrée à ETS : ses objets portent des noms génériques. Indique le rôle de chaque objet lié (montée / descente, stop, position, lamelles…) dans la colonne Objet pour que la simulation le pilote correctement.</span></div>`;
    h += `<h2>Objets de communication</h2><p class="muted small">Première adresse = adresse d'émission. Sépare les adresses par des virgules. Flags : C communication, L lecture, E écriture, T transmission, A actualisation.</p>
      <div style="overflow-x:auto"><table class="t"><thead><tr><th>N°</th><th>Objet</th><th>DPT</th><th>Flags</th><th>Adresses</th></tr></thead><tbody>
      ${objs.map(o => `<tr><td>${o.num ?? ''}</td><td><b>${esc(o.text)}</b><div class="muted">${esc(o.fn || '')}</div>${d.src === 'sim' ? `<span class="badge">${esc(ROLE_LABEL[o.role] || o.role)}</span>` : `<select data-role="${esc(o.uid)}" aria-label="Rôle de l'objet" style="font-size:11px;margin-top:2px">${Object.entries(ROLE_LABEL).map(([k, l]) => `<option value="${k}" ${o.role === k ? 'selected' : ''}>${l}${!o.roleOverride && o.role === k ? ' (auto)' : ''}</option>`).join('')}</select>`}</td><td>${esc(o.dpt || '')}<div class="muted">${esc(o.size)}</div></td>
        <td><div class="flags">${['C', 'R', 'W', 'T', 'U'].map(f => `<label>${({ C: 'C', R: 'L', W: 'E', T: 'T', U: 'A' })[f]}<input type="checkbox" ${o[f] ? 'checked' : ''} data-flag="${esc(o.uid)}" data-f="${f}" ${d.src === 'sim' ? 'disabled' : ''}></label>`).join('')}</div></td>
        <td><input type="text" value="${esc(o.links.join(', '))}" data-links="${esc(o.uid)}" style="width:118px" ${d.src === 'sim' ? 'disabled title="Modifie la configuration ci-dessus"' : ''}></td></tr>`).join('')}
      </tbody></table></div>`;
    if (d.params && d.params.length) h += `<details style="margin-top:10px"><summary>Paramètres lus dans ETS (${d.params.length})</summary><table class="t">${d.params.map(p => `<tr><td>${esc(p.label)}</td><td><b>${esc(p.value)}</b>${p.def != null && p.def !== p.value ? `<div class="muted">défaut : ${esc(p.def)}</div>` : ''}</td></tr>`).join('')}</table></details>`;
    if (F) h += `<div style="margin-top:14px"><button class="btn danger sm" data-act="devdel" data-pa="${esc(pa)}">Supprimer cet appareil</button></div>`;
    return h;
  }
  const ROLE_LABEL = { switch: 'Commande', switchStatus: 'Retour d\'état', dimRel: 'Variation relative', level: 'Valeur %', levelStatus: 'État valeur %', move: 'Montée / descente', stop: 'Stop / pas', pos: 'Position %', posStatus: 'État position', slat: 'Lamelles %', slatStatus: 'État lamelles', lock: 'Blocage / sécurité', scene: 'Scène', value: 'Mesure', other: 'Autre' };
  function gaInput(name, val, ph = 'ex. 1/0/1') { return `<input type="text" data-cf="${name}" data-gaf="1" value="${esc(Array.isArray(val) ? val.join(', ') : (val || ''))}" placeholder="${ph}" title="Plusieurs adresses : sépare-les par des virgules (la première est l'adresse d'émission)" style="width:92px">`; }
  function simConfigForm(d) {
    const c = d.cfg; let h = `<h2>Configuration</h2><div class="card" data-simcfg="${esc(d.pa)}">`;
    if (c.type === 'actionneur') {
      (c.chans || []).forEach((ch, i) => {
        const g = ch.ga || {};
        const fields = ch.kind === 'switch' ? [['switch', 'Commande'], ['status', 'État']] : ch.kind === 'dimmer' ? [['switch', 'Commande'], ['dimRel', 'Variation'], ['level', 'Valeur'], ['status', 'État'], ['levelStatus', 'État valeur']] : [['move', 'Montée/descente'], ['stop', 'Stop/pas'], ['pos', 'Position'], ...(ch.kind === 'bso' ? [['slat', 'Lamelles']] : []), ['posStatus', 'État position'], ...(ch.kind === 'bso' ? [['slatStatus', 'État lamelles']] : [])];
        h += `<div style="margin-bottom:8px"><b>${esc(ch.label)}</b> <span class="badge">${CHAN_LABEL[ch.kind]}</span><div class="row small" style="margin-top:4px">${fields.map(([k, l]) => `<label>${l}<br>${gaInput(`chans.${i}.ga.${k}`, g[k])}</label>`).join('')}</div></div>`;
      });
    } else if (c.type === 'bouton') {
      (c.chans || []).forEach((ch, i) => {
        const g = ch.ga || {};
        const fields = ch.kind === 'shutter' ? [['move', 'Montée/descente'], ['stop', 'Stop/pas']] : [['switch', 'Commande'], ['fb', 'État reçu'], ...(ch.kind === 'dim' ? [['dimRel', 'Variation']] : [])];
        h += `<div style="margin-bottom:8px"><b>${esc(ch.label)}</b><div class="row small" style="margin-top:4px">${fields.map(([k, l]) => `<label>${l}<br>${gaInput(`chans.${i}.ga.${k}`, g[k])}</label>`).join('')}</div></div>`;
      });
    } else if (c.type === 'capteur') {
      const T = E.SENSOR_TYPES[c.sensor] || {};
      h += `<div class="row small"><label>Adresse<br>${gaInput('ga', c.ga)}</label><label>Envoi cyclique (s)<br><input type="number" data-cf="cycle" value="${c.cycle ?? T.cycle}" style="width:70px"></label>${T.delta ? `<label>Variation mini<br><input type="number" step="any" data-cf="delta" value="${c.delta ?? T.delta}" style="width:70px"></label>` : ''}</div>`;
      if (T.needs === 'piece') h += `<label class="f">Pièce</label><select data-cf="piece">${Object.keys(env.rooms).map(p => `<option ${c.piece === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`;
      if (T.needs === 'fen') h += `<label class="f">Fenêtre</label><select data-cf="fen">${Object.keys(env.windows).map(p => `<option ${c.fen === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`;
    } else if (c.type === 'logique') {
      const L = E.LOGIC_TYPES[c.logic] || {};
      h += `<div class="muted small">${esc(L.label)}</div><div class="row small" style="margin-top:4px">${(c.inputs || []).map((g, i) => `<label>${esc(L.inLabel ? L.inLabel(i) : `Entrée ${i + 1}`)}<br>${gaInput(`inputs.${i}`, g)}</label>`).join('')}${L.hasOutput !== false ? `<label>Sortie<br>${gaInput('output', c.output)}</label>` : ''}</div>`;
      if (c.logic === 'minuterie' || c.logic === 'retard') h += `<label class="f">Durée (s)</label><input type="number" data-cf="duration" value="${c.duration ?? (c.logic === 'minuterie' ? 120 : 10)}">`;
      if (c.logic === 'seuil') h += `<div class="row small"><label>Seuil haut<br><input type="number" step="any" data-cf="hi" value="${c.hi ?? ''}" style="width:70px"></label><label>Seuil bas<br><input type="number" step="any" data-cf="lo" value="${c.lo ?? ''}" style="width:70px"></label><label>Valeur si haut<br><input type="text" data-cf="valHi" value="${c.valHi ?? 1}" style="width:56px"></label><label>Valeur si bas<br><input type="text" data-cf="valLo" value="${c.valLo ?? ''}" placeholder="rien" style="width:56px"></label></div><div class="row small"><label>DPT entrée<br><input type="text" data-cf="inDpt" value="${c.inDpt || '9.005'}" style="width:60px"></label><label>DPT sortie<br><input type="text" data-cf="outDpt" value="${c.outDpt || '1.008'}" style="width:60px"></label></div>`;
      if (c.logic === 'thermostat') h += `<div class="row small"><label>Consigne (°C)<br><input type="number" step="0.5" data-cf="setpoint" value="${c.setpoint ?? 20}" style="width:70px"></label><label>Hystérésis<br><input type="number" step="0.1" data-cf="hyst" value="${c.hyst ?? 0.5}" style="width:60px"></label></div>`;
      if (c.logic === 'scenario') h += `<div class="row small"><label>Valeur de déclenchement<br><input type="text" data-cf="match" value="${c.match ?? 1}" style="width:60px"></label></div><h3>Actions</h3>${(c.actions || []).map((a, i) => `<div class="row small">${gaInput(`actions.${i}.ga`, a.ga)}<input type="text" data-cf="actions.${i}.value" value="${esc(a.value)}" style="width:60px"><input type="text" data-cf="actions.${i}.dpt" value="${esc(a.dpt || '1.001')}" style="width:60px"></div>`).join('')}<button class="btn sm" data-act="scen-add" data-pa="${esc(d.pa)}">Ajouter une action</button>`;
      if (c.logic === 'horloge') h += `<div class="row small"><label>DPT sortie<br><input type="text" data-cf="outDpt" value="${c.outDpt || '1.001'}" style="width:60px"></label></div><h3>Horaires</h3>${(c.events || []).map((e2, i) => `<div class="row small"><input type="time" data-cf="events.${i}.time" value="${esc(e2.time)}"><input type="text" data-cf="events.${i}.value" value="${esc(e2.value)}" style="width:60px"></div>`).join('')}<button class="btn sm" data-act="clock-add" data-pa="${esc(d.pa)}">Ajouter un horaire</button>`;
    }
    h += `<div style="margin-top:8px"><button class="btn pri sm" data-act="simcfg-save" data-pa="${esc(d.pa)}">Appliquer</button></div></div>`;
    return h;
  }
  function viewGas() {
    const gas = Object.values(S.project.gas).sort((a, b) => E.cmpGa(a.addr, b.addr));
    const usage = {}; for (const d of S.project.devices) for (const o of d.objects) o.links.forEach((g, i) => { const u = usage[g] = usage[g] || { s: 0, r: 0 }; if (i === 0 && o.T) u.s++; if (o.W) u.r++; });
    const hl = new Set(S.ui.hlGa || []);
    let h = `<div class="row" style="margin-bottom:8px"><button class="btn sm" data-act="ga-add">Nouvelle adresse</button><button class="btn sm" data-act="ga-csv">Exporter pour ETS (CSV)</button></div>
      <div class="ga muted small" style="font-weight:700"><span>Adresse</span><span>Nom</span><span>DPT</span><span class="cnt">É / R</span></div><div class="gatree">`;
    let last = '';
    for (const g of gas) {
      const p = (g.path || []).join(' › ');
      if (p !== last) { h += `<div class="grp">${esc(p || 'Sans groupe')}</div>`; last = p; }
      const u = usage[g.addr] || { s: 0, r: 0 };
      h += `<div class="ga ${hl.has(g.addr) ? 'hl' : ''}" id="ga-${g.addr.replace(/\//g, '-')}"><span><b>${esc(g.addr)}</b></span><input type="text" value="${esc(g.name)}" data-ganame="${esc(g.addr)}"><select data-gadpt="${esc(g.addr)}"><option value="">—</option>${Object.keys(E.DPT_NAMES).map(k => `<option value="${k}" ${g.dpt === k ? 'selected' : ''}>${k}</option>`).join('')}${g.dpt && !E.DPT_NAMES[g.dpt] ? `<option selected>${esc(g.dpt)}</option>` : ''}</select><span class="cnt" title="émetteurs / récepteurs">${u.s} / ${u.r} <button class="btn sm" data-act="ga-del" data-ga="${esc(g.addr)}" title="Supprimer" aria-label="Supprimer ${esc(g.addr)}">×</button></span></div>`;
    }
    return h + '</div>';
  }
  function viewCatalog() {
    const L = KnxCatalog.LIST; const sel = S.ui.catRef || L[0].ref; const p = L.find(x => x.ref === sel) || L[0];
    const brands = [...new Set(L.map(x => x.brand))];
    return `<div class="card"><b>Actionneur du catalogue Zennio / Legrand</b><p class="muted small" style="margin:4px 0 8px">Crée un actionneur avec ses vraies sorties et sa vraie largeur au tableau.</p>
      <label class="f">Produit</label><select id="catRef" data-catref="1" style="width:100%">${brands.map(b => `<optgroup label="${b}">${L.filter(x => x.brand === b).map(x => `<option value="${esc(x.ref)}" ${x.ref === p.ref ? 'selected' : ''}>${esc(x.name)} · ${x.type === 'visu' ? 'écran tactile 4,1"' : `${x.outs} ${x.type === 'dimmer' ? 'voie(s) de variation' : x.type === 'shutters' ? 'volets' : 'sorties'} · ${x.mods} modules`}</option>`).join('')}</optgroup>`).join('')}</select>
      <div class="muted small" style="margin-top:4px">Réf. ${esc(p.ref)}${p.note ? ` · ${esc(p.note)}` : ''}</div>
      <div class="row small" style="margin-top:8px"><label>Adresse physique<br><input type="text" id="catPa" value="${esc(nextLinePa())}" style="width:90px"></label>
      ${p.type === 'visu' ? `</div><label class="row small" style="margin-top:8px"><input type="checkbox" id="catAuto" checked> Créer une tuile pour chaque sortie d'actionneur du projet (${Object.keys(sim.rt.chans).length})</label><div>` : ''}
      ${p.type === 'multi' ? `<label>Canaux de volet (2 sorties chacun)<br><input type="number" id="catVol" min="0" max="${Math.floor(p.outs / 2)}" value="0" style="width:70px"></label>` : ''}</div>
      ${p.type === 'visu' ? '' : '<label class="row small" style="margin-top:8px"><input type="checkbox" id="catGa" checked> Créer et lier les adresses de groupe automatiquement</label>'}
      <button class="btn sm pri" data-act="add-cat" style="margin-top:8px">Ajouter au projet</button></div>`;
  }
  function nextLinePa() { let i = 1; const used = new Set(S.project.devices.map(d => d.pa)); while (used.has(`1.1.${i}`)) i++; return `1.1.${i}`; }
  function freeSub(main, mids) { for (let n = 1; n < 256; n++) if (mids.every(m => !S.project.gas[`${main}/${m}/${n}`])) return n; return null; }
  function addCatalog() {
    const p = KnxCatalog.LIST.find(x => x.ref === $('#catRef').value); if (!p) return;
    const pa = $('#catPa').value.trim();
    if (!/^\d{1,2}\.\d{1,2}\.\d{1,3}$/.test(pa)) { toast('Adresse physique attendue au format 1.1.10.'); return; }
    if (S.project.devices.some(d => d.pa === pa)) { toast(`L'adresse physique ${pa} est déjà utilisée.`); return; }
    if (p.type === 'visu') { addScreen(p, pa); return; }
    const nv = p.type === 'shutters' ? p.outs : p.type === 'multi' ? Math.max(0, Math.min(Math.floor(p.outs / 2), +($('#catVol') || {}).value || 0)) : 0;
    const withGa = $('#catGa').checked; const chans = [];
    const mkGa = (addr, name, dpt, path) => { S.project.gas[addr] = { addr, name, dpt, path, desc: '' }; return addr; };
    const short = `${p.name} ${pa}`;
    if (p.type === 'dimmer') {
      for (let i = 1; i <= p.outs; i++) {
        const ga = {};
        if (withGa) { const n = freeSub(1, [0, 1, 2, 3, 4]); Object.assign(ga, { switch: mkGa(`1/0/${n}`, `${short} – voie ${i} – commutation`, '1.001', ['ECLAIRAGE', 'COMMANDES']), status: mkGa(`1/1/${n}`, `${short} – voie ${i} – état`, '1.001', ['ECLAIRAGE', 'ETATS']), dimRel: mkGa(`1/2/${n}`, `${short} – voie ${i} – variation`, '3.007', ['ECLAIRAGE', 'VARIATION']), level: mkGa(`1/3/${n}`, `${short} – voie ${i} – valeur`, '5.001', ['ECLAIRAGE', 'VALEUR']), levelStatus: mkGa(`1/4/${n}`, `${short} – voie ${i} – état valeur`, '5.001', ['ECLAIRAGE', 'ETATS VALEUR']) }); }
        chans.push({ label: `Voie ${i}`, kind: 'dimmer', ga, leds: [i] });
      }
    } else {
      for (let k = 1; k <= nv; k++) {
        const ga = {};
        if (withGa) { const n = freeSub(2, [0, 1, 2, 3]); Object.assign(ga, { move: mkGa(`2/0/${n}`, `${short} – volet ${k} – montée/descente`, '1.008', ['VOLETS', 'MONTEE DESCENTE']), stop: mkGa(`2/1/${n}`, `${short} – volet ${k} – stop`, '1.007', ['VOLETS', 'STOP']), pos: mkGa(`2/2/${n}`, `${short} – volet ${k} – position`, '5.001', ['VOLETS', 'POSITION']), posStatus: mkGa(`2/3/${n}`, `${short} – volet ${k} – état position`, '5.001', ['VOLETS', 'ETATS']) }); }
        chans.push({ label: `Volet ${k}`, kind: p.bso ? 'bso' : 'shutter', ga, leds: [2 * k - 1, 2 * k] });
      }
      for (let i = (p.type === 'shutters' ? p.outs + 1 : 2 * nv + 1); i <= p.outs; i++) {
        const ga = {};
        if (withGa) { const n = freeSub(1, [0, 1]); Object.assign(ga, { switch: mkGa(`1/0/${n}`, `${short} – sortie ${i} – commande`, '1.001', ['ECLAIRAGE', 'COMMANDES']), status: mkGa(`1/1/${n}`, `${short} – sortie ${i} – état`, '1.001', ['ECLAIRAGE', 'ETATS']) }); }
        chans.push({ label: `Sortie ${i}`, kind: 'switch', ga, leds: [i] });
      }
    }
    S.project.devices.push({ id: pa, pa, name: `${p.brand} ${p.name}`, product: p.name, manufacturer: p.brand, order: p.ref, hardware: '', objects: [], params: [], src: 'sim', cfg: { type: 'actionneur', catRef: p.ref, chans } });
    rebuild();
    if (S.settings.maquette === 'auto') scene3d.loadAuto(true); else autoModules();
    S.ui.projTab = 'appareils'; S.ui.dev = pa; renderAll(); save();
    toast(`${p.brand} ${p.name} ajouté en ${pa}${withGa ? ' avec ses adresses de groupe' : ''}.`, 4000);
  }
  function addScreen(p, pa) {
    const first = (ch, role) => ((ch.roles[role] || []).find(o => o.links.length) || { links: [] }).links[0] || null;
    const gname = g => (g && S.project.gas[g] ? S.project.gas[g].name : '');
    const chans = [];
    if ($('#catAuto') && $('#catAuto').checked) {
      for (const ch of Object.values(sim.rt.chans)) {
        if (chans.length >= 24) break;
        const nm = (gname(first(ch, ch.kind === 'shutter' || ch.kind === 'bso' ? 'move' : 'switch')) || ch.label).replace(/\s*[–-]\s*(commande|commutation|mont[ée]e\/descente|on\/off)\s*$/i, '').slice(0, 40);
        let label = nm || `${ch.rd.pa} ${ch.label}`; let k = 2; while (chans.some(c => c.label === label)) label = `${nm} (${k++})`;
        if (ch.kind === 'shutter' || ch.kind === 'bso') { const ga = { move: first(ch, 'move'), stop: first(ch, 'stop'), pos: first(ch, 'pos'), posStatus: first(ch, 'posStatus') }; if (ga.move) chans.push({ label, kind: 'shutter', ga }); }
        else if (ch.kind === 'dimmer') { const ga = { switch: first(ch, 'switch'), fb: first(ch, 'switchStatus'), dimRel: first(ch, 'dimRel'), level: first(ch, 'level') }; if (ga.switch || ga.level) chans.push({ label, kind: 'dim', mode: 'toggle', ga }); }
        else { const ga = { switch: first(ch, 'switch'), fb: first(ch, 'switchStatus') }; if (ga.switch) chans.push({ label, kind: 'switch', mode: 'toggle', ga }); }
      }
    }
    if (!chans.length) for (let i = 1; i <= 6; i++) chans.push({ label: `Tuile ${i}`, kind: 'switch', mode: 'toggle', ga: {} });
    S.project.devices.push({ id: pa, pa, name: `${p.brand} ${p.name}`, product: p.name, manufacturer: p.brand, order: p.ref, hardware: '', objects: [], params: [], src: 'sim', cfg: { type: 'visu', catRef: p.ref, chans } });
    rebuild();
    if (S.settings.maquette === 'auto') scene3d.loadAuto(true); else autoAssoc(true);
    S.ui.projTab = 'appareils'; S.ui.dev = pa; renderAll(); save();
    toast(`${p.brand} ${p.name} ajouté en ${pa} avec ${chans.length} tuile(s).`, 4000);
  }
  function viewAdd() {
    return viewCatalog() + `<p class="muted small">Ces appareils n'existent pas dans ton projet ETS : ils servent à simuler ce qui manque (box domotique, actionneur de volets, capteurs, logique) ou à construire un exercice sans ETS.</p>
      <div class="card"><b>Actionneur simulé</b><div class="row small" style="margin-top:6px"><input type="text" id="aLabel" placeholder="Nom de la sortie" style="flex:1"><select id="aKind"><option value="switch">Commutation</option><option value="dimmer">Variation</option><option value="shutter">Volet roulant</option><option value="bso">BSO</option></select></div><div class="row small" style="margin-top:6px"><label>Commande / montée-descente<br><input type="text" id="aGa1" placeholder="1/0/1" style="width:92px"></label><label>État / stop<br><input type="text" id="aGa2" placeholder="1/1/1" style="width:92px"></label></div><button class="btn sm pri" data-act="add-act" style="margin-top:6px">Ajouter</button></div>
      <div class="card"><b>Bouton simulé</b><div class="row small" style="margin-top:6px"><input type="text" id="bLabel" placeholder="Nom de la touche" style="flex:1"><select id="bKind"><option value="switch">Éclairage</option><option value="dim">Variation</option><option value="shutter">Volet</option></select><select id="bMode"><option value="toggle">Inversion</option><option value="on">ON seul</option><option value="off">OFF seul</option></select></div><div class="row small" style="margin-top:6px"><label>Commande / montée-descente<br><input type="text" id="bGa1" placeholder="1/0/1" style="width:92px"></label><label>État reçu / stop<br><input type="text" id="bGa2" placeholder="1/1/1" style="width:92px"></label></div><button class="btn sm pri" data-act="add-btn" style="margin-top:6px">Ajouter</button></div>
      <div class="card"><b>Capteur simulé</b><div class="row small" style="margin-top:6px"><select id="cType">${Object.entries(E.SENSOR_TYPES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select><input type="text" id="cGa" placeholder="Adresse 4/0/1" style="width:110px"></div><button class="btn sm pri" data-act="add-sensor" style="margin-top:6px">Ajouter</button></div>
      <div class="card"><b>Bloc logique</b><div class="row small" style="margin-top:6px"><select id="lType">${Object.entries(E.LOGIC_TYPES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select><input type="text" id="lIn" placeholder="Entrées : 1/0/1, 1/0/2" style="flex:1"><input type="text" id="lOut" placeholder="Sortie" style="width:80px"></div><button class="btn sm pri" data-act="add-logic" style="margin-top:6px">Ajouter</button></div>`;
  }
  function viewAssoc() {
    const loads = Object.keys(scene3d.loads || {}).sort();
    const cn = scene3d.root && scene3d.root.userData.counts; const dm = scene3d.root && scene3d.root.userData.dims;
    const gen = S.settings.maquette === 'auto' && cn ? `<div class="card" style="margin-bottom:12px"><b>Cabine générée à partir du projet</b><p class="small" style="margin:6px 0">${dm.W.toFixed(1).replace('.', ',')} × ${dm.D.toFixed(1).replace('.', ',')} m · ${cn.lumieres} luminaire(s) · ${cn.volets} volet(s) ou BSO · ${cn.chauffages} chauffage(s) · ${cn.autres} autre(s) charge(s) · ${cn.plaques} plaque(s) · ${cn.modules} module(s) au tableau</p><p class="muted small" style="margin:0 0 8px">Après une modification du projet (appareil ajouté, sortie liée), reconstruis la cabine. Les associations ci-dessous seront recalculées.</p><button class="btn sm pri" data-act="regen-auto">Reconstruire la cabine</button></div>` : '';
    const opt = S.settings.maquette === 'atelier' ? `<div class="card" style="margin-bottom:10px"><b>Équipements de la cabine</b><label class="row small" style="margin-top:6px"><input type="checkbox" checked disabled> Volet roulant (mur du fond)</label><label class="row small"><input type="checkbox" data-act="opt-bso" ${S.settings.atelierBso ? 'checked' : ''}> BSO en option (mur droit)</label></div>` : '';
    const chans = Object.values(sim.rt.chans);
    return `${gen}${viewPlates()}${opt}<p class="muted small">Relie chaque élément de la maquette à une sortie d'actionneur. « Proposer » rapproche les numéros et les noms (lampe 1 → LUM_…_1).</p>
      <div class="row" style="margin-bottom:8px"><button class="btn sm" data-act="auto-assoc">Proposer des associations</button><button class="btn sm" data-act="clear-assoc">Tout dissocier</button><button class="btn sm" data-act="load-glb">Charger une maquette .glb</button></div>
      <table class="t"><thead><tr><th>Maquette</th><th>Sortie d'actionneur</th></tr></thead><tbody>${loads.map(n => {
        const cur = Object.entries(S.cfg.assoc).find(([, v]) => v === n);
        const t = scene3d.loads[n].type;
        return `<tr><td><b>${esc(n)}</b><div class="muted">${esc(TYPES3D[t] || '')}</div></td><td><select data-assoc3d="${esc(n)}" style="width:100%"><option value="">— aucune —</option>${chans.filter(c => (LOAD_COMPAT[c.kind] || []).includes(t)).map(c => `<option value="${esc(c.uid)}" ${cur && cur[0] === c.uid ? 'selected' : ''}>${esc(c.rd.pa)} · ${esc(c.label)}</option>`).join('')}</select></td></tr>`;
      }).join('')}</tbody></table>`;
  }

  // ---- Diagnostic
  function viewDiag() {
    const c = s => diag.filter(d => d.sev === s).length;
    let h = `<div class="counts"><span class="e">${c('erreur')} erreur(s)</span><span class="w">${c('avert')} avertissement(s)</span><span class="i">${c('info')} info(s)</span></div>`;
    if (isFormateur()) h += `<label class="small row" style="margin-bottom:10px"><input type="checkbox" data-act="diag-appr" ${S.settings.diagApprenti ? 'checked' : ''}> Montrer le diagnostic en mode apprenti</label>`;
    if (!diag.length) return h + '<div class="empty">Aucune anomalie détectée dans la programmation.</div>';
    const filt = S.ui.diagFilter || 'tout';
    h += `<div class="seg" style="margin-bottom:10px">${[['tout', 'Tout'], ['erreur', 'Erreurs'], ['avert', 'Avertissements'], ['info', 'Infos']].map(([k, l]) => `<button class="${filt === k ? 'on' : ''}" data-dfilt="${k}">${l}</button>`).join('')}</div>`;
    return h + diag.filter(d => filt === 'tout' || d.sev === filt).map((d, i) => `<div class="sev ${d.sev}" data-diag="${i}" tabindex="0"><b>${esc(d.title)}</b><span class="muted small">${esc(d.detail)}</span></div>`).join('');
  }

  // ---- Exercice
  function senderOptions(sel) { return Object.values(sim.rt.senders).map(s => `<option value="${esc(s.uid)}" ${sel === s.uid ? 'selected' : ''}>${esc(s.rd.pa)} · ${esc(s.label)}</option>`).join(''); }
  function chanOptions(sel) { return Object.values(sim.rt.chans).map(c => `<option value="${esc(c.uid)}" ${sel === c.uid ? 'selected' : ''}>${esc(c.rd.pa)} · ${esc(c.label)}</option>`).join(''); }
  function viewExo() {
    const X = S.cfg.exercise; const F = isFormateur(); const R = S.cfg.results;
    let h = F ? `<label class="f">Titre</label><input type="text" data-exo="title" value="${esc(X.title)}" style="width:100%"><label class="f">Consigne</label><textarea data-exo="consigne">${esc(X.consigne)}</textarea>`
      : `<h2>${esc(X.title)}</h2><p style="white-space:pre-wrap">${esc(X.consigne)}</p>`;
    h += exoCorrection();
    h += `<h2>Tests de fonctionnement (${X.tests.length})</h2><div class="row" style="margin-bottom:8px"><button class="btn pri" data-act="run-tests" ${X.tests.length ? '' : 'disabled'}>Lancer les tests</button>${R ? `<button class="btn" data-act="report">Exporter le compte rendu</button>` : ''}</div>`;
    if (R) { const ok = R.filter(r => r.ok).length; h += `<div class="card"><span class="big">${Math.round(ok / R.length * 100)} %</span> <span class="muted">${ok} / ${R.length} tests réussis · ${fmtTime(S.cfg.resultsAt)}</span></div>`; }
    h += X.tests.map((t, i) => {
      const r = R && R[i];
      return `<div class="card"><div class="row between"><b>${i + 1}. ${esc(t.label)}</b>${r ? `<span class="${r.ok ? 'res-ok' : 'res-ko'}">${r.ok ? 'Réussi' : 'Échec'}</span>` : ''}</div>
        <div class="muted small">${esc(testText(t))}${r && !r.ok ? ` · obtenu : ${esc(r.got)}` : ''}</div>
        ${F ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-act="test-edit" data-i="${i}">Modifier</button><button class="btn sm danger" data-act="test-del" data-i="${i}">Supprimer</button></div>` : ''}</div>`;
    }).join('');
    if (F) h += `<button class="btn" data-act="test-new" style="margin-top:8px">Ajouter un test</button>`;
    const nf = sim.faults.filter(f => f.active !== false).length;
    if (F) h += viewLibrary();
    h += `<h2>Recherche de pannes</h2>`;
    if (!nf) h += `<p class="muted small">Aucune panne en cours.${F ? ' Ajoute-en dans l\'onglet Pannes.' : ''}</p>`;
    else {
      const found = sim.faults.filter(f => f.active !== false && S.cfg.answers.some(a => a.ok && a.fault === f.id)).length;
      h += `<div class="card"><b>${found} / ${nf} panne(s) trouvée(s)</b><p class="muted small">Observe le comportement, utilise le moniteur de bus, puis indique l'appareil et le type de panne.</p>
        <label class="f">Appareil</label><select id="ansDev" style="width:100%">${sim.rt.devices.filter(d => d.kind !== 'infra').map(d => `<option value="${esc(d.pa)}">${esc(d.pa)} · ${devTitle(d)}</option>`).join('')}</select>
        <label class="f">Type de panne</label><select id="ansType" style="width:100%">${Object.entries(FAULT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label class="f">Justification</label><input type="text" id="ansWhy" placeholder="Ce que tu as observé" style="width:100%">
        <button class="btn pri sm" data-act="answer" style="margin-top:8px">Valider le diagnostic</button></div>`;
      h += S.cfg.answers.slice().reverse().map(a => `<div class="small" style="margin-top:6px"><span class="${a.ok ? 'res-ok' : 'res-ko'}">${a.ok ? 'Juste' : 'Faux'}</span> · ${esc(a.pa)} · ${esc(FAULT_TYPES[a.type])}${a.why ? ` · « ${esc(a.why)} »` : ''} <span class="muted">${fmtTime(a.at)}</span></div>`).join('');
    }
    return h;
  }
  function viewLibrary() {
    return `<div><h2 style="margin-top:0">Exercices BP prêts à l'emploi (${KnxLibrary.LIB.length})</h2>
      <p class="muted small">Chaque exercice installe des appareils simulés dans la cabine, sans liaisons. L'apprenti relie les adresses du plan d'adressage ; les tests et la comparaison au corrigé vérifient son travail.</p>
      ${KnxLibrary.LIB.map(sc => `<div class="card"><div class="row between"><b>${esc(sc.title)}</b><span class="badge">${esc(sc.theme)} · ${esc(sc.duree)}</span></div>
        <div class="muted small" style="margin:4px 0">${esc(sc.objectifs)}</div>
        <div class="row"><button class="btn sm pri" data-act="lib-load" data-id="${sc.id}">Charger</button>${corrigesMasques() ? '' : `<button class="btn sm" data-act="lib-sol" data-id="${sc.id}">Charger avec le corrigé</button>`}</div></div>`).join('')}</div>`;
  }
  function loadScenario(id, withSol) {
    const sc = KnxLibrary.LIB.find(x => x.id === id); if (!sc) return;
    if (!confirm(`Charger « ${sc.title} » ? Le projet actuel sera remplacé (pense à exporter ta sauvegarde).`)) return;
    S.project = KnxLibrary.build(sc, withSol);
    if (Object.values(sc.assoc).includes('BSO_Atelier')) { S.settings.atelierBso = true; scene3d.applyOptions(); }
    Object.assign(S.cfg, {
      assoc: { ...sc.assoc }, devAssoc: { ...sc.devAssoc }, maq: {}, senderModes: {}, loadParams: {}, faults: [], answers: [], results: null, sabotage: [],
      reference: KnxLibrary.build(sc, true), libId: sc.id,
      exercise: { title: sc.title, consigne: `Cahier des charges\n${sc.cahier}\n\nObjectifs : ${sc.objectifs}\nDurée indicative : ${sc.duree}\n\nPlan d'adressage imposé\n${KnxLibrary.planText(sc)}\n\nMéthode : ouvre chaque appareil dans Projet › Appareils, renseigne ses adresses de groupe dans « Configuration », clique sur Appliquer, puis lance les tests.`, tests: JSON.parse(JSON.stringify(sc.tests)) },
    });
    monRows.length = 0; monDirty = true;
    const go = () => { rebuild(); autoModules(); sim.resetStates(); S.cfg.diffStart = (diffRef() || []).length; S.ui.nav = 'verifier'; S.ui.dev = null; S.ui.chronoGas = sc.gas.slice(0, 3).map(g => g[0]); renderAll(); save(); toast(`Exercice « ${sc.title} » chargé.`); };
    if (S.settings.maquette !== 'atelier') { S.settings.maquette = 'atelier'; scene3d.loadGlb(D.glb.atelier).then(go); } else go();
  }
  function testText(t) {
    const a = t.action || {}; const s = sim.rt.senders[a.sender]; const ch = sim.rt.chans[t.expect.chan];
    const sd = a.pa && sim.rt.devices.find(d => d.pa === a.pa); const cw = a.chan && sim.rt.chans[a.chan];
    const act = a.type === 'press' ? `Appui ${({ short: 'court', up: '▲', down: '▼', stop: '■', longUp: 'long +', longDown: 'long −' })[a.how] || ''}${a.hold ? ` ${a.hold} s` : ''} sur ${s ? `${s.rd.pa} ${s.label}` : a.sender}`
      : a.type === 'write' ? `Écrire ${a.value} sur ${a.ga}` : a.type === 'sensorval' ? `${sd ? `${sd.pa} ${sd.dev.name}` : a.pa} mesure ${a.value}`
      : a.type === 'chanwrite' ? `La visu envoie ${a.value} % à ${cw ? `${cw.rd.pa} ${cw.label}` : a.chan}` : a.type === 'none' ? 'Sans action' : `Météo ${a.key} = ${a.value}`;
    const prop = ({ on: 'allumé/en marche', level: 'niveau', pos: 'position', slat: 'lamelles' })[t.expect.prop];
    const val = t.expect.prop === 'on' ? (+t.expect.value ? 'oui' : 'non') : `${t.expect.value} %`;
    return `${act} → après ${t.wait} s, ${ch ? `${ch.rd.pa} ${ch.label}` : t.expect.chan} ${prop} = ${val}`;
  }
  function editTest(i) {
    const t = i != null ? JSON.parse(JSON.stringify(S.cfg.exercise.tests[i])) : { label: '', action: { type: 'press', sender: '', how: 'short' }, wait: 1, expect: { chan: '', prop: 'on', value: 1 } };
    modal(`<h2>${i != null ? 'Modifier le test' : 'Nouveau test'}</h2>
      <label class="f">Intitulé</label><input type="text" id="tL" value="${esc(t.label)}" style="width:100%">
      <label class="f">Action</label><select id="tAT"><option value="press" ${t.action.type === 'press' ? 'selected' : ''}>Appui sur une touche</option><option value="write" ${t.action.type === 'write' ? 'selected' : ''}>Écriture sur une adresse</option><option value="env" ${t.action.type === 'env' ? 'selected' : ''}>Changement météo</option><option value="sensorval" ${t.action.type === 'sensorval' ? 'selected' : ''}>Valeur mesurée par un capteur</option><option value="none" ${t.action.type === 'none' ? 'selected' : ''}>Aucune (attendre)</option></select>
      <div id="tAC"><div class="row"><select id="tSD">${sim.rt.devices.filter(d => d.kind === 'capteur').map(d => `<option value="${esc(d.pa)}" ${t.action.pa === d.pa ? 'selected' : ''}>${esc(d.pa)} · ${devTitle(d)}</option>`).join('') || '<option value="">Aucun capteur simulé</option>'}</select><input type="text" id="tSV" value="${esc(t.action.type === 'sensorval' ? t.action.value : '')}" style="width:70px" aria-label="Valeur mesurée"></div></div>
      <div id="tAP"><label class="f">Touche</label><select id="tS" style="width:100%">${senderOptions(t.action.sender)}</select><label class="f">Type d'appui</label><select id="tH">${[['short', 'Court'], ['up', 'Montée ▲'], ['down', 'Descente ▼'], ['stop', 'Stop ■'], ['longUp', 'Long +'], ['longDown', 'Long −']].map(([k, l]) => `<option value="${k}" ${t.action.how === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div id="tAW"><div class="row"><label class="small">Adresse<br><input type="text" id="tG" value="${esc(t.action.ga || '')}" style="width:90px"></label><label class="small">Valeur<br><input type="text" id="tV" value="${esc(t.action.value ?? '')}" style="width:70px"></label></div></div>
      <div id="tAE"><div class="row"><select id="tK">${[['wind', 'Vent (km/h)'], ['tempExt', 'Température ext. (°C)'], ['cloud', 'Nuages (%)'], ['rain', 'Pluie (0/1)']].map(([k, l]) => `<option value="${k}" ${t.action.key === k ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="text" id="tEV" value="${esc(t.action.type === 'env' ? t.action.value : '')}" style="width:70px"></div></div>
      <label class="f">Attendre (s)</label><input type="number" id="tW" value="${t.wait}" min="0" step="0.5">
      <label class="f">Résultat attendu</label><select id="tC" style="width:100%">${chanOptions(t.expect.chan)}</select>
      <div class="row" style="margin-top:6px"><select id="tP">${[['on', 'Allumé / en marche'], ['level', 'Niveau %'], ['pos', 'Position %'], ['slat', 'Lamelles %']].map(([k, l]) => `<option value="${k}" ${t.expect.prop === k ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="text" id="tX" value="${esc(t.expect.value)}" style="width:70px" aria-label="Valeur attendue"></div>
      <div class="row" style="margin-top:14px"><button class="btn pri" id="tOk">Enregistrer</button><button class="btn" id="tNo">Annuler</button></div>`, (m, close) => {
      const sync = () => { const v = $('#tAT', m).value; $('#tAP', m).hidden = v !== 'press'; $('#tAW', m).hidden = v !== 'write'; $('#tAE', m).hidden = v !== 'env'; $('#tAC', m).hidden = v !== 'sensorval'; };
      $('#tAT', m).onchange = sync; sync();
      $('#tNo', m).onclick = close;
      $('#tOk', m).onclick = () => {
        const ty = $('#tAT', m).value;
        const nt = { label: $('#tL', m).value || 'Test', wait: +$('#tW', m).value || 0, expect: { chan: $('#tC', m).value, prop: $('#tP', m).value, value: $('#tX', m).value },
          action: ty === 'none' ? { type: 'none' } : ty === 'sensorval' ? { type: 'sensorval', pa: $('#tSD', m).value, value: +$('#tSV', m).value } : ty === 'press' ? { type: 'press', sender: $('#tS', m).value, how: $('#tH', m).value, hold: /^long/.test($('#tH', m).value) ? 2 : undefined } : ty === 'write' ? { type: 'write', ga: $('#tG', m).value.trim(), value: $('#tV', m).value } : { type: 'env', key: $('#tK', m).value, value: +$('#tEV', m).value } };
        if (nt.action.type === 'write' && !gaOk(nt.action.ga)) { toast('Adresse de groupe invalide (format 1/0/1).'); return; }
        if (i != null) S.cfg.exercise.tests[i] = nt; else S.cfg.exercise.tests.push(nt);
        S.cfg.results = null; close(); renderLeft(); save();
      };
    });
  }

  // ---- Pannes
  function viewPannes() {
    const devs = sim.rt.devices.filter(d => d.kind !== 'infra');
    let h = `<p class="muted small">Les pannes modifient le fonctionnement simulé sans toucher au projet. En mode apprenti, elles restent cachées : l'apprenti les cherche dans l'onglet Exercice.</p>
      <div class="row" style="margin-bottom:10px"><button class="btn pri" data-act="fault-new">Ajouter une panne</button><button class="btn" data-act="fault-rand">Panne au hasard</button></div>`;
    if (!sim.faults.length) h += '<div class="empty">Aucune panne programmée.</div>';
    h += sim.faults.map((f, i) => `<div class="card"><div class="row between"><b>${esc(FAULT_TYPES[f.type])}</b><label class="small"><input type="checkbox" data-fault-on="${i}" ${f.active !== false ? 'checked' : ''}> active</label></div><div class="muted small">${esc(faultText(f))}</div><button class="btn sm danger" data-act="fault-del" data-i="${i}" style="margin-top:6px">Supprimer</button></div>`).join('');
    if (S.cfg.answers.length) h += `<h2>Réponses de l'apprenti</h2>` + S.cfg.answers.map(a => `<div class="small"><span class="${a.ok ? 'res-ok' : 'res-ko'}">${a.ok ? 'Juste' : 'Faux'}</span> · ${esc(a.pa)} · ${esc(FAULT_TYPES[a.type])} ${a.why ? `· « ${esc(a.why)} »` : ''}</div>`).join('') + `<button class="btn sm" data-act="ans-clear" style="margin-top:6px">Effacer les réponses</button>`;
    void devs; return h + viewSabotage();
  }
  let diffDirty = false;
  // ---- Programmation à corriger (sabotage contrôlé + comparaison au corrigé)
  const SAB_TYPES = { unlink: 'Liaison supprimée', wrongga: 'Mauvaise adresse de groupe', flagT: 'Flag T désactivé', flagW: 'Flag E désactivé', dpt: 'DPT modifié', order: 'Ordre des adresses inversé' };
  const objLabel = (d, o) => `${d.pa} obj. ${o.num ?? ''} ${o.text}${o.fn ? ` – ${o.fn}` : ''}`;
  function setReference() { S.cfg.reference = JSON.parse(JSON.stringify(S.project)); S.cfg.sabotage = []; S.cfg.diffStart = null; save(); renderLeft(); toast('Projet mémorisé comme corrigé de référence.'); }
  function sabotage(n) {
    const P = S.project;
    if (!S.cfg.reference) S.cfg.reference = JSON.parse(JSON.stringify(P));
    const cands = [];
    for (const d of P.devices) {
      if (d.src === 'sim') continue;
      for (const o of d.objects) {
        if (!o.links.length) continue;
        const x = sim.rt.objIndex[o.uid]; const kind = x ? x.rd.kind : '';
        cands.push({ type: 'unlink', d, o, ga: o.links[Math.floor(Math.random() * o.links.length)] });
        if (o.T) cands.push({ type: 'flagT', d, o });
        if (o.W && kind === 'actionneur' && o.role !== 'switchStatus') cands.push({ type: 'flagW', d, o });
        if (o.links.length > 1) cands.push({ type: 'order', d, o });
        const mt = E.mainType(o.dpt || (P.gas[o.links[0]] || {}).dpt);
        const same = Object.values(P.gas).filter(g => g.addr !== o.links[0] && !o.links.includes(g.addr) && E.mainType(g.dpt) === mt);
        if (same.length) cands.push({ type: 'wrongga', d, o, to: same[Math.floor(Math.random() * same.length)].addr });
      }
    }
    Object.values(P.gas).forEach(g => { if (g.dpt && P.devices.some(d => d.src !== 'sim' && d.objects.some(o => o.links.includes(g.addr)))) cands.push({ type: 'dpt', ga: g.addr, to: E.mainType(g.dpt) === '1' ? '5.001' : '1.001' }); });
    const used = new Set(); const done = [];
    while (done.length < n && cands.length) {
      const c = cands.splice(Math.floor(Math.random() * cands.length), 1)[0];
      const key = c.o ? c.o.uid : c.ga; if (used.has(key)) continue; used.add(key);
      let desc = '';
      if (c.type === 'unlink') { c.o.links = c.o.links.filter(g => g !== c.ga); desc = `${objLabel(c.d, c.o)} : ${c.ga} retirée`; }
      if (c.type === 'flagT') { c.o.T = false; desc = `${objLabel(c.d, c.o)} : flag T désactivé`; }
      if (c.type === 'flagW') { c.o.W = false; desc = `${objLabel(c.d, c.o)} : flag E désactivé`; }
      if (c.type === 'order') { c.o.links = c.o.links.slice(1).concat(c.o.links[0]); desc = `${objLabel(c.d, c.o)} : adresse d'émission ${c.o.links[c.o.links.length - 1]} déplacée en dernier`; }
      if (c.type === 'wrongga') { const was = c.o.links[0]; c.o.links = [c.to].concat(c.o.links.slice(1)); desc = `${objLabel(c.d, c.o)} : ${was} remplacée par ${c.to}`; }
      if (c.type === 'dpt') { const g = P.gas[c.ga]; desc = `${c.ga} « ${g.name} » : DPT ${g.dpt} remplacé par ${c.to}`; g.dpt = c.to; }
      done.push({ type: c.type, desc });
    }
    S.cfg.sabotage = (S.cfg.sabotage || []).concat(done); S.cfg.results = null; S.cfg.diffStart = null;
    rebuild(); toast(`${done.length} erreur(s) de programmation introduite(s).`);
  }
  function diffRef() {
    const Rf = S.cfg.reference; if (!Rf) return null;
    const out = []; const rDev = Object.fromEntries(Rf.devices.map(d => [d.pa || d.id, d]));
    for (const d of S.project.devices) {
      const rd = rDev[d.pa || d.id];
      if (d.src === 'sim') {
        if (!rd || rd.src !== 'sim') continue;
        const a = gaFields(d.cfg), b = gaFields(rd.cfg);
        for (const k of new Set(Object.keys(a).concat(Object.keys(b)))) if ((a[k] || '') !== (b[k] || '')) out.push({ what: `${d.pa} ${d.name} – ${cfgLabel(d.cfg, k)}`, now: a[k] || 'aucune', ref: b[k] || 'aucune' });
        continue;
      }
      if (!rd) { out.push({ what: `Appareil ${d.pa} absent du corrigé` }); continue; }
      const ro = Object.fromEntries(rd.objects.map(o => [o.key, o]));
      for (const o of d.objects) {
        const r = ro[o.key]; if (!r) continue;
        if (o.links.join(',') !== r.links.join(',')) out.push({ what: `${objLabel(d, o)} : adresses`, now: o.links.join(', ') || 'aucune', ref: r.links.join(', ') || 'aucune' });
        for (const f of ['C', 'R', 'W', 'T', 'U']) if (!!o[f] !== !!r[f]) out.push({ what: `${objLabel(d, o)} : flag ${({ C: 'C', R: 'L', W: 'E', T: 'T', U: 'A' })[f]}`, now: o[f] ? 'activé' : 'désactivé', ref: r[f] ? 'activé' : 'désactivé' });
      }
    }
    for (const d of Rf.devices) if (d.src !== 'sim' && !S.project.devices.some(x => (x.pa || x.id) === (d.pa || d.id))) out.push({ what: `Appareil ${d.pa} manquant` });
    for (const [a, g] of Object.entries(Rf.gas)) {
      const c = S.project.gas[a];
      if (!c) out.push({ what: `Adresse ${a} « ${g.name} » supprimée` });
      else if ((c.dpt || '') !== (g.dpt || '')) out.push({ what: `${a} « ${g.name} » : DPT`, now: c.dpt || 'aucun', ref: g.dpt || 'aucun' });
    }
    return out;
  }
  function gaFields(cfg) {
    const out = {}; const isGa = p => /^chans\.\d+\.ga\.\w+$|^ga$|^output$|^inputs\.\d+$|^actions\.\d+\.ga$/.test(p);
    const walk = (o, path) => {
      if (path && isGa(path)) { out[path] = Array.isArray(o) ? o.filter(Boolean).slice().sort().join(', ') : (o || ''); return; }
      if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, path ? `${path}.${k}` : k);
    };
    walk(cfg, ''); return out;
  }
  function cfgLabel(cfg, k) {
    const m = k.match(/^chans\.(\d+)\.ga\.(\w+)$/);
    const F = { switch: 'commande', status: 'état', fb: 'état reçu', dimRel: 'variation', level: 'valeur', levelStatus: 'état valeur', move: 'montée/descente', stop: 'stop/pas', pos: 'position', slat: 'lamelles', posStatus: 'état position', slatStatus: 'état lamelles' };
    if (m) return `${(cfg.chans[+m[1]] || {}).label || 'canal'} : ${F[m[2]] || m[2]}`;
    if (/^inputs\.(\d+)$/.test(k)) return `entrée ${+k.split('.')[1] + 1}`;
    if (/^actions\.(\d+)\.ga$/.test(k)) return `action ${+k.split('.')[1] + 1}`;
    return ({ ga: 'adresse d\'émission', output: 'sortie' })[k] || k;
  }
  function viewSabotage() {
    const Rf = S.cfg.reference; const sab = S.cfg.sabotage || [];
    let h = `<h2>Programmation à corriger</h2><p class="muted small">Mémorise un projet correct comme corrigé, puis introduis des erreurs de programmation. L'apprenti les corrige dans l'onglet Projet ; l'appli compare au corrigé. Tu peux aussi importer le projet d'un apprenti et le comparer à ton corrigé.</p>
      <div class="row"><button class="btn" data-act="sab-ref">${Rf ? 'Remplacer le corrigé par le projet actuel' : 'Mémoriser le projet actuel comme corrigé'}</button></div>
      <div class="row" style="margin-top:8px"><select id="sabN" aria-label="Nombre d'erreurs">${[1, 2, 3, 4, 5, 8].map(n => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn pri" data-act="sab-go">Introduire des erreurs</button>${Rf ? '<button class="btn" data-act="sab-restore">Restaurer le corrigé</button>' : ''}</div>`;
    if (sab.length) h += `<h3>Erreurs introduites (${sab.length})</h3>` + sab.map(x => `<div class="diffl"><b>${esc(SAB_TYPES[x.type])}</b> · ${esc(x.desc)}</div>`).join('');
    const df = diffRef();
    if (df) h += `<h3>Écarts actuels avec le corrigé (${df.length})</h3>` + (df.length ? df.map(x => `<div class="diffl">${esc(x.what)}${x.now != null ? ` : <b>${esc(x.now)}</b> au lieu de ${esc(x.ref)}` : ''}</div>`).join('') : '<p class="res-ok small">Le projet est identique au corrigé.</p>');
    return h;
  }
  function exoCorrection() {
    const df = diffRef(); if (!df) return '';
    const n0 = Math.max(S.cfg.diffStart || 0, (S.cfg.sabotage || []).length, df.length); const fixed = n0 - df.length;
    return `<h2>${S.cfg.libId ? 'Programmation à réaliser' : 'Projet à corriger'}</h2><div class="card">${df.length ? `<b>${df.length} écart(s) restant(s) avec le corrigé</b>` : '<b class="res-ok">Programmation conforme au corrigé</b>'}
      ${n0 ? `<div class="progress"><span style="width:${Math.round(fixed / n0 * 100)}%"></span></div>` : ''}
      <p class="muted small">${S.cfg.libId ? 'Pour chaque appareil, ouvre sa fiche (Projet › Appareils) et renseigne les adresses de groupe du plan d\'adressage, puis lance les tests.' : 'Corrige les adresses, flags et DPT dans l\'onglet Projet. Le diagnostic et les tests t\'aident à trouver où chercher.'}</p>
      <button class="btn sm" data-act="sab-check">Vérifier mes corrections</button></div>`;
  }
  function faultText(f) {
    const o = sim.rt.objIndex[f.uid]; const ch = sim.rt.chans[f.chan]; const s = sim.rt.senders[f.sender];
    if (f.type === 'device_off' || f.type === 'device_dead' || f.type === 'unprogrammed') return `Appareil ${f.pa}`;
    if (f.type === 'link_cut') return `${o ? `${o.rd.pa} obj. ${o.o.num ?? ''} ${o.o.text}` : f.uid} ↛ ${f.ga}`;
    if (f.type === 'flag_off') return `${o ? `${o.rd.pa} obj. ${o.o.num ?? ''} ${o.o.text}` : f.uid} : flag ${({ C: 'C', R: 'L', W: 'E', T: 'T', U: 'A' })[f.flag]} désactivé`;
    if (f.type === 'load_hs') return ch ? `${ch.rd.pa} ${ch.label}` : f.chan;
    if (f.type === 'mode_change') return s ? `${s.rd.pa} ${s.label} passé en ${({ toggle: 'inversion', on: 'ON seul', off: 'OFF seul' })[f.mode]}` : f.sender;
    return '';
  }
  function faultTargetPa(f) {
    if (f.pa) return f.pa;
    if (f.uid) return f.uid.split('|')[0];
    if (f.chan) return f.chan.split('#')[0];
    if (f.sender) return f.sender.split('#')[0];
    return null;
  }
  function editFault() {
    const objs = Object.values(sim.rt.objIndex).filter(x => x.o.links.length);
    modal(`<h2>Nouvelle panne</h2><label class="f">Type</label><select id="fT" style="width:100%">${Object.entries(FAULT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <div id="fBox"></div><div class="row" style="margin-top:14px"><button class="btn pri" id="fOk">Ajouter</button><button class="btn" id="fNo">Annuler</button></div>`, (m, close) => {
      const box = $('#fBox', m);
      const draw = () => {
        const t = $('#fT', m).value;
        if (t === 'device_off' || t === 'device_dead' || t === 'unprogrammed') box.innerHTML = `<label class="f">Appareil</label><select id="fA" style="width:100%">${sim.rt.devices.filter(d => d.kind !== 'infra').map(d => `<option value="${esc(d.pa)}">${esc(d.pa)} · ${devTitle(d)}</option>`).join('')}</select>`;
        else if (t === 'link_cut' || t === 'flag_off') box.innerHTML = `<label class="f">Objet</label><select id="fO" style="width:100%">${objs.map(x => `<option value="${esc(x.o.uid)}">${esc(x.rd.pa)} · ${esc(x.o.num ?? '')} ${esc(x.o.text)} ${esc(x.o.fn || '')}</option>`).join('')}</select>${t === 'link_cut' ? '<label class="f">Adresse déliée</label><select id="fG"></select>' : `<label class="f">Flag</label><select id="fF"><option value="W">E (écriture)</option><option value="T">T (transmission)</option><option value="C">C (communication)</option><option value="R">L (lecture)</option></select>`}`;
        else if (t === 'load_hs') box.innerHTML = `<label class="f">Sortie</label><select id="fC" style="width:100%">${chanOptions()}</select>`;
        else box.innerHTML = `<label class="f">Touche</label><select id="fS" style="width:100%">${senderOptions()}</select><label class="f">Nouveau mode</label><select id="fM"><option value="on">ON seul</option><option value="off">OFF seul</option><option value="toggle">Inversion</option></select>`;
        const fo = $('#fO', m), fg = $('#fG', m);
        if (fo && fg) { const up = () => { const x = sim.rt.objIndex[fo.value]; fg.innerHTML = x.o.links.map(g => `<option>${esc(g)}</option>`).join(''); }; fo.onchange = up; up(); }
      };
      $('#fT', m).onchange = draw; draw();
      $('#fNo', m).onclick = close;
      $('#fOk', m).onclick = () => {
        const t = $('#fT', m).value; const f = { id: `f${Date.now()}`, type: t, active: true };
        if (t === 'device_off' || t === 'device_dead' || t === 'unprogrammed') f.pa = $('#fA', m).value;
        if (t === 'link_cut') { f.uid = $('#fO', m).value; f.ga = $('#fG', m).value; }
        if (t === 'flag_off') { f.uid = $('#fO', m).value; f.flag = $('#fF', m).value; }
        if (t === 'load_hs') f.chan = $('#fC', m).value;
        if (t === 'mode_change') { f.sender = $('#fS', m).value; f.mode = $('#fM', m).value; }
        addFault(f); close();
      };
    });
  }
  function addFault(f) { S.cfg.faults.push(f); applyFaults(); renderLeft(); save(); toast('Panne ajoutée.'); }
  function applyFaults() {
    sim.faults = S.cfg.faults;
    for (const s of Object.values(sim.rt.senders)) {
      const mf = S.cfg.faults.find(f => f.active !== false && f.type === 'mode_change' && f.sender === s.uid);
      s.mode = mf ? mf.mode : (S.cfg.senderModes[s.uid] || s.autoMode);
    }
  }
  function randomFault() {
    const cands = [];
    sim.rt.devices.filter(d => d.kind === 'bouton' || d.kind === 'actionneur').forEach(d => { cands.push({ type: 'device_off', pa: d.pa }); cands.push({ type: 'device_dead', pa: d.pa }); cands.push({ type: 'unprogrammed', pa: d.pa }); });
    Object.values(sim.rt.objIndex).filter(x => x.o.links.length && x.rd.kind !== 'infra').forEach(x => {
      cands.push({ type: 'link_cut', uid: x.o.uid, ga: x.o.links[0] });
      if (x.o.W && x.rd.kind === 'actionneur') cands.push({ type: 'flag_off', uid: x.o.uid, flag: 'W' });
      if (x.o.T) cands.push({ type: 'flag_off', uid: x.o.uid, flag: 'T' });
    });
    Object.values(sim.rt.chans).filter(c => S.cfg.assoc[c.uid]).forEach(c => cands.push({ type: 'load_hs', chan: c.uid }));
    Object.values(sim.rt.senders).filter(s => s.sw).forEach(s => cands.push({ type: 'mode_change', sender: s.uid, mode: s.mode === 'toggle' ? 'on' : 'toggle' }));
    if (!cands.length) { toast('Pas assez d\'éléments pour créer une panne.'); return; }
    const f = cands[Math.floor(Math.random() * cands.length)];
    addFault({ id: `f${Date.now()}`, active: true, ...f });
  }

  // ---- Panneau droit
  function viewCommandes() {
    const btns = sim.rt.devices.filter(d => (d.kind === 'bouton' || d.kind === 'visu') && (d.senders.length || d.indicators.length));
    let h = `<h2>Boutons et entrées</h2>`;
    h += btns.length ? btns.map(rd => `<div class="dev-cmd"><div class="row between"><b class="small">${esc(rd.pa)} · ${devTitle(rd)}</b>${rd.dev.src === 'sim' ? '<span class="badge sim">simulé</span>' : ''}</div>${senderBlock(rd)}</div>`).join('') : '<div class="empty">Aucun bouton avec un objet lié.</div>';
    const chans = Object.values(sim.rt.chans);
    h += `<h2>Visu (commande directe des sorties)</h2>`;
    if (!chans.length) h += '<div class="empty">Aucune sortie d\'actionneur utilisée.</div>';
    const byPiece = {};
    chans.forEach(ch => { const L = scene3d.loads[S.cfg.assoc[ch.uid]]; const p = L ? (L.piece || 'Maquette') : 'Non associées à la maquette'; (byPiece[p] = byPiece[p] || []).push(ch); });
    for (const [p, list] of Object.entries(byPiece)) {
      h += `<h3>${esc(p)}</h3>` + list.map(ch => `<div><div class="nm small"><b>${esc(ch.label)}</b> <span class="muted">${esc(ch.rd.pa)}${S.cfg.assoc[ch.uid] ? ` · ${esc(S.cfg.assoc[ch.uid])}` : ''}</span></div>${loadControls(ch)}</div>`).join('');
    }
    return h;
  }
  function viewEnv() {
    const w = env.weather; const d = new Date(sim.time);
    const pad = n => String(n).padStart(2, '0');
    const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    let h = `<h2 style="margin-top:0">Temps</h2><p class="muted small">La vitesse se règle sur l'horloge, en haut à droite de la maquette.</p>
      <label class="f">Date et heure simulées</label><input type="datetime-local" value="${local}" data-act="settime">
      <div class="kv small" style="margin-top:8px"><span>Soleil</span><span data-bind="sun"></span><span>Luminosité extérieure</span><span data-bind="lux"></span></div>
      <h2>Météo</h2>
      <label class="f">Température extérieure : <b data-bind="tExt">${w.tempExt} °C</b></label><input type="range" min="-10" max="38" step="0.5" value="${w.tempExt}" data-w="tempExt" style="width:100%">
      <label class="f">Vent : <b data-bind="wind">${w.wind} km/h</b></label><input type="range" min="0" max="120" value="${w.wind}" data-w="wind" style="width:100%">
      <label class="f">Couverture nuageuse : <b data-bind="cloud">${w.cloud} %</b></label><input type="range" min="0" max="100" value="${w.cloud}" data-w="cloud" style="width:100%">
      <label class="row small" style="margin-top:8px"><input type="checkbox" data-w="rain" ${w.rain ? 'checked' : ''}> Pluie</label>
      <h2>Pièces</h2>`;
    h += Object.entries(env.rooms).map(([p, r]) => `<div class="tile"><div class="nm">${esc(p)}</div><label class="small"><input type="checkbox" data-presence="${esc(p)}" ${r.presence ? 'checked' : ''}> présence</label><div class="ctl small muted" data-room="${esc(p)}"></div></div>`).join('') || '<div class="empty">La maquette ne définit aucune pièce.</div>';
    const wins = Object.keys(env.windows);
    if (wins.length) h += `<h2>Fenêtres</h2>` + wins.map(f => `<label class="row small"><input type="checkbox" data-win="${esc(f)}" ${env.windows[f] ? 'checked' : ''}> ${esc(f.replace(/^FEN_/, ''))} ouverte</label>`).join('');
    return h;
  }
  function viewEnergie() {
    return `<h2>Puissance appelée</h2><div class="big" data-bind="pw">0 W</div><div class="muted small">Énergie depuis la remise à zéro : <b data-bind="wh">0 Wh</b></div>
      <button class="btn sm" data-act="energy-reset" style="margin-top:6px">Remettre à zéro</button>
      <h2>Par charge</h2><table class="t" id="enTable"><thead><tr><th>Charge</th><th>W</th><th>Wh</th></tr></thead><tbody></tbody></table>
      <p class="muted small">Puissances par défaut : éclairage 60 W (proportionnel au niveau en variation), volet ou BSO 150 W en mouvement, chauffage 1000 W. Modifiables dans la fiche de chaque actionneur.</p>`;
  }
  function loadPower(ch) {
    if (faultHS(ch)) return 0;
    const L = scene3d.loads[S.cfg.assoc[ch.uid]];
    const t = L ? L.type : null;
    const P = ch.params.power;
    if (ch.kind === 'dimmer') return (P ?? 60) * ch.st.level / 100;
    if (ch.kind === 'shutter' || ch.kind === 'bso') return ch.st.moving ? (P ?? 150) : 0;
    if (!ch.st.on) return 0;
    return P ?? (t === 'chauffage' ? 1000 : t === 'porte_garage' ? 0 : 60);
  }

  // ---- Moniteur
  function renderMonitorBar() {
    $('#monGa').innerHTML = Object.values(S.project.gas).sort((a, b) => E.cmpGa(a.addr, b.addr)).map(g => `<option value="${esc(g.addr)}">${esc(g.addr)} ${esc(g.name)}</option>`).join('');
    $('#monitor').classList.toggle('min', !!S.ui.monMin);
    $('#monToggle').textContent = S.ui.monMin ? 'Ouvrir le moniteur' : 'Réduire';
    if (S.ui.monView === 'chrono') chronoChips();
  }
  let monPaused = false; const monRows = [];
  function monRow(t) {
    const g = S.project.gas[t.ga];
    const typ = ({ write: 'Écriture', read: 'Lecture', response: 'Réponse', sys: 'Système' })[t.type] || t.type;
    return `<tr class="${t.type}"><td>${fmtTime(t.time)}</td><td>${esc(t.src)}</td><td>${esc(t.srcName || '')}</td><td><b>${esc(t.ga)}</b></td><td>${esc(g ? g.name : '')}</td><td>${typ}</td><td>${esc(t.dpt || '')}</td><td>${t.type === 'read' ? '' : esc(E.fmtValue(t.value, t.dpt))}</td></tr>`;
  }
  function monitorPush(t) {
    flashBus();
    const tk = $('#monTicker');
    if (tk) { const g = S.project.gas[t.ga]; tk.textContent = t.type === 'sys' ? `${fmtTime(t.time)} · ${t.value}` : `${fmtTime(t.time)} · ${t.src} → ${t.ga}${g ? ` ${g.name}` : ''} · ${t.type === 'read' ? 'lecture' : E.fmtValue(t.value, t.dpt)}`; }
    if (monPaused) return;
    monRows.push(t); if (monRows.length > 400) monRows.shift();
    monDirty = true;
  }
  let monDirty = false;
  function monitorRender() {
    if (!monDirty) return; monDirty = false;
    const f = ($('#monFilter').value || '').toLowerCase();
    const rows = monRows.filter(t => !f || `${t.src} ${t.srcName} ${t.ga} ${(S.project.gas[t.ga] || {}).name}`.toLowerCase().includes(f));
    const box = $('#monBox'); const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    $('#monBody').innerHTML = rows.map(monRow).join('');
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  // ---- Chronogramme
  const CH_COLORS = ['#2F6FB3', '#C2410C', '#15803D', '#7C3AED', '#B45309', '#0E7490'];
  function chronoChips() {
    const list = S.ui.chronoGas || (S.ui.chronoGas = []);
    $('#chGa').innerHTML = Object.values(S.project.gas).sort((a, b) => E.cmpGa(a.addr, b.addr)).filter(g => !list.includes(g.addr)).map(g => `<option value="${esc(g.addr)}">${esc(g.addr)} ${esc(g.name)}</option>`).join('');
    $('#chChips').innerHTML = list.map((g, i) => `<span class="chip"><i style="background:${CH_COLORS[i % CH_COLORS.length]}"></i>${esc(g)}<button data-chdel="${esc(g)}" aria-label="Retirer ${esc(g)}">×</button></span>`).join('') || '<span class="muted small">Choisis une adresse à tracer.</span>';
  }
  function chronoDraw() {
    const box = $('#chronoBox'); if (box.hidden || S.ui.monMin) return;
    const cv = $('#chCanvas'); const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
    const txt = css('--text'), txt2 = css('--text-2'), line = css('--line');
    const list = S.ui.chronoGas || []; const win = +($('#chWin').value || 300) * 1000;
    const t1 = sim.time, t0 = t1 - win; const L = 190, Rm = 12, axis = 18;
    g.font = '11px Barlow, Verdana, sans-serif';
    if (!list.length) { g.fillStyle = txt2; g.fillText('Ajoute une ou plusieurs adresses de groupe pour suivre leur valeur dans le temps.', 12, 22); return; }
    const lh = (H - axis - 6) / list.length; const X = t => L + (t - t0) / win * (W - L - Rm);
    // axe des temps
    g.strokeStyle = line; g.fillStyle = txt2; g.lineWidth = 1;
    const steps = [1, 5, 10, 30, 60, 300, 600, 1800, 3600, 7200].map(x => x * 1000); const st = steps.find(x => win / x <= 8) || 7200000;
    for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) {
      const x = X(t); g.beginPath(); g.moveTo(x, 4); g.lineTo(x, H - axis); g.stroke();
      const d = new Date(t); g.fillText(d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: st < 60000 ? '2-digit' : undefined }), x - 18, H - 5);
    }
    list.forEach((ga, i) => {
      const y0 = 4 + i * lh, y1 = y0 + lh - 6; const col = CH_COLORS[i % CH_COLORS.length];
      const gi = S.project.gas[ga] || {}; const ev = sim.monitor.filter(t => t.ga === ga && t.type !== 'read');
      let before = null; const pts = [];
      for (const t of ev) { if (t.time < t0) before = t; else pts.push(t); }
      const binary = E.mainType(gi.dpt) === '1' || ev.every(t => t.value === 0 || t.value === 1);
      const vals = pts.map(t => +t.value).concat(before ? [+before.value] : []);
      let lo = binary ? 0 : Math.min(...vals), hi = binary ? 1 : Math.max(...vals);
      if (!isFinite(lo)) { lo = 0; hi = 1; } if (hi === lo) { hi += 1; lo -= 1; }
      const Y = v => y1 - ((+v - lo) / (hi - lo)) * (y1 - y0 - 4) - 2;
      const last = pts.length ? pts[pts.length - 1] : before;
      const compact = lh < 46;
      g.fillStyle = txt; g.font = '600 11.5px Barlow, Verdana, sans-serif'; g.fillText(`${ga}`, 8, y0 + 12);
      g.font = '11px Barlow, Verdana, sans-serif';
      if (last) { g.fillStyle = col; g.fillText(E.fmtValue(last.value, last.dpt), compact ? 64 : 8, compact ? y0 + 12 : y0 + 38); }
      if (!compact || lh > 30) { g.fillStyle = txt2; g.fillText((gi.name || '').slice(0, 30), 8, y0 + (compact ? 25 : 25)); }
      if (!binary) { g.fillStyle = txt2; g.fillText(E.fmtValue(hi, gi.dpt), L - 62, y0 + 10); g.fillText(E.fmtValue(lo, gi.dpt), L - 62, y1); }
      g.strokeStyle = line; g.beginPath(); g.moveTo(L, y1 + 3); g.lineTo(W - Rm, y1 + 3); g.stroke();
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
      let cur = before ? +before.value : null; let started = false;
      const go = (x, y) => { if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y); };
      if (cur != null) go(L, Y(cur));
      for (const t of pts) { const x = X(t.time); if (cur != null) go(x, Y(cur)); else started = false; go(x, Y(t.value)); cur = +t.value; }
      if (cur != null) go(W - Rm, Y(cur));
      g.stroke(); g.lineWidth = 1;
      g.fillStyle = col; for (const t of pts) { g.beginPath(); g.arc(X(t.time), Y(t.value), 2.5, 0, 6.3); g.fill(); }
    });
  }
  function setMonView(v) {
    S.ui.monView = v;
    $$('#monSeg button').forEach(b => b.classList.toggle('on', b.dataset.mview === v));
    $('#chronoBox').hidden = v !== 'chrono'; $('#monBox').hidden = v === 'chrono';
    $('#monitor').classList.toggle('chrono-on', v === 'chrono'); scene3d.resize();
    ['#monFilter', '[data-act="mon-pause"]', '[data-act="mon-clear"]', '[data-act="mon-csv"]'].forEach(q => { $(q).hidden = v === 'chrono'; });
    if (v === 'chrono') { chronoChips(); chronoDraw(); }
  }
  let busT;
  let busPulseAt = 0;
  function flashBus() {
    const l = $('#busLed'); l.classList.add('on'); clearTimeout(busT); busT = setTimeout(() => l.classList.remove('on'), 140);
    const now = performance.now(); if (now - busPulseAt < 250) return; busPulseAt = now;
    const p = $('#busPulse'); if (p) { p.classList.remove('go'); void p.offsetWidth; p.classList.add('go'); }
  }

  // ---------------------------------------------------------------- mises à jour dynamiques
  function updateDynamic() {
    $$('[data-st]').forEach(el => { const ch = sim.rt.chans[el.dataset.st]; if (ch) el.textContent = loadStateText(ch); });
    $$('[data-led]').forEach(el => {
      const s = sim.rt.senders[el.dataset.led]; if (!s) return;
      const fb = s.fb.find(o => sim.objVal[o.uid] !== undefined);
      const v = fb ? sim.objVal[fb.uid] : (s.sw && s.sw.W ? sim.objVal[s.sw.uid] : s.mem);
      el.classList.toggle('on', !!(+v));
    });
    $$('[data-ledobj]').forEach(el => el.classList.toggle('on', !!(+sim.objVal[el.dataset.ledobj])));
    const act = document.activeElement;
    $$('[data-visu-level],[data-visu-pos],[data-visu-slat]').forEach(el => {
      if (el === act) return;
      const ch = sim.rt.chans[el.dataset.visuLevel || el.dataset.visuPos || el.dataset.visuSlat]; if (!ch) return;
      el.value = Math.round(el.dataset.visuLevel ? ch.st.level : el.dataset.visuPos ? ch.st.pos : ch.st.slat);
    });
    const d = new Date(sim.time);
    $('#clockH').textContent = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('#clockD').textContent = `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${sim.paused ? 'pause' : `×${sim.speed}`}`;
    const b = k => $(`[data-bind="${k}"]`);
    if (b('sun')) b('sun').textContent = env.sun.el > 0 ? `${Math.round(env.sun.el * 57.3)}° de hauteur, azimut ${Math.round(env.sun.az * 57.3)}°` : 'sous l\'horizon';
    if (b('lux')) b('lux').textContent = `${Math.round(env.outdoorLux).toLocaleString('fr-FR')} lx`;
    $$('[data-room]').forEach(el => { const r = env.rooms[el.dataset.room]; if (r) el.textContent = `${r.T.toFixed(1)} °C · CO₂ ${Math.round(r.co2)} ppm`; });
    if (b('pw')) {
      let tot = 0; const rows = [];
      for (const ch of Object.values(sim.rt.chans)) { const p = loadPower(ch); tot += p; rows.push([ch, p]); }
      b('pw').textContent = `${Math.round(tot)} W`; b('wh').textContent = `${energy.wh.toFixed(1)} Wh`;
      $('#enTable tbody').innerHTML = rows.map(([ch, p]) => `<tr><td>${esc(ch.label)}<div class="muted">${esc(ch.rd.pa)}</div></td><td>${Math.round(p)}</td><td>${(energy.byLoad[ch.uid] || 0).toFixed(1)}</td></tr>`).join('');
    }
  }

  // ---------------------------------------------------------------- import
  async function importKnx(file) {
    if (!file) return;
    const prog = $('#loadingTxt'); $('#loading').hidden = false; prog.textContent = 'Lecture du fichier…';
    busy = true;
    try {
      const p = await KnxParse.parse(await file.arrayBuffer(), { progress: m => { prog.textContent = m; } });
      const exoK = S.cfg.exoKnx, exoT = S.cfg.exercise; // AJOUT CFA : l'exercice KNX en cours reste actif après l'import
      S.project = p; S.cfg.assoc = {}; S.cfg.devAssoc = {}; S.cfg.maq = {}; S.cfg.sabotage = []; S.cfg.libId = null; S.cfg.diffStart = null; S.cfg.senderModes = {}; S.cfg.loadParams = {}; S.cfg.faults = []; S.cfg.answers = []; S.cfg.results = null;
      S.cfg.exercise = { title: p.meta.name, consigne: '', tests: [] };
      if (exoK) { S.cfg.exoKnx = exoK; S.cfg.exercise = exoT; } // AJOUT CFA
      S.ui.dev = null; S.ui.nav = exoK ? 'programmer' : 'verifier'; monRows.length = 0; sim.resetStates && sim.rt && sim.resetStates();
      rebuild();
      S.settings.maquette = 'auto'; S.cfg.maq = {}; scene3d.loadAuto(true); autoModules(); renderAll(); save();
      toast(`${p.meta.name} importé : ${p.devices.length} appareils, ${Object.keys(p.gas).length} adresses.`, 4000);
      if (exoK) { const pb = CFA.exoProblems(S); if (pb.length) setTimeout(() => toast(`Exercice : ${pb.join(' · ')}`, 9000), 4200); } // AJOUT CFA
    } catch (e) {
      toast(e.message || 'Fichier illisible.', 6000);
    } finally { busy = false; $('#loading').hidden = true; prog.textContent = 'Chargement de la maquette…'; }
  }
  function autoModules() {
    const mods = Object.values(scene3d.byName).filter(o => o.userData.knx_type === 'module_knx').map(o => o.name);
    if (!mods.length) return;
    const used = new Set(Object.values(S.cfg.devAssoc));
    const free = mods.filter(m => !used.has(m));
    const acts = sim.rt.devices.filter(d => d.kind === 'actionneur' && d.chans.length && !mods.includes(S.cfg.devAssoc[d.pa]));
    for (const d of acts) {
      const dim = d.chans.some(c => c.kind === 'dimmer');
      const i = free.findIndex(m => (dim ? /VAR/ : /ACT/).test(m)); const k = i >= 0 ? i : 0;
      if (!free.length) break;
      S.cfg.devAssoc[d.pa] = free.splice(k, 1)[0];
    }
  }
  function autoAssoc(silent) {
    const loads = Object.values(scene3d.loads || {});
    const used = new Set(Object.values(S.cfg.assoc)); let n = 0;
    const num = s => { const m = String(s).match(/(\d+)(?!.*\d)/); return m ? +m[1] : null; };
    const chans = Object.values(sim.rt.chans).filter(c => !S.cfg.assoc[c.uid]);
    for (const ch of chans) {
      const gaNames = ch.objs.flatMap(o => o.links).map(g => (S.project.gas[g] || {}).name || '').join(' ').toLowerCase();
      const cand = loads.filter(o => !used.has(o.id) && (LOAD_COMPAT[ch.kind] || []).includes(o.type));
      let best = null, score = -1;
      for (const o of cand) {
        let sc = 0; const on = o.id.toLowerCase();
        if (o.piece && gaNames.includes(String(o.piece).toLowerCase())) sc += 3;
        const nn = num(o.id); const nl = num(gaNames) ?? num(ch.label);
        if (nn != null && nl != null && nn === nl) sc += 2;
        if (ch.kind === 'dimmer' && /^var_/.test(on)) sc += 2;
        if (ch.kind === 'bso' && /^bso_/.test(on)) sc += 2;
        if (ch.kind === 'shutter' && /^vr_/.test(on)) sc += 2;
        if (sc > score) { score = sc; best = o; }
      }
      if (best && score >= 0) { S.cfg.assoc[ch.uid] = best.id; used.add(best.id); n++; }
    }
    const plates = Object.values(scene3d.byName).filter(o => o.userData.knx_type === 'bouton_poussoir').map(o => o.name).filter(nm => !Object.values(S.cfg.devAssoc).includes(nm)).sort();
    sim.rt.devices.filter(d => (d.kind === 'bouton' || d.kind === 'visu') && d.senders.length && !S.cfg.devAssoc[d.pa]).forEach(d => { const p = plates.shift(); if (p) { S.cfg.devAssoc[d.pa] = p; n++; } });
    autoModules();
    if (!silent) toast(n ? `${n} association(s) proposée(s). Vérifie-les dans la liste.` : 'Aucune association évidente trouvée.');
    renderAll(); save();
  }

  // ---------------------------------------------------------------- export
  function exportCsv() {
    const rows = [['Group name', 'Address', 'Central', 'Unfiltered', 'Description', 'DatapointType', 'Security']];
    const gas = Object.values(S.project.gas).sort((a, b) => E.cmpGa(a.addr, b.addr));
    const mains = {}, mids = {};
    for (const g of gas) {
      const [m, mi] = g.addr.split('/');
      if (!mains[m]) { mains[m] = 1; rows.push([(g.path || [])[0] || `Groupe ${m}`, `${m}/-/-`, '', '', '', '', 'Auto']); }
      if (!mids[`${m}/${mi}`]) { mids[`${m}/${mi}`] = 1; rows.push([(g.path || [])[1] || `Sous-groupe ${m}/${mi}`, `${m}/${mi}/-`, '', '', '', '', 'Auto']); }
      const d = g.dpt ? (g.dpt.includes('.') ? `DPST-${g.dpt.split('.')[0]}-${+g.dpt.split('.')[1]}` : `DPT-${g.dpt}`) : '';
      rows.push([g.name, g.addr, '', '', g.desc || '', d, 'Auto']);
    }
    offerFile(`${S.project.meta.name.replace(/[^\w\-]+/g, '_')}_adresses.csv`, rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  }
  function exportMonitor() {
    const rows = [['Heure', 'Source', 'Appareil', 'Adresse', 'Nom', 'Type', 'DPT', 'Valeur']].concat(monRows.map(t => [fmtTime(t.time), t.src, t.srcName || '', t.ga, (S.project.gas[t.ga] || {}).name || '', t.type, t.dpt || '', t.type === 'read' ? '' : E.fmtValue(t.value, t.dpt)]));
    offerFile('moniteur_bus.csv', rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  }
  function exportReport() {
    const X = S.cfg.exercise; const R = S.cfg.results || [];
    const ok = R.filter(r => r.ok).length;
    let md = `# ${X.title}\n\nProjet : ${S.project.meta.name}  \nDate : ${new Date().toLocaleString('fr-FR')}\n\n## Consigne\n\n${X.consigne}\n\n## Tests de fonctionnement : ${ok} / ${R.length} (${R.length ? Math.round(ok / R.length * 100) : 0} %)\n\n| N° | Test | Résultat | Détail |\n|---|---|---|---|\n`;
    R.forEach((r, i) => { md += `| ${i + 1} | ${r.t.label} | ${r.ok ? 'Réussi' : 'Échec'} | ${testText(r.t)}${r.ok ? '' : ` (obtenu : ${r.got})`} |\n`; });
    const dg = diag.filter(d => d.sev !== 'info');
    md += `\n## Diagnostic de programmation\n\n${dg.length ? dg.map(d => `- **${d.sev === 'erreur' ? 'Erreur' : 'Avertissement'}** : ${d.title}. ${d.detail}`).join('\n') : 'Aucune erreur ni avertissement.'}\n`;
    if (S.cfg.answers.length) md += `\n## Recherche de pannes\n\n${S.cfg.answers.map(a => `- ${a.ok ? 'Juste' : 'Faux'} : ${a.pa}, ${FAULT_TYPES[a.type]}${a.why ? ` (« ${a.why} »)` : ''}`).join('\n')}\n`;
    offerFile(`compte_rendu_${X.title.replace(/[^\w\-]+/g, '_')}.md`, md);
  }

  // ---------------------------------------------------------------- événements
  function setPath(obj, path, val) {
    const ks = path.split('.'); let o = obj;
    ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
    o[ks[ks.length - 1]] = val;
  }
  let holdUid = null;
  function bind() {
    document.addEventListener('click', e => {
      const t = e.target.closest('button, a[data-v], [data-nav], [data-dev], [data-diag], [data-bdev], input[type=checkbox]'); if (!t) return;
      if (t === document.body) return; // CORRECTIF CFA : <body data-nav> faisait d'un clic dans le vide un changement d'onglet (panneau remis en haut)
      const ds = t.dataset;
      if (ds.tour != null) { if (ds.tour === 'end') tour(99); else tour(+ds.tour); return; }
      if (ds.mview) { if (S.ui.monMin) { S.ui.monMin = false; renderMonitorBar(); scene3d.resize(); } setMonView(ds.mview); save(); return; }
      if (ds.chdel) { S.ui.chronoGas = (S.ui.chronoGas || []).filter(g => g !== ds.chdel); chronoChips(); chronoDraw(); save(); return; }
      if (ds.left) { S.ui.left = ds.left; renderLeft(); save(); return; }
      if (ds.right) { S.ui.right = ds.right; renderRight(); save(); return; }
      if (ds.proj) { S.ui.projTab = ds.proj; S.ui.dev = null; renderLeft(); return; }
      if (ds.dev && !ds.act) { S.ui.dev = ds.dev; renderLeft(); $('#panelBody').scrollTop = 0; return; }
      if (ds.press) { sim.press(ds.press, ds.how); return; }
      if (ds.visu) { const ch = sim.rt.chans[ds.visu]; if (ch) visuSend(ch, ds.v); return; }
      if (ds.speed != null) { const v = +ds.speed; sim.paused = v === 0; if (v) sim.speed = v; $$('#speedSeg button').forEach(b => b.classList.toggle('on', b === t)); return; }
      if (ds.pscale) { S.settings.plateScale = +ds.pscale; scene3d.placePlates(); renderPanel(); save(); return; }
      if (ds.pwall) { setPlate(ds.pwall, { wall: ds.w2 }); renderPanel(); return; }
      if (ds.nav) { e.preventDefault(); S.ui.nav = ds.nav; S.ui.dev = null; renderPanel(); $('#panelBody').scrollTop = 0; save(); return; }
      if (ds.ftab) { S.ui.fTab = ds.ftab; renderPanel(); $('#panelBody').scrollTop = 0; return; }
      if (ds.dfilt) { S.ui.diagFilter = ds.dfilt; renderLeft(); return; }
      if (ds.m) { switchMode(ds.m); return; }
      if (ds.diag != null) { const d = diag.filter(x => (S.ui.diagFilter || 'tout') === 'tout' || x.sev === S.ui.diagFilter)[+ds.diag]; if (d) focusDiag(d); return; }
      if (ds.v && (t.closest('#viewSeg') || t.closest('#panelBody'))) { e.preventDefault(); setCenter(ds.v); return; }
      if (ds.bdev) { S.ui.busSel = ds.bdev; renderBus(); return; }
      const a = ds.act; if (!a) return;
      const acts = {
        'pop-close': closePop,
        'pop-bus': () => { closePop(); setCenter('bus'); },
        presence: () => { const r = env.rooms[ds.p]; if (r) r.presence = !r.presence; closePop(); renderRight(); },
        window: () => { env.windows[ds.f] = !env.windows[ds.f]; closePop(); renderRight(); },
        import: async () => importKnx(await pickFile('.knxproj')),
        newproj: () => {
          if (!confirm('Créer un projet vierge ? Le projet actuel sera remplacé (pense à exporter ta sauvegarde).')) return;
          S.project = { meta: { name: 'Nouveau projet', ets: 'Simulateur', tool: '' }, gas: {}, ranges: [], devices: [], rooms: [] };
          Object.assign(S.cfg, { assoc: {}, devAssoc: {}, senderModes: {}, loadParams: {}, faults: [], answers: [], results: null, exercise: { title: 'Nouvel exercice', consigne: '', tests: [] } });
          S.ui.projTab = 'ajouter'; rebuild();
        },
        devback: () => { S.ui.dev = null; renderLeft(); },
        devdel: () => { if (!confirm('Supprimer cet appareil du projet ?')) return; S.project.devices = S.project.devices.filter(d => (d.pa || d.id) !== ds.pa); S.ui.dev = null; rebuild(); },
        'simcfg-save': () => saveSimCfg(ds.pa),
        'scen-add': () => { const d = S.project.devices.find(x => x.pa === ds.pa); d.cfg.actions = d.cfg.actions || []; d.cfg.actions.push({ ga: '', value: 1, dpt: '1.001' }); renderLeft(); },
        'clock-add': () => { const d = S.project.devices.find(x => x.pa === ds.pa); d.cfg.events = d.cfg.events || []; d.cfg.events.push({ time: '07:00', value: 1 }); renderLeft(); },
        'ga-add': () => addGaModal(),
        'ga-del': () => { if (!confirm(`Supprimer l'adresse ${ds.ga} et toutes ses liaisons ?`)) return; delete S.project.gas[ds.ga]; S.project.devices.forEach(d => d.objects.forEach(o => { o.links = o.links.filter(g => g !== ds.ga); })); rebuild(); },
        'ga-csv': exportCsv,
        'add-cat': addCatalog,
        'add-act': addSimActuator, 'add-btn': addSimButton, 'add-sensor': addSimSensor, 'add-logic': addSimLogic,
        'auto-assoc': () => autoAssoc(false),
        'clear-assoc': () => { S.cfg.assoc = {}; S.cfg.devAssoc = {}; renderAll(); save(); },
        'load-glb': loadGlbFile,
        'diag-appr': () => { S.settings.diagApprenti = t.checked; save(); },
        'run-tests': () => { const w = JSON.stringify(env.weather); S.cfg.results = E.runTests(sim, S.cfg.exercise.tests, env); Object.assign(env.weather, JSON.parse(w)); S.cfg.resultsAt = Date.now(); renderLeft(); save(); },
        report: exportReport,
        'test-new': () => editTest(null), 'test-edit': () => editTest(+ds.i),
        'test-del': () => { S.cfg.exercise.tests.splice(+ds.i, 1); S.cfg.results = null; renderLeft(); save(); },
        answer: () => {
          const pa = $('#ansDev').value, type = $('#ansType').value, why = $('#ansWhy').value;
          const f = sessionFaults().find(x => x.type === type && faultTargetPa(x) === pa && !S.cfg.answers.some(a => a.ok && a.fault === x.id));
          S.cfg.answers.push({ pa, type, why, ok: !!f, fault: f && f.id, at: Date.now() });
          toast(f ? 'Bonne réponse : panne identifiée.' : 'Ce n\'est pas cette panne. Continue tes mesures.'); renderLeft(); save();
        },
        'fault-new': editFault, 'fault-rand': randomFault,
        'fault-del': () => { S.cfg.faults.splice(+ds.i, 1); applyFaults(); renderLeft(); save(); },
        'pin-save': () => { const v = ($('#newPin') || {}).value || ''; if (v.trim().length < 4) { toast('4 caractères minimum.'); return; } S.settings.pin = v.trim(); save(); toast('Code formateur modifié.'); },
        'ans-clear': () => { S.cfg.answers = []; renderLeft(); save(); },
        'energy-reset': () => { energy = { wh: 0, byLoad: {} }; },
        'mon-pause': () => { monPaused = !monPaused; t.textContent = monPaused ? 'Reprendre' : 'Pause'; },
        'mon-clear': () => { monRows.length = 0; monDirty = true; monitorRender(); },
        'mon-csv': exportMonitor,
        'mon-write': () => monSend('write'), 'mon-read': () => monSend('read'),
        'mon-toggle': () => { S.ui.monMin = !S.ui.monMin; renderMonitorBar(); scene3d.resize(); save(); },
        home: () => scene3d.home(),
        'focus-tab': () => { setCenter('3d'); scene3d.focus(scene3d.byName.TAB_Atelier ? 'TAB_Atelier' : 'TAB_Cabine'); },
        // AJOUT CFA : chaque clic sur « Commandes » passe à la commande suivante (1, 2, 3… puis retour à 1)
        'focus-bp': () => {
          setCenter('3d');
          let names = currentPlates().map(P => P.n).filter(n => scene3d.byName[n]);
          if (!names.length) names = Object.values(scene3d.byName).filter(o => /^bouton_/.test(o.userData.knx_type || '') && o.visible !== false).map(o => o.name).sort();
          if (!names.length) return;
          scene3d.cfaBp = ((scene3d.cfaBp ?? -1) + 1) % names.length;
          const n = names[scene3d.cfaBp]; scene3d.focus(n);
          const pa = Object.entries(S.cfg.devAssoc).find(([, v]) => v === n); const rd = pa && sim.rt.devices.find(d => d.pa === pa[0]);
          if (names.length > 1) t.textContent = `Commandes ${scene3d.cfaBp + 1}/${names.length}`;
          toast(`Commande ${scene3d.cfaBp + 1} / ${names.length}${rd ? ` : ${rd.pa} ${rd.dev.name || rd.dev.product || ''}` : ''}${names.length > 1 ? ' · reclique pour la suivante' : ''}`, 2200);
        },
        'regen-auto': () => { scene3d.loadAuto(true); autoModules(); renderAll(); save(); toast('Cabine reconstruite à partir du projet.'); },
        'plates-reset': () => { const keep = {}; const cur = new Set(currentPlates().map(P => P.n)); Object.entries(S.settings.plates || {}).forEach(([k, v]) => { if (!cur.has(k)) keep[k] = v; }); S.settings.plates = keep; S.settings.plateScale = 1.6; scene3d.placePlates(); renderPanel(); save(); },
        ceiling: () => { scene3d.ceiling = !scene3d.ceiling; scene3d.applyCeiling(); t.classList.toggle('on', !scene3d.ceiling); t.setAttribute('aria-pressed', !scene3d.ceiling); },
        'save-export': () => offerFile(`simulateur_knx_${S.project.meta.name.replace(/[^\w\-]+/g, '_')}.json`, JSON.stringify({ ...S, time: sim.time, env: { weather: env.weather } })),
        'save-import': async () => {
          const f = await pickFile('.json'); if (!f) return;
          try { const s = JSON.parse(await f.text()); if (!s.project || !s.cfg) throw new Error(); S = s; S.ui = S.ui || demoState().ui; sim.time = S.time || sim.time; Object.assign(env.weather, (S.env || {}).weather || {}); await switchMaquette(S.settings.maquette === 'perso' ? 'atelier' : S.settings.maquette); rebuild(); toast('Sauvegarde chargée.'); } catch (e) { toast('Ce fichier n\'est pas une sauvegarde du simulateur.'); }
        },
        'save-reset': () => { if (!confirm('Revenir à la démonstration ? Le travail non exporté sera perdu.')) return; S = demoState(); sim.time = S.time; switchMaquette('atelier').then(() => rebuild()); },
        menu: () => openMenu(),
        tour: () => tour(0),
        bus3d: () => { scene3d.showBus = !scene3d.showBus; t.classList.toggle('on', scene3d.showBus); t.setAttribute('aria-pressed', scene3d.showBus); },
        'ch-add': () => { const g = $('#chGa').value; if (!g) return; S.ui.chronoGas = (S.ui.chronoGas || []).concat(g).slice(-6); chronoChips(); chronoDraw(); save(); },
        'sab-ref': setReference,
        'eval-save': saveEvaluation,
        'show-note': () => { S.settings.showNote = t.checked; save(); },
        'base-save': () => { snapshotBase(); save(); toast('État de l\'exercice mémorisé pour les prochains apprentis.'); },
        'who': () => whoModal(tt => startSession(tt)),
        'proj': () => { document.body.classList.toggle('proj'); t.classList.toggle('on'); setTimeout(() => scene3d.resize(), 50); },
        'tr-add': () => { const nom = $('#tNom').value.trim(), prenom = $('#tPre').value.trim(); if (!nom && !prenom) { toast('Indique au moins un nom.'); return; } (S.trainees = S.trainees || []).push({ id: `a${Date.now()}`, nom: nom.toUpperCase(), prenom, groupe: $('#tGrp').value.trim() }); renderPanel(); save(); },
        'tr-del': () => { if (!confirm('Retirer cet apprenti de la liste ? Ses évaluations sont conservées.')) return; S.trainees = (S.trainees || []).filter(x => x.id !== ds.id); renderPanel(); save(); },
        'tr-csv': async () => {
          const f = await pickFile('.csv,.txt'); if (!f) return;
          const lines = (await f.text()).split(/\r?\n/).map(l => l.split(/[;,\t]/).map(c => c.trim().replace(/^"|"$/g, ''))).filter(c => c[0]);
          let n = 0; for (const [nom, prenom = '', groupe = ''] of lines) { if (/^nom$/i.test(nom)) continue; if ((S.trainees || []).some(x => x.nom === nom.toUpperCase() && x.prenom === prenom)) continue; (S.trainees = S.trainees || []).push({ id: `a${Date.now()}${n}`, nom: nom.toUpperCase(), prenom, groupe }); n++; }
          toast(`${n} apprenti(s) ajouté(s).`); renderPanel(); save();
        },
        'hist-del': () => { if (!confirm('Supprimer cette évaluation ?')) return; S.history = (S.history || []).filter(x => x.id !== ds.id); renderPanel(); save(); },
        'hist-fiche': () => { const e = (S.history || []).find(x => x.id === ds.id); if (e) offerFile(`fiche_${san2(e.nom + '_' + e.prenom)}_${new Date(e.date).toISOString().slice(0, 10)}.html`, ficheHtml(e)); },
        'hist-csv': () => {
          const H = (S.history || []).filter(h => !S.ui.sGroup || h.groupe === S.ui.sGroup).sort((a, b) => a.date - b.date);
          const head = ['Date', 'Heure', 'Nom', 'Prénom', 'Groupe', 'Exercice', 'Note /20', ...Object.keys(COMP).map(k => `${k} ${COMP[k].label}`), 'Tests réussis', 'Pannes trouvées', 'Poste'];
          const rows = H.map(e => [new Date(e.date).toLocaleDateString('fr-FR'), new Date(e.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), e.nom, e.prenom, e.groupe, e.exo, e.note != null ? String(e.note).replace('.', ',') : '', ...Object.keys(COMP).map(k => (e.comp[k] != null ? levelOf(e.comp[k])[1] : '')), e.tests ? `${e.tests.ok}/${e.tests.total}` : '', e.pannes ? `${e.pannes.trouvees}/${e.pannes.total}` : '', e.poste || '']);
          offerFile(`notes_simulateur_knx${S.ui.sGroup ? `_${san2(S.ui.sGroup)}` : ''}.csv`, '\ufeff' + [head].concat(rows).map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n'));
        },
        'hist-export': () => offerFile('suivi_apprentis_simulateur_knx.json', JSON.stringify({ type: 'releve-simulateur-knx', v: 1, trainees: S.trainees || [], history: S.history || [] }, null, 1)),
        'hist-import': async () => {
          const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json'; inp.multiple = true;
          inp.onchange = async () => {
            let nh = 0, nt = 0;
            for (const f of Array.from(inp.files)) {
              try {
                const d = JSON.parse(await f.text()); if (d.type !== 'releve-simulateur-knx') continue;
                for (const t of d.trainees || []) if (!(S.trainees || []).some(x => x.id === t.id || (x.nom === t.nom && x.prenom === t.prenom))) { (S.trainees = S.trainees || []).push(t); nt++; }
                for (const e of d.history || []) if (!(S.history || []).some(x => x.id === e.id)) { const tt = (S.trainees || []).find(x => x.nom === e.nom && x.prenom === e.prenom); (S.history = S.history || []).push({ ...e, traineeId: tt ? tt.id : e.traineeId }); nh++; }
              } catch (err) { /* fichier ignoré */ }
            }
            toast(`${nh} évaluation(s) et ${nt} apprenti(s) importés.`); renderPanel(); save();
          };
          inp.click();
        },
        'opt-bso': () => { S.settings.atelierBso = t.checked; scene3d.applyOptions(); scene3d.placePlates(); renderAll(); save(); toast(t.checked ? 'BSO ajouté à la cabine.' : 'BSO retiré de la cabine.'); },
        'lib-load': () => loadScenario(ds.id, false), 'lib-sol': () => { if (!corrigesMasques()) loadScenario(ds.id, true); },
        'bus-readpa': () => { const r = sim.readPA(); toast(r.length ? `Adresse(s) en mode programmation : ${r.join(', ')}` : 'Aucun appareil ne répond : aucune LED de programmation allumée.', 4000); renderBus(); },
        'bus-clear': () => { busMeas = {}; renderBus(); },
        'bus-volt': () => { const v = sim.voltage(ds.pa); busMeas[ds.pa] = { volt: v }; (S.cfg.measures = S.cfg.measures || []).push({ pa: ds.pa, kind: 'tension', at: Date.now() }); save(); if (S.ui.center !== 'bus') toast(`Tension bus aux bornes de ${ds.pa} : ${v.toFixed(1)} V DC`); sim.log({ type: 'sys', src: 'Multimètre', ga: '—', value: `Tension bus aux bornes de ${ds.pa} : ${v.toFixed(1)} V DC` }); renderBus(); },
        'bus-prog': () => {
          const pa = ds.pa; const powered = sim.voltage(pa) > 0 && !sim.fault('device_dead', f => f.pa === pa);
          if (!powered) { toast('La LED de programmation ne s\'allume pas.'); return; }
          sim.setProg(pa, !(sim.prog || {})[pa]); renderBus();
        },
        'bus-replace': () => {
          if (!confirm(`Remplacer l'appareil ${ds.pa} par un appareil neuf de même référence, puis charger son adresse physique et son programme ?`)) return;
          const f = sim.faults.find(x => x.active !== false && x.type === 'device_dead' && x.pa === ds.pa);
          if (f) { f.active = false; f.resolved = 'remplacement'; applyFaults(); }
          (S.cfg.repairs = S.cfg.repairs || []).push({ pa: ds.pa, action: 'remplacement', ok: !!f, at: Date.now() });
          sim.log({ type: 'sys', src: 'ETS', ga: '—', value: `${ds.pa} remplacé et reprogrammé` });
          toast(`Appareil ${ds.pa} remplacé et reprogrammé.`); renderBus(); renderPanel(); save();
        },
        'bus-reprog': () => {
          const f = sim.faults.find(x => x.active !== false && x.type === 'unprogrammed' && x.pa === ds.pa);
          const off = sim.voltage(ds.pa) === 0 || sim.fault('device_dead', x => x.pa === ds.pa);
          if (off) { (S.cfg.repairs = S.cfg.repairs || []).push({ pa: ds.pa, action: 'reprogrammation', ok: false, at: Date.now() }); toast(`Échec du téléchargement : ${ds.pa} ne répond pas.`); save(); return; }
          if (f) { f.active = false; f.resolved = 'reprogrammation'; applyFaults(); }
          (S.cfg.repairs = S.cfg.repairs || []).push({ pa: ds.pa, action: 'reprogrammation', ok: !!f, at: Date.now() });
          sim.log({ type: 'sys', src: 'ETS', ga: '—', value: `Téléchargement de l'adresse physique et du programme dans ${ds.pa}` });
          toast(`Programme rechargé dans ${ds.pa}.`); renderBus(); renderPanel(); save();
        },
        'bus-info': () => { (S.cfg.measures = S.cfg.measures || []).push({ pa: ds.pa, kind: 'infos', at: Date.now() });
          const r = sim.deviceInfo(ds.pa); busMeas[ds.pa] = { ...(busMeas[ds.pa] || {}), info: r.msg, ok: r.ok }; if (S.ui.center !== 'bus') toast(r.msg, 4500); renderBus(); },
        'bus-open': () => { S.ui.nav = 'programmer'; S.ui.projTab = 'appareils'; S.ui.dev = ds.pa; renderLeft(); },
        'sab-go': () => { if (!confirm('Introduire des erreurs dans le projet ? Le corrigé reste mémorisé et peut être restauré.')) return; sabotage(+$('#sabN').value); },
        'sab-restore': () => { if (!confirm('Remplacer le projet actuel par le corrigé ?')) return; S.project = JSON.parse(JSON.stringify(S.cfg.reference)); S.cfg.sabotage = []; rebuild(); toast('Corrigé restauré.'); },
        'sab-check': () => { const df = diffRef() || []; renderLeft(); toast(df.length ? `Encore ${df.length} écart(s) avec le corrigé.` : 'Bravo : la programmation est conforme au corrigé.'); },
      };
      if (acts[a]) acts[a]();
    });
    document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-dev],[data-diag]')) { e.preventDefault(); e.target.click(); } });
    // appuis longs
    document.addEventListener('pointerdown', e => { const t = e.target.closest('[data-hold]'); if (!t) return; holdUid = t.dataset.hold; sim.press(holdUid, t.dataset.how); });
    const release = () => { if (holdUid) { sim.press(holdUid, 'release'); holdUid = null; } };
    document.addEventListener('pointerup', release); document.addEventListener('pointercancel', release);
    document.addEventListener('change', e => {
      const t = e.target; const ds = t.dataset;
      if (ds.ppos || ds.pz) { renderPanel(); return; }
      if (ds.assoc != null) { if (t.value) { for (const [k, v] of Object.entries(S.cfg.assoc)) if (v === t.value) delete S.cfg.assoc[k]; S.cfg.assoc[ds.assoc] = t.value; } else delete S.cfg.assoc[ds.assoc]; save(); renderRight(); return; }
      if (ds.assoc3d != null) { for (const [k, v] of Object.entries(S.cfg.assoc)) if (v === ds.assoc3d) delete S.cfg.assoc[k]; if (t.value) S.cfg.assoc[t.value] = ds.assoc3d; save(); renderRight(); return; }
      if (ds.devassoc != null) { if (t.value) S.cfg.devAssoc[ds.devassoc] = t.value; else delete S.cfg.devAssoc[ds.devassoc]; save(); return; }
      if (ds.devname != null) { const d = S.project.devices.find(x => (x.pa || x.id) === ds.devname); if (d) { d.name = t.value; rebuild(); } return; }
      if (ds.devkind != null) { const d = S.project.devices.find(x => (x.pa || x.id) === ds.devkind); if (d) { d.kindOverride = t.value; rebuild(); } return; }
      if (ds.sgroup) { S.ui.sGroup = t.value; renderPanel(); return; }
      if (ds.poste) { S.settings.poste = t.value; save(); return; }
      if (ds.compon) { const X = S.cfg.exercise; X.compOff = X.compOff || {}; X.compOff[ds.compon] = !t.checked; save(); return; }
      if (ds.compw) { const X = S.cfg.exercise; X.weights = X.weights || {}; X.weights[ds.compw] = +t.value; save(); return; }
      if (ds.sval) { sim.sendValue(ds.sval, ds.srole, +t.value); return; }
      if (ds.catref) { S.ui.catRef = t.value; renderPanel(); return; }
      if (ds.role != null) { const x = sim.rt.objIndex[ds.role]; if (x) { x.o.roleOverride = t.value; rebuild(); } return; }
      if (ds.mode != null) { S.cfg.senderModes[ds.mode] = t.value; applyFaults(); diag = E.diagnose(S.project, sim.rt); renderAll(); save(); return; }
      if (ds.lp != null) { const p = S.cfg.loadParams[ds.lp] = S.cfg.loadParams[ds.lp] || {}; p[ds.k] = t.value === '' ? null : +t.value; const ch = sim.rt.chans[ds.lp]; if (ch) ch.params[ds.k] = t.value === '' ? (ds.k === 'power' ? null : ch.params[ds.k]) : +t.value; save(); return; }
      if (ds.flag != null) { const x = sim.rt.objIndex[ds.flag]; if (x) { x.o[ds.f] = t.checked; rebuild(); } return; }
      if (ds.links != null) {
        const x = sim.rt.objIndex[ds.links]; if (!x) return;
        const list = t.value.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
        const bad = list.filter(g => !gaOk(g)); if (bad.length) { toast(`Adresse invalide : ${bad.join(', ')}`); t.value = x.o.links.join(', '); return; }
        const missing = list.filter(g => !S.project.gas[g]);
        missing.forEach(g => { S.project.gas[g] = { addr: g, name: 'Nouvelle adresse', dpt: x.o.dpt || null, path: ['Ajouté dans le simulateur'], desc: '', sim: true }; });
        x.o.links = list; if (missing.length) toast(`${missing.length} adresse(s) créée(s) : pense à les nommer.`);
        rebuild(); return;
      }
      if (ds.ganame != null) { S.project.gas[ds.ganame].name = t.value; diag = E.diagnose(S.project, sim.rt); save(); return; }
      if (ds.gadpt != null) { S.project.gas[ds.gadpt].dpt = t.value || null; rebuild(); return; }
      if (ds.exo) { S.cfg.exercise[ds.exo] = t.value; save(); return; }
      if (ds.faultOn != null) { S.cfg.faults[+ds.faultOn].active = t.checked; applyFaults(); save(); return; }
      if (ds.w) { env.weather[ds.w] = t.type === 'checkbox' ? t.checked : +t.value; save(); return; }
      if (ds.presence) { env.rooms[ds.presence].presence = t.checked; return; }
      if (ds.win) { env.windows[ds.win] = t.checked; return; }
      if (ds.act === 'settime') { const v = new Date(t.value).getTime(); if (!isNaN(v)) { sim.time = v; save(); } return; }
      if (t.id === 'maqSel') {
        if (t.value === 'perso') { t.value = S.settings.maquette; loadGlbFile(); return; }
        // AJOUT CFA : la cabine atelier est câblée pour le programme de démonstration. Après l'import d'un
        // autre projet, changer seulement de cabine laissait le projet importé : aucun bouton ne marchait.
        const pas = p => JSON.stringify(p.devices.map(d => d.pa).sort());
        const autre = pas(S.project) !== pas(demoState().project);
        const demoAtelier = () => {
          const keep = { mode: S.mode, pin: S.settings.pin, theme: S.settings.theme, poste: S.settings.poste };
          S = demoState(); S.mode = keep.mode; Object.assign(S.settings, { pin: keep.pin, theme: keep.theme, poste: keep.poste }); sim.time = S.time;
          switchMaquette('atelier').then(() => { rebuild(); renderAll(); save(); toast('Programme et cabine de l\'atelier rechargés.'); });
        };
        if (t.value === 'demo-atelier') {
          t.value = S.settings.maquette;
          if (confirm('Recharger le programme et la cabine de l\'atelier ?\n\nLe projet actuel est remplacé : exporte-le avant si tu veux le garder.')) demoAtelier();
          return;
        }
        if (t.value === 'atelier' && autre && confirm('La cabine de l\'atelier est câblée pour le programme de l\'atelier.\n\nOK : recharger aussi le programme de l\'atelier (le projet actuel est remplacé, exporte-le avant si tu veux le garder).\nAnnuler : changer seulement la cabine 3D.')) { demoAtelier(); return; }
        switchMaquette(t.value).then(() => { renderAll(); save(); }); return;
      }
      if (t.id === 'monFilter') { monDirty = true; monitorRender(); }
      if (t.id === 'chWin') chronoDraw();
    });
    document.addEventListener('input', e => {
      const t = e.target; const ds = t.dataset;
      if (ds.ppos) { setPlate(ds.ppos, { pos: +t.value / 100 }); return; }
      if (ds.pz) { setPlate(ds.pz, { z: +t.value / 100 }); const l = $(`[data-pzl="${ds.pz}"]`); if (l) l.textContent = `${(+t.value / 100).toFixed(2).replace('.', ',')} m`; return; }
      if (ds.w && t.type === 'range') { env.weather[ds.w] = +t.value; const lab = { tempExt: 'tExt', wind: 'wind', cloud: 'cloud' }[ds.w]; const el = $(`[data-bind="${lab}"]`); if (el) el.textContent = `${t.value} ${ds.w === 'tempExt' ? '°C' : ds.w === 'wind' ? 'km/h' : '%'}`; }
      if (t.id === 'monFilter') { monDirty = true; monitorRender(); }
    });
    // curseurs visu : envoi au relâchement
    document.addEventListener('change', e => {
      const t = e.target; const ds = t.dataset;
      if (ds.visuLevel) visuSend(sim.rt.chans[ds.visuLevel], 'level', +t.value);
      if (ds.visuPos) visuSend(sim.rt.chans[ds.visuPos], 'pos', +t.value);
      if (ds.visuSlat) visuSend(sim.rt.chans[ds.visuSlat], 'slat', +t.value);
    });
  }
  function focusDiag(d) {
    if (d.gas && d.gas.length) { S.ui.nav = 'programmer'; S.ui.projTab = 'adresses'; S.ui.dev = null; S.ui.hlGa = d.gas; renderLeft(); const el = $(`#ga-${d.gas[0].replace(/\//g, '-')}`); if (el) el.scrollIntoView({ block: 'center' }); }
    else if (d.pas && d.pas.length) { S.ui.nav = 'programmer'; S.ui.projTab = 'appareils'; S.ui.dev = d.pas[0]; renderLeft(); }
  }
  function monSend(kind) {
    const ga = $('#monGa').value; if (!ga) return;
    if (kind === 'read') { sim.read(ga, 'Moniteur'); return; }
    const v = E.parseValue($('#monVal').value, sim.gaDpt(ga));
    if (v == null) { toast('Valeur non comprise. Exemples : 1, 0, on, off, 50, 21.5'); return; }
    sim.write(ga, v, 'Moniteur');
  }
  function switchMode(m) {
    if (m === S.mode) return;
    if (m === 'formateur') {
      modal(`<h2>Mode formateur</h2><label class="f">Code formateur</label><input type="password" id="pin" inputmode="numeric" autocomplete="off"><p class="muted small">Code par défaut : 0000. Tu peux le changer une fois connecté.</p><div class="row"><button class="btn pri" id="pOk">Valider</button><button class="btn" id="pNo">Annuler</button></div>`, (mm, close) => {
        const go = () => { if ($('#pin', mm).value === S.settings.pin) { S.mode = 'formateur'; close(); renderAll(); save(); } else toast('Code incorrect.'); };
        $('#pOk', mm).onclick = go; $('#pin', mm).onkeydown = e => { if (e.key === 'Enter') go(); }; $('#pNo', mm).onclick = close;
      });
    } else {
      if (S.mode === 'formateur') snapshotBase();
      S.mode = 'apprenti'; closePop(); renderAll(); save();
      whoModal(t => startSession(t));
    }
  }
  function openMenu() {
    modal(`<h2>Sauvegarde et réglages</h2><div class="stack">
      <button class="btn" data-act="save-export" style="width:100%">Exporter la sauvegarde (.json)</button>
      <button class="btn" data-act="save-import" style="width:100%">Charger une sauvegarde</button>
      ${isFormateur() ? '<button class="btn danger" data-act="save-reset" style="width:100%">Revenir à la démonstration</button>' : ''}</div>
      ${isFormateur() ? `<h2 style="margin-top:16px">Code formateur</h2><div class="row"><input type="password" id="newPin" placeholder="Nouveau code" inputmode="numeric"><button class="btn" id="pinSave">Changer</button></div>` : ''}
      <p class="muted small" style="margin-top:14px">Le travail est enregistré automatiquement dans ce navigateur. Exporte la sauvegarde pour le transférer sur un autre poste.</p>
      <div class="row" style="margin-top:8px"><button class="btn" id="mClose">Fermer</button></div>`, (m, close) => {
      $('#mClose', m).onclick = close;
      m.addEventListener('click', e => { if (e.target.closest('[data-act]')) setTimeout(close, 0); });
      const ps = $('#pinSave', m); if (ps) ps.onclick = () => { const v = $('#newPin', m).value.trim(); if (v.length < 4) { toast('4 caractères minimum.'); return; } S.settings.pin = v; save(); toast('Code formateur modifié.'); };
    });
  }
  function addGaModal() {
    modal(`<h2>Nouvelle adresse de groupe</h2><div class="row"><label class="small">Adresse<br><input type="text" id="gA" placeholder="1/0/1" style="width:90px"></label><label class="small">DPT<br><select id="gD"><option value="">—</option>${Object.entries(E.DPT_NAMES).map(([k, v]) => `<option value="${k}">${k} ${v}</option>`).join('')}</select></label></div><label class="f">Nom</label><input type="text" id="gN" style="width:100%"><label class="f">Groupe principal / groupe médian</label><div class="row"><input type="text" id="gP1" placeholder="ECLAIRAGE" style="flex:1"><input type="text" id="gP2" placeholder="CMD ON/OFF" style="flex:1"></div><div class="row" style="margin-top:14px"><button class="btn pri" id="gOk">Créer</button><button class="btn" id="gNo">Annuler</button></div>`, (m, close) => {
      $('#gNo', m).onclick = close;
      $('#gOk', m).onclick = () => {
        const a = $('#gA', m).value.trim(); if (!gaOk(a)) { toast('Format attendu : principal/médian/sous-groupe, par ex. 1/0/1.'); return; }
        if (S.project.gas[a]) { toast('Cette adresse existe déjà.'); return; }
        S.project.gas[a] = { addr: a, name: $('#gN', m).value || 'Nouvelle adresse', dpt: $('#gD', m).value || null, path: [$('#gP1', m).value, $('#gP2', m).value].filter(Boolean), desc: '', sim: true };
        close(); rebuild();
      };
    });
  }
  function nextSimPa() { let i = 1; while (S.project.devices.some(d => d.pa === `S.${i}`)) i++; return `S.${i}`; }
  function ensureGa(ga, name, dpt) { if (ga && !S.project.gas[ga]) S.project.gas[ga] = { addr: ga, name, dpt, path: ['Ajouté dans le simulateur'], desc: '', sim: true }; }
  function pushSim(name, cfg) { const pa = nextSimPa(); S.project.devices.push({ id: pa, pa, name, product: 'Simulé', manufacturer: 'Simulateur', hardware: '', objects: [], params: [], src: 'sim', cfg }); S.ui.projTab = 'appareils'; S.ui.dev = pa; rebuild(); toast(`${name} ajouté (${pa}).`); }
  const vGa = id => { const v = $(id).value.trim(); if (v && !gaOk(v)) { toast(`Adresse invalide : ${v}`); throw new Error('ga'); } return v || null; };
  function addSimActuator() {
    try {
      const label = $('#aLabel').value || 'Sortie'; const kind = $('#aKind').value; const g1 = vGa('#aGa1'), g2 = vGa('#aGa2');
      const ga = kind === 'switch' || kind === 'dimmer' ? { switch: g1, status: g2 } : { move: g1, stop: g2 };
      ensureGa(g1, `${label} – ${kind === 'switch' || kind === 'dimmer' ? 'commande' : 'montée/descente'}`, kind === 'switch' || kind === 'dimmer' ? '1.001' : '1.008');
      ensureGa(g2, `${label} – ${kind === 'switch' || kind === 'dimmer' ? 'état' : 'stop'}`, kind === 'switch' || kind === 'dimmer' ? '1.001' : '1.007');
      pushSim(`Actionneur simulé – ${label}`, { type: 'actionneur', chans: [{ label, kind, ga }] });
    } catch (e) { /* adresse invalide déjà signalée */ }
  }
  function addSimButton() {
    try {
      const label = $('#bLabel').value || 'Touche'; const kind = $('#bKind').value; const mode = $('#bMode').value; const g1 = vGa('#bGa1'), g2 = vGa('#bGa2');
      const ga = kind === 'shutter' ? { move: g1, stop: g2 } : { switch: g1, fb: g2 };
      ensureGa(g1, `${label} – ${kind === 'shutter' ? 'montée/descente' : 'commande'}`, kind === 'shutter' ? '1.008' : '1.001');
      ensureGa(g2, `${label} – ${kind === 'shutter' ? 'stop' : 'état'}`, kind === 'shutter' ? '1.007' : '1.001');
      pushSim(`Bouton simulé – ${label}`, { type: 'bouton', chans: [{ label, kind, ga, mode }] });
    } catch (e) { /* adresse invalide déjà signalée */ }
  }
  function addSimSensor() {
    try {
      const sensor = $('#cType').value; const T = E.SENSOR_TYPES[sensor]; const ga = vGa('#cGa');
      ensureGa(ga, T.label, T.dpt);
      pushSim(T.label, { type: 'capteur', sensor, ga, piece: Object.keys(env.rooms)[0], fen: Object.keys(env.windows)[0], cycle: T.cycle, delta: T.delta });
    } catch (e) { /* adresse invalide déjà signalée */ }
  }
  function addSimLogic() {
    const logic = $('#lType').value; const L = E.LOGIC_TYPES[logic];
    const ins = $('#lIn').value.split(/[,;\s]+/).filter(Boolean); const out = $('#lOut').value.trim() || null;
    const bad = ins.concat(out ? [out] : []).filter(g => !gaOk(g)); if (bad.length) { toast(`Adresse invalide : ${bad.join(', ')}`); return; }
    const n = Math.max(L.min, Math.min(L.max ?? 8, ins.length)); while (ins.length < n) ins.push('');
    ins.forEach(g => ensureGa(g, `Entrée ${L.label}`, null)); ensureGa(out, `Sortie ${L.label}`, null);
    pushSim(`Bloc ${L.label}`, { type: 'logique', logic, inputs: ins.slice(0, L.max ?? 8), output: out, setpoint: 20, hyst: 0.5, duration: logic === 'minuterie' ? 120 : 10, hi: 10, lo: 8, valHi: 1, valLo: 0, actions: [], events: [] });
  }
  function saveSimCfg(pa) {
    const d = S.project.devices.find(x => x.pa === pa); const box = $(`[data-simcfg="${pa}"]`); if (!d || !box) return;
    let bad = null;
    $$('[data-cf]', box).forEach(el => {
      let v = el.value.trim(); const k = el.dataset.cf;
      if (el.dataset.gaf) {
        const list = v.split(/[,;\s]+/).filter(Boolean); const b = list.find(g => !gaOk(g)); if (b) bad = b;
        v = list.length > 1 ? list : (list[0] || '');
      }
      if (el.type === 'number') v = v === '' ? null : +v;
      setPath(d.cfg, k, v === '' ? null : v);
    });
    if (bad) { toast(`Adresse invalide : ${bad}`); return; }
    const gas = []; JSON.stringify(d.cfg, (k, v) => { if (typeof v === 'string' && gaOk(v)) gas.push(v); return v; });
    if (S.cfg.reference) diffDirty = true;
    gas.forEach(g => ensureGa(g, 'Nouvelle adresse', null));
    rebuild(); toast('Configuration appliquée.');
  }

  // ---------------------------------------------------------------- visite guidée
  const TOUR = [
    { sel: '#rail', t: 'Le menu', p: 'Tout part d\'ici : Piloter l\'installation, Programmer le projet ETS, Vérifier ton travail, Dépanner, régler l\'Ambiance. Le menu Formateur n\'apparaît qu\'en mode formateur.' },
    { sel: '#panel', t: 'Le panneau de travail', p: 'Il change selon le menu choisi. Commence par Piloter : appuie sur les touches comme sur l\'installation réelle.' },
    { sel: '#scene', t: 'La maquette', p: 'Clique sur une touche, une lampe, un volet ou un module du tableau. Les impulsions colorées montrent les télégrammes qui circulent.' },
    { sel: '#viewSeg', t: 'Les vues', p: '3D, plan des pièces ou ligne bus. Les boutons Tableau et Commandes placent la caméra devant le tableau ou les plaques.' },
    { sel: '#clockBox', t: 'Le temps', p: 'Accélère le temps (×10 à ×600) pour voir un thermostat, une minuterie ou la course du soleil.' },
    { sel: '#monitor', t: 'Le moniteur de bus', p: 'Le dernier télégramme s\'affiche ici. Ouvre le moniteur pour la liste complète ou le chronogramme.' },
  ];
  function tour(i = 0) {
    $$('.tour-ring,.tour-box').forEach(e => e.remove());
    const st = TOUR[i]; if (!st) { try { localStorage.setItem('knxsim:tour2', '1'); } catch (e) { /* stockage indisponible */ } return; }
    const el = $(st.sel); if (!el) return tour(i + 1);
    const r = el.getBoundingClientRect();
    const ring = document.createElement('div'); ring.className = 'tour-ring';
    Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    const box = document.createElement('div'); box.className = 'tour-box'; box.setAttribute('role', 'dialog');
    box.innerHTML = `<h3>${esc(st.t)}</h3><p>${esc(st.p)}</p><div class="row"><span class="muted small">${i + 1} / ${TOUR.length}</span><span class="row"><button class="btn sm" data-tour="end">Fermer</button>${i ? `<button class="btn sm" data-tour="${i - 1}">Précédent</button>` : ''}<button class="btn sm pri" data-tour="${i + 1}">${i === TOUR.length - 1 ? 'Terminer' : 'Suivant'}</button></span></div>`;
    document.body.append(ring, box);
    const bw = box.offsetWidth, bh = box.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = r.left + r.width / 2 - bw / 2, y = r.bottom + 14;
    if (y + bh > vh - 10) y = r.top - bh - 14;
    if (y < 10) { y = Math.min(vh - bh - 10, Math.max(10, r.top + 20)); x = r.right + 14 + bw < vw ? r.right + 14 : r.left - bw - 14; }
    box.style.left = `${Math.max(10, Math.min(vw - bw - 10, x))}px`; box.style.top = `${Math.max(10, y)}px`;
    box.querySelector('.pri').focus();
  }

  // ---------------------------------------------------------------- maquettes
  async function loadGlbFile() {
    const f = await pickFile('.glb'); if (!f) return;
    const buf = await f.arrayBuffer();
    await switchMaquette('perso');
    try { await scene3d.loadGlb(buf); } catch (e) { $('#loading').hidden = true; toast('Ce fichier .glb n\'a pas pu être lu.'); return; }
    renderAll(); save(); toast('Maquette chargée. Elle devra être rechargée après fermeture de la page.', 4000);
  }
  async function switchMaquette(m) {
    closePop(); $('#tip').hidden = true;
    const prev = S.settings.maquette;
    S.cfg.maq = S.cfg.maq || {};
    if (prev && prev !== m) {
      S.cfg.maq[prev] = { assoc: S.cfg.assoc, devAssoc: S.cfg.devAssoc };
      const nx = S.cfg.maq[m] || { assoc: {}, devAssoc: {} };
      S.cfg.assoc = nx.assoc; S.cfg.devAssoc = nx.devAssoc;
    }
    S.settings.maquette = m;
    if (m === 'perso') return;
    if (m === 'auto') { const fresh = !S.cfg.maq[m] || !Object.keys(S.cfg.assoc).length; scene3d.loadAuto(fresh); if (fresh) autoModules(); $('#loading').hidden = true; return; }
    await scene3d.loadGlb(D.glb[m] || D.glb.atelier);
  }

  // ---------------------------------------------------------------- boucle
  let last = performance.now(), uiAcc = 0, busy = false;
  function loop(now) {
    if (busy) { last = now; requestAnimationFrame(loop); return; }
    const dtReal = Math.min(0.25, (now - last) / 1000); last = now;
    if (!sim.paused && sim.rt) {
      let simDt = dtReal * sim.speed;
      while (simDt > 0) {
        const d = Math.min(0.5, simDt); simDt -= d;
        sim.step(d); envStep(d);
        for (const ch of Object.values(sim.rt.chans)) { const p = loadPower(ch); const wh = p * d / 3600; energy.wh += wh; energy.byLoad[ch.uid] = (energy.byLoad[ch.uid] || 0) + wh; }
      }
    }
    if (S.ui.center !== 'bus') { scene3d.update(); scene3d.render(); }
    uiAcc += dtReal;
    if (uiAcc > 0.25) { uiAcc = 0; updateDynamic(); monitorRender(); chronoDraw(); }
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- démarrage
  async function start() {
    S = load();
    sim.time = S.time || Date.now();
    Object.assign(env.weather, (S.env || {}).weather || {});
    sim.on((ev, t) => { if (ev === 'telegram') { monitorPush(t); if (S.ui.center === 'bus') busFlash(t); else telegram3d(t); } if (ev === 'info') toast(t); });
    // AJOUT CFA : accès du module CFA aux fonctions de l'interface
    CFA.attach({ sim, env, save, rebuild, renderAll, toast, esc, applyFaults, isF: isFormateur, getS: () => S });
    bind();
    scene3d.init($('#scene'));
    const startMaq = S.settings.maquette === 'perso' ? 'atelier' : S.settings.maquette;
    try { if (startMaq !== 'auto') await switchMaquette(startMaq); } catch (e) { $('#loadingTxt').textContent = 'La maquette 3D n\'a pas pu être chargée.'; }
    rebuild();
    if (startMaq === 'auto') { scene3d.loadAuto(!Object.keys(S.cfg.assoc).length); $('#loading').hidden = true; }
    if (S.settings.maquette === 'atelier') { autoModules(); save(); }
    envStep(0);
    if (!S.ui.chronoGas) S.ui.chronoGas = ['1/1/3', '3/2/1', '3/0/1'].filter(g => S.project.gas[g]);
    setMonView(S.ui.monView || 'tg');
    if (S.ui.center === 'bus') setCenter('bus');
    requestAnimationFrame(loop);
    let seenTour = false; try { seenTour = !!localStorage.getItem('knxsim:tour2'); } catch (e) { seenTour = true; }
    if (!seenTour) setTimeout(() => tour(0), 900);
    if (window.claude && window.claude.use) claude.use('downloads').then(d => { downloads = d; }).catch(() => {});
    // AJOUT CFA : exercice envoyé par la page Exercices (au démarrage, puis à chaque envoi)
    checkKnxExo();
    window.addEventListener('storage', e => { if (e.key === KNX_EXO && e.newValue) checkKnxExo(); });
    window.addEventListener('focus', checkKnxExo);
  }

  // ---------------------------------------------------------------- AJOUT CFA : exercice KNX de la bibliothèque
  // La maquette reçoit le matériel de l'exercice (références du catalogue ETS) : la cabine est construite avec ces
  // appareils, en attendant l'import du projet ETS de l'apprenti. Un appareil d'une autre référence ne se programme pas.
  const KNX_EXO = 'knx:exercice';
  function checkKnxExo() {
    let t = null; try { t = JSON.parse(localStorage.getItem(KNX_EXO)); } catch (e) { return; }
    if (!t || !t.exo || !t.exo.materiel || Date.now() - (t.t || 0) > 10 * 60 * 1000) return;
    try { localStorage.removeItem(KNX_EXO); } catch (e) { /* stockage indisponible */ }
    if (busy) return;
    if (!confirm(`Charger l'exercice « ${t.exo.titre} » dans la maquette ?\n\nLe projet actuel est remplacé (exporte-le avant si tu veux le garder).`)) return;
    loadKnxExo(t.exo);
  }
  function loadKnxExo(exo) {
    const nb = n => Array.from({ length: n }, (_, i) => i);
    const devices = exo.materiel.map(a => {
      const cfg = a.type === 'poussoir'
        ? { type: 'bouton', chans: nb(a.touches || 4).map(i => ({ label: `Touche ${i + 1}`, kind: 'switch', ga: {} })) }
        : { type: 'actionneur', chans: nb(a.voies || 1).map(i => ({ label: `${a.type === 'volets' ? 'Volet' : 'Sortie'} ${i + 1}`, kind: a.type === 'variateur' ? 'dimmer' : a.type === 'volets' ? 'shutter' : 'switch', ga: {} })) };
      return { id: a.pa, pa: a.pa, name: a.role, product: a.nom, manufacturer: a.fab, order: a.ref, hardware: '', objects: [], params: [], src: 'sim', exo: true, cfg };
    });
    const txt = s => String(s || '').replace(/\*\*/g, '');
    S.project = { meta: { name: exo.titre, ets: '', tool: '' }, gas: {}, ranges: Array.isArray(S.project.ranges) ? [] : {}, devices, rooms: [] };
    Object.assign(S.cfg, { assoc: {}, devAssoc: {}, maq: {}, sabotage: [], libId: null, diffStart: null, senderModes: {}, loadParams: {}, faults: [], answers: [], results: null, cfaProg: {}, cfaReal: false });
    S.cfg.exercise = { title: exo.titre, consigne: [txt(exo.contexte), '', ...(exo.consignes || []).map((c, i) => `${i + 1}. ${txt(c)}`), '', 'Matériel installé (à insérer dans ETS) :', ...exo.materiel.map(a => `${a.pa} – ${a.role} : ${a.fab} ${a.nom} (réf. ${a.ref})`)].join('\n'), tests: [] };
    S.cfg.exoKnx = { id: exo.id, titre: exo.titre, materiel: exo.materiel };
    S.ui.dev = null; S.ui.nav = 'programmer'; monRows.length = 0;
    rebuild();
    S.settings.maquette = 'auto'; scene3d.loadAuto(true); autoModules(); renderAll(); save();
    toast(`Exercice « ${exo.titre} » chargé. Crée le projet dans ETS avec le matériel indiqué, puis importe-le (Ouvrir un projet ETS).`, 7000);
  }
  window.addEventListener('DOMContentLoaded', start);
})();
