// Mini-simulateur de logique pour valider les corrigés dessinés (PROGRAMMES) : outil de test, non publié.
// usage (console du navigateur, exercices.html chargé) : SimTest.logo('tapis-caisse') / SimTest.zelio('tapis-caisse') renvoient un objet { entrees:{}, pas(dt), q:{} }
(function (g) {
  const dur = s => { const m = /([\d.]+)\s*s/.exec(s || ''); return m ? parseFloat(m[1]) : 0; };
  function logo(id) {
    const prog = g.PROGRAMMES[id].logo, I = {}, v = {}, st = {};
    const get = k => (k in v ? v[k] : (k in I ? I[k] : 0));
    const src = (n, nom) => { const e = n[2]; return Array.isArray(e) ? e : e; };
    const inp = (n, nom) => { const e = n[2]; if (Array.isArray(e)) return e[nom] === undefined ? 0 : get(e[nom]); return e && e[nom] ? get(e[nom]) : 0; };
    const pas = dt => {
      for (let pass = 0; pass < 3; pass++) for (const n of prog) {
        const [nom, type, e, note] = n, T = dur(note), s = st[nom] = st[nom] || { q: 0, t: 0, prev: 0 };
        const a = Array.isArray(e) ? e.map(get) : null, o = !Array.isArray(e) ? e : null, gi = k => (o && o[k] ? get(o[k]) : 0);
        let q = 0;
        if (type === 'out') q = a[0];
        else if (type === 'NOT') q = a[0] ? 0 : 1;
        else if (type === 'AND') q = a.every(x => x) ? 1 : 0;
        else if (type === 'OR') q = a.some(x => x) ? 1 : 0;
        else if (type === 'RS') { const S = gi('S'), R = gi('R'); if (R) s.q = 0; else if (S) s.q = 1; q = s.q; }
        else if (/^Retard à\nl.enclenchement\nmémorisé/.test(type)) { const t = gi('Trg'), r = gi('R'); if (pass === 0) { if (r) { s.q = 0; s.run = 0; s.t = 0; } else { if (t && !s.prev && !s.q) { s.run = 1; s.t = 0; } if (s.run) { s.t += dt; if (s.t >= T - 1e-9) { s.q = 1; s.run = 0; } } } s.prev = t; } q = s.q; }
        else if (/^Retard à\nl/.test(type)) { const t = gi('Trg'); s.t = t ? s.t + (pass === 0 ? dt : 0) : 0; q = t && s.t >= T - 1e-9 ? 1 : 0; }
        else if (/^Retard au/.test(type)) { const t = gi('Trg'); if (t) { s.t = T; s.on = 1; } else if (pass === 0 && s.t > 0) s.t = Math.max(0, s.t - dt); q = t || s.t > 1e-9 ? 1 : 0; }
        else if (/^Relais à/.test(type)) { const t = gi('Trg'); if (t && !s.prev && pass === 0) s.q = s.q ? 0 : 1; if (pass === 0) s.prev = t; q = s.q; }
        else if (/^Relais de/.test(type)) { const t = gi('Trg'), r = gi('R'); if (t && !s.prev && pass === 0) s.t = T; if (pass === 0) { s.prev = t; if (s.t > 0) s.t = Math.max(0, s.t - dt); } if (r) s.t = 0; q = s.t > 1e-9 ? 1 : 0; }
        else if (/^Générateur/.test(type)) { const en = gi('En'), m = /([\d.]+) s \/ ([\d.]+) s/.exec(note); const A = parseFloat(m[1]), B = parseFloat(m[2]); if (!en) { s.t = 0; q = 0; } else { if (pass === 0) s.t += dt; const c = s.t % (A + B); q = c < A - 1e-9 ? 1 : 0; } }
        else if (/^Interrupteur/.test(type)) { throw new Error('non géré'); }
        else throw new Error('type ' + type);
        v[nom] = q;
      }
    };
    return { I, v, pas, q: () => Object.fromEntries(Object.keys(v).filter(k => /^Q/.test(k)).map(k => [k, v[k]])) };
  }
  function zelio(id) {
    const prog = g.PROGRAMMES[id].zelio, I = {}, v = {}, st = {}, fn = {};
    const al = { IA: 'I10', IB: 'I11', IC: 'I12' };
    prog.forEach(l => { const m = /(T\d+) : Fonction (\w)[^,]*, (?:tA = ([\d.]+) s, tB = ([\d.]+) s|([\d.]+) s)/.exec(l[2] || ''); if (m) fn[m[1]] = { f: m[2], T: parseFloat(m[5] || m[3]), B: parseFloat(m[4] || 0) }; });
    const get = k => { k = al[k] || k; return k in v ? v[k] : (k in I ? I[k] : 0); };
    const el = x => {
      if (typeof x === 'string') { const neg = x[0] === '/'; const k = neg ? x.slice(1) : x; let val; if (/^T\d+$/.test(k)) val = (st[k] && st[k].q) || 0; else val = get(k); return neg ? !val : !!val; }
      return x.some(br => br.every(el));
    };
    const pas = dt => {
      const sets = {}, ths = {};
      for (let pass = 0; pass < 3; pass++) for (const [num, es, note] of prog) {
        const coil = es[es.length - 1], cond = es.slice(0, -1).every(el), m = /^\((?:([SR]):)?(\w+)\)$/.exec(coil), kind = m[1], t = m[2];
        if (/^TT/.test(t)) { const k = 'T' + t.slice(2), f = fn[k], s = st[k] = st[k] || { t: 0, q: 0, prev: 0, c: 0 };
          if (pass === 0) { s.cond = cond;
            if (f.f === 'A') { s.t = cond ? s.t + dt : 0; s.q = cond && s.t >= f.T - 1e-9 ? 1 : 0; }
            else if (f.f === 'C') { if (cond) { s.t = f.T; } else if (s.t > 0) s.t = Math.max(0, s.t - dt); s.q = cond || s.t > 1e-9 ? 1 : 0; }
            else if (f.f === 'B') { if (cond && !s.prev) s.t = f.T; if (s.t > 0) s.t = Math.max(0, s.t - dt); s.prev = cond ? 1 : 0; s.q = s.t > 1e-9 ? 1 : 0; }
            else if (f.f === 'L') { if (!cond) { s.c = 0; s.q = 0; } else { s.c += dt; s.q = (s.c % (f.T + f.B)) < f.T - 1e-9 ? 1 : 0; } }
          }
        } else if (kind === 'S') { if (cond) sets[t] = 1; else if (!(t in sets)) sets[t] = sets[t]; }
        else if (kind === 'R') { if (cond) ths[t] = 1; }
        else if (/^M/.test(t) && /Télérupteur/.test(note || '')) { const s = st[t] = st[t] || { q: 0, prev: 0 }; if (pass === 0) { if (cond && !s.prev) s.q = s.q ? 0 : 1; s.prev = cond ? 1 : 0; } v[t] = s.q; }
        else v[t] = cond ? 1 : 0;
        if (kind === 'S' && cond) v[t] = 1; if (kind === 'R' && cond) v[t] = 0;
      }
    };
    return { I, v, pas, q: () => Object.fromEntries(Object.keys(v).filter(k => /^Q/.test(k)).map(k => [k, v[k]])) };
  }
  g.SimTest = { logo, zelio };
})(window);
