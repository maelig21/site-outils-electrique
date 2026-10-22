/* =====================================================================
   Lecteur minimal de fichiers glTF binaires (.glb) pour three.js r128
   ---------------------------------------------------------------------
   Suffit pour les modèles exportés de Blender sans texture, sans animation ni squelette :
   nœuds (translation / rotation / échelle), maillages triangulés, normales, matériaux PBR
   (couleur, métal, rugosité, émission). Évite d'embarquer le GLTFLoader complet (~100 Ko).
   Usage : const groupe = LecteurGLB.lire(base64, THREE, { surMatiere(nom, mat) -> matériau | undefined });
   ===================================================================== */
(function (global) {
  'use strict';

  const TAILLES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

  function versBuffer(b64) {
    const bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }

  function decouper(buf) {
    const v = new DataView(buf);
    if (v.getUint32(0, true) !== 0x46546C67) throw new Error('GLB : en-tête invalide');
    let pos = 12, json = null, bin = null;
    while (pos < v.byteLength) {
      const len = v.getUint32(pos, true), type = v.getUint32(pos + 4, true);
      const data = buf.slice(pos + 8, pos + 8 + len);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data));
      else if (type === 0x004E4942) bin = data;
      pos += 8 + len;
    }
    if (!json || !bin) throw new Error('GLB : JSON ou données manquants');
    return { json, bin };
  }

  function accesseur(g, i) {
    const a = g.json.accessors[i], vue = g.json.bufferViews[a.bufferView];
    const C = TYPES[a.componentType], n = TAILLES[a.type];
    if (vue.byteStride && vue.byteStride !== C.BYTES_PER_ELEMENT * n) throw new Error('GLB : données entrelacées non gérées');
    return new C(g.bin, (vue.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
  }

  function lire(b64, T, options) {
    const o = options || {};
    const g = decouper(versBuffer(b64));
    // le rendu est en sortie sRGB : les facteurs glTF (linéaires) s'utilisent tels quels.
    // Sans carte d'environnement, un métal pur reste noir : on le plafonne.
    const metalMax = o.metalMax === undefined ? 0.4 : o.metalMax;

    const matieres = (g.json.materials || []).map(m => {
      const p = m.pbrMetallicRoughness || {};
      const c = p.baseColorFactor || [1, 1, 1, 1], e = m.emissiveFactor || [0, 0, 0];
      let mat = new T.MeshStandardMaterial({
        color: new T.Color(c[0], c[1], c[2]),
        metalness: Math.min(p.metallicFactor === undefined ? 1 : p.metallicFactor, metalMax),
        roughness: p.roughnessFactor === undefined ? 1 : p.roughnessFactor,
        emissive: new T.Color(e[0], e[1], e[2]),
      });
      if (o.surMatiere) mat = o.surMatiere(m.name, mat) || mat;
      return mat;
    });
    const defaut = new T.MeshStandardMaterial({ color: 0xcccccc });

    const maillages = g.json.meshes.map(m => m.primitives.map(pr => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(accesseur(g, pr.attributes.POSITION)), 3));
      if (pr.attributes.NORMAL !== undefined) geo.setAttribute('normal', new T.BufferAttribute(Float32Array.from(accesseur(g, pr.attributes.NORMAL)), 3));
      if (pr.attributes.TEXCOORD_0 !== undefined) geo.setAttribute('uv', new T.BufferAttribute(Float32Array.from(accesseur(g, pr.attributes.TEXCOORD_0)), 2));
      if (pr.indices !== undefined) geo.setIndex(new T.BufferAttribute(Uint32Array.from(accesseur(g, pr.indices)), 1));
      if (pr.attributes.NORMAL === undefined) geo.computeVertexNormals();
      return { geo, mat: pr.material === undefined ? defaut : matieres[pr.material] };
    }));

    function noeud(i) {
      const n = g.json.nodes[i], obj = new T.Group();
      obj.name = n.name || '';
      if (n.matrix) { obj.matrix.fromArray(n.matrix); obj.matrix.decompose(obj.position, obj.quaternion, obj.scale); }
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
      if (n.mesh !== undefined) for (const { geo, mat } of maillages[n.mesh]) {
        const m = new T.Mesh(geo, mat); m.name = obj.name; obj.add(m);
      }
      (n.children || []).forEach(c => obj.add(noeud(c)));
      return obj;
    }

    const racine = new T.Group();
    const scene = g.json.scenes[g.json.scene || 0];
    scene.nodes.forEach(i => racine.add(noeud(i)));
    return racine;
  }

  // plan vertical (face vers +z) : coordonnées de texture de 0 à 1 d'après son emprise une fois la rotation
  // de son nœud appliquée (Blender exporte souvent un plan « couché » tourné de 90° autour de x)
  function uvPlan(T, maillage) {
    const geo = maillage.geometry, pos = geo.attributes.position;
    const q = maillage.parent ? maillage.parent.quaternion : new T.Quaternion();
    const pts = [], v = new T.Vector3();
    for (let i = 0; i < pos.count; i++) pts.push(v.fromBufferAttribute(pos, i).applyQuaternion(q).clone());
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const uv = new Float32Array(pos.count * 2);
    pts.forEach((p, i) => { uv[2 * i] = (p.x - x0) / w; uv[2 * i + 1] = (p.y - y0) / h; });
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  }

  global.LecteurGLB = { lire, uvPlan };
})(typeof window !== 'undefined' ? window : globalThis);
