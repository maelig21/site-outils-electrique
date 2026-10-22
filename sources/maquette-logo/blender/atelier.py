"""Box 3D du site : moteur M1 + table, portail coulissant, coffret et appareillage, pupitre, détecteur,
crépusculaire, bouton S5 et luminaires (cotes de la scène Three.js, en mètres).

Repère de la scène : x droite, y haut, z vers l'observateur. Blender est en Z-haut / face avant vers -Y :
on passe par p(x, y, z) -> (x, -z, y).

Nœuds exportés (la page les retrouve par leur nom) :
  table                  origine = pied de la table ; contient « moteur » (centre du moteur, à (-0.02, 0.5, 0) dans la table)
    moteur > disque      le disque rouge/blanc tourne autour de l'axe x
  portail                origine = repère du portail
    vantail              pivot (0.355, 0.03, 0) : la page le fait coulisser en x
    levier_ferme / levier_ouvert   leviers des fins de course (rotation z)
    cellule_1 / cellule_2          cellules photoélectriques (cliquables)
    s4 > s4_tete         bouton d'ouverture (la tête s'enfonce en z)
    feu                  matériau « feu_orange » remplacé par celui de la page (clignotement)
  coffret_coque          coque, porte ouverte, goulottes, rails DIN, bornier X1 (origine = centre du coffret)
  app_Q0 / app_Q1M / app_Q2M / app_F1 / app_DM8   appareils modulaires (origine = repère de l'appareil sur le rail)
    bouton_Q1M, drapeau_Q1M, bouton_Q2M, drapeau_Q2M   bouton rotatif et indicateur de déclenchement
  contacteur > temoin    modèle cloné 4 fois (KM1 à KM4) ; relais_f2 > bouton_F2, drapeau_F2
  pupitre_coque, bouton_vert > tete_vert, bouton_rouge > tete_rouge, voyant_H1, voyant_H2, arret_urgence > champignon
  detecteur, crepusculaire, s5 > s5_tete, luminaire (cloné 2 fois)
  matériaux remplacés par ceux de la page : feu_orange, dome_H1, dome_H2, led_detecteur, dome_crep, diffuseur

Usage : blender -b -P atelier.py -- <dossier de sortie>      (SANS_RENDU=1 : export seul)
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def p(x, y, z): return (x, -z, y)


# ------------------------------------------------------------------ matériaux
# couleurs reprises telles quelles de la scène (valeurs hexadécimales prises comme valeurs linéaires)
def hx(c): return ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)


def matiere(nom, c, rug=0.6, metal=0.0, emis=None, force=0.0):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*hx(c), 1)
    b.inputs['Roughness'].default_value = rug
    b.inputs['Metallic'].default_value = metal
    if emis is not None:
        b.inputs['Emission Color'].default_value = (*hx(emis), 1)
        b.inputs['Emission Strength'].default_value = force
    return m


M = {
    'carcasse': matiere('moteur_carcasse', 0x3d6f9c, 0.45, 0.3),
    'capot': matiere('moteur_capot', 0x2f5a80, 0.5, 0.2),
    'nervure': matiere('moteur_nervure', 0x24425e, 0.5, 0.2),
    'acier': matiere('acier', 0x4a5258, 0.45, 0.5),
    'inox': matiere('inox', 0xb8bec2, 0.3, 0.8),
    'noir': matiere('noir', 0x222222, 0.6),
    'noir2': matiere('boitier_noir', 0x2a3034, 0.5),
    'disque_gris': matiere('disque_gris', 0x888888, 0.5, 0.4),
    'rouge': matiere('disque_rouge', 0xd32f2f, 0.45),
    'blanc': matiere('disque_blanc', 0xf2f2ee, 0.45),
    'plaque': matiere('plaque_signaletique', 0x2f5a80, 0.4),
    'texte': matiere('impression_blanche', 0xffffff, 0.5),
    'rail': matiere('rail_sol', 0x6f767c, 0.5, 0.5),
    'poteau': matiere('poteau', 0x3a4146, 0.5, 0.4),
    'fer': matiere('vantail_vert', 0x2e6b4f, 0.5, 0.35),
    'galet': matiere('galet', 0x222222, 0.7),
    'came': matiere('came_jaune', 0xf2b705, 0.5),
    'mot_blanc': matiere('moteur_portail_blanc', 0xe9ebea, 0.5),
    'mot_gris': matiere('moteur_portail_gris', 0x8f969c, 0.5),
    'ambre': matiere('fin_de_course', 0xd8a24a, 0.5),
    'levier': matiere('levier', 0x666666, 0.4, 0.6),
    'lentille': matiere('lentille_cellule', 0x5a0d0a, 0.15),
    'feu': matiere('feu_orange', 0xf5a623, 0.3, emis=0xff8c00, force=0.0),
    'vert': matiere('bouton_vert', 0x2e8a5c, 0.4),
    # coffret, appareillage, pupitre, luminaires
    'modulaire': matiere('appareil_modulaire', 0xeeeeea, 0.5),
    'vis_grise': matiere('vis_borne', 0x9a9a9a, 0.4, 0.5),
    'bornier_gris': matiere('bloc_borne', 0x777b7d, 0.5),
    'cont_corps': matiere('contacteur_corps', 0x5b6266, 0.5),
    'cont_cache': matiere('contacteur_cache', 0x4a5054, 0.5),
    'blanc_t': matiere('curseur_blanc', 0xf2f2ee, 0.4),
    'bleu_b': matiere('bouton_bleu', 0x1f5fbf, 0.4),
    'tole': matiere('tole_coffret', 0xc9cccc, 0.55, 0.15),
    'plaque_montage': matiere('plaque_de_montage', 0xd8a24a, 0.5, 0.3),
    'goulotte': matiere('goulotte', 0x9aa1a5, 0.7),
    'rail_din': matiere('rail_din', 0xc0c5c8, 0.35, 0.7),
    'born_vert': matiere('borne_terre', 0x3fa34d, 0.5),
    'born_bleu': matiere('borne_neutre', 0x1f5fbf, 0.5),
    'born_gris': matiere('borne_grise', 0x8a8f93, 0.5),
    'pupitre': matiere('pupitre', 0xc9cccc, 0.5),
    'chrome': matiere('bague_chrome', 0xb0b5b7, 0.3, 0.6),
    'bt_vert': matiere('bouton_poussoir_vert', 0x2e8a5c, 0.35),
    'bt_rouge': matiere('bouton_poussoir_rouge', 0xc62828, 0.35),
    'dome_h1': matiere('dome_H1', 0x2eb85c, 0.3),
    'dome_h2': matiere('dome_H2', 0xe5372b, 0.3),
    'au_jaune': matiere('collerette_au', 0xf2c200, 0.5),
    'au_tige': matiere('tige_au', 0x8a1c1c, 0.5),
    'au_tete': matiere('tete_au', 0xd32f2f, 0.3),
    'det_blanc': matiere('detecteur_blanc', 0xf4f4f2, 0.5),
    'dome_det': matiere('dome_detecteur', 0xf7f7f5, 0.25),
    'led_det': matiere('led_detecteur', 0x661111, 0.4, emis=0xff2a1a, force=0.0),
    'crep': matiere('crepusculaire', 0xe9ebea, 0.5),
    'dome_crep': matiere('dome_crep', 0xcfe6f5, 0.1),
    's5_plaque': matiere('s5_plaque', 0xa9b0b5, 0.5),
    'lum': matiere('luminaire', 0xeeeeec, 0.5),
    'diffuseur': matiere('diffuseur', 0xf6f6f0, 0.4, emis=0xfff4d6, force=0.0),
    'suspente': matiere('suspente', 0x777777, 0.5, 0.5),
}

coll = bpy.data.collections.new('atelier'); scene.collection.children.link(coll)
coll_rendu = bpy.data.collections.new('rendu_seul'); scene.collection.children.link(coll_rendu)


# ------------------------------------------------------------------ outils
def rat(o, parent):
    bpy.context.view_layer.update()
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()


def vide(nom, pos, parent=None):
    o = bpy.data.objects.new(nom, None); o.empty_display_type = 'PLAIN_AXES'; o.empty_display_size = 0.02
    coll.objects.link(o); o.location = p(*pos)
    if parent: rat(o, parent)
    return o


def lisser(o):
    bpy.context.view_layer.objects.active = o
    for s in list(bpy.context.selected_objects): s.select_set(False)
    o.select_set(True)
    try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    except Exception:
        for poly in o.data.polygons: poly.use_smooth = True
    o.select_set(False)


def fini(o, mat, parent):
    o.data.materials.append(mat)
    for c in list(o.users_collection): c.objects.unlink(o)
    coll.objects.link(o)
    lisser(o)
    if parent: rat(o, parent)
    return o


def boite(nom, w, h, d, ctr, mat, parent=None, bev=0.001, seg=1, rx=0.0, ry=0.0, rz=0.0):
    """Boîte w (x) × h (y haut) × d (z avant) centrée en ctr ; rx / ry / rz : rotations autour des axes de la scène."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=p(*ctr))
    o = bpy.context.active_object; o.name = nom
    o.scale = (w, d, h); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = min(bev, 0.45 * min(w, h, d)) if min(w, h, d) >= 0.03 else 0.0   # petites pièces : arêtes vives (économise des sommets)
    if bev > 0.0002:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bev; md.segments = seg; md.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='bev')
    if rx or ry or rz: o.rotation_euler = (rx, -rz, ry)
    return fini(o, mat, parent)


def cyl(nom, r, long, ctr, mat, axe='y', seg=24, parent=None, r2=None):
    """Cylindre (ou cône tronqué : r au bout négatif, r2 au bout positif) d'axe x, y ou z de la scène."""
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r if r2 is None else r2, depth=long,
                                    end_fill_type='NGON', location=p(*ctr))
    o = bpy.context.active_object; o.name = nom
    if axe == 'x': o.rotation_euler = (0, math.pi / 2, 0)
    elif axe == 'z': o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return fini(o, mat, parent)


def jointes(nom, items, mat, parent=None):
    """Plusieurs boîtes (w, h, d, ctr, rx) fusionnées en un seul maillage."""
    me = bpy.data.meshes.new(nom); bm = bmesh.new()
    for w, h, d, ctr, rx in items:
        mt = Matrix.Translation(Vector(p(*ctr))) @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Diagonal((w, d, h, 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=mt)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nom, me); coll.objects.link(o)
    return fini(o, mat, parent)


def secteur(nom, r, a0, a1, ep, ctr, mat, parent, seg=14):
    """Secteur de disque d'axe x (épaisseur ep centrée sur ctr), angles mesurés de +y vers +z."""
    me = bpy.data.meshes.new(nom); bm = bmesh.new()
    def v(x, y, z): return bm.verts.new(p(ctr[0] + x, ctr[1] + y, ctr[2] + z))
    c = v(-ep / 2, 0, 0)
    arc = [v(-ep / 2, r * math.cos(a0 + (a1 - a0) * i / seg), r * math.sin(a0 + (a1 - a0) * i / seg)) for i in range(seg + 1)]
    f = bm.faces.new([c] + arc)
    g = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=Vector((ep, 0, 0)), verts=[e for e in g['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nom, me); coll.objects.link(o)
    return fini(o, mat, parent)


def texte(nom, s, taille, pos, mat, parent=None, align='CENTER'):
    cv = bpy.data.curves.new(nom, 'FONT'); cv.body = s; cv.size = taille; cv.extrude = 0.0
    cv.align_x = align; cv.align_y = 'CENTER'; cv.resolution_u = 3; cv.bevel_resolution = 0
    o = bpy.data.objects.new(nom, cv); o.location = p(*pos); o.rotation_euler = (math.pi / 2, 0, 0)
    coll.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.select_set(False)
    o.data.materials.append(mat)
    if parent: rat(o, parent)
    return o


def demi_sphere(nom, r, ctr, mat, parent, garde=(0, 0, 1), echelle=(1, 1, 1), seg=16, anneaux=8):
    """Demi-sphère : `garde` = direction (repère scène) du côté conservé, `echelle` = étirement (repère scène)."""
    me = bpy.data.meshes.new(nom); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=anneaux, radius=r)
    sx, sy, sz = echelle
    for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sz, v.co.z * sy))
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0),
                           plane_no=Vector(p(*garde)), clear_inner=True)
    bords = [e for e in bm.edges if e.is_boundary]
    if bords:
        try: bmesh.ops.edgeloop_fill(bm, edges=bords)
        except Exception: pass
    bmesh.ops.translate(bm, vec=Vector(p(*ctr)), verts=bm.verts[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nom, me); coll.objects.link(o)
    return fini(o, mat, parent)


# ================================================================== TABLE + MOTEUR M1
MO = (-0.02, 0.5, 0.0)
def m(x, y, z): return (MO[0] + x, MO[1] + y, MO[2] + z)

t_table = vide('table', (0, 0, 0))
t_moteur = vide('moteur', MO, t_table)
t_disque = vide('disque', m(0.17, 0, 0), t_moteur)

# table d'atelier : plateau, 4 pieds, entretoises, patins
boite('plateau', 0.46, 0.03, 0.30, (0, 0.38, 0), M['acier'], t_table, bev=0.003, seg=2)
for sx in (-0.2, 0.2):
    for sz in (-0.12, 0.12):
        boite('pied', 0.03, 0.38, 0.03, (sx, 0.19, sz), M['acier'], t_table, bev=0.002)
        boite('patin', 0.05, 0.006, 0.05, (sx, 0.003, sz), M['noir'], t_table, bev=0.0015)
for sz in (-0.12, 0.12): boite('entretoise_x', 0.37, 0.02, 0.02, (0, 0.14, sz), M['acier'], t_table, bev=0.0015)
for sx in (-0.2, 0.2): boite('entretoise_z', 0.02, 0.02, 0.21, (sx, 0.14, 0), M['acier'], t_table, bev=0.0015)
boite('semelle_moteur', 0.30, 0.006, 0.19, (-0.02, 0.398, 0), M['acier'], t_table, bev=0.001)

# carcasse : cylindre, collerettes, ailettes de refroidissement (14, sauf sous la boîte à bornes)
cyl('carcasse', 0.08, 0.2, m(0, 0, 0), M['carcasse'], 'x', 40, t_moteur)
for sx in (-0.094, 0.094): cyl('collerette', 0.0835, 0.012, m(sx, 0, 0), M['carcasse'], 'x', 40, t_moteur)
ailettes = []
for k in range(14):
    th = (k + 0.5) * 2 * math.pi / 14                    # angle depuis +y vers +z
    if math.cos(th) > math.cos(math.radians(23)): continue  # sous la boîte à bornes
    r = 0.0865
    ailettes.append((0.17, 0.0135, 0.0035, m(0, r * math.cos(th), r * math.sin(th)), th))
jointes('ailettes', ailettes, M['carcasse'], t_moteur)

# capot de ventilateur : cylindre, nervures, fond ajouré, moyeu
cyl('capot_ventilateur', 0.078, 0.06, m(-0.13, 0, 0), M['capot'], 'x', 40, t_moteur)
for k in range(4): cyl('nervure', 0.0795, 0.004, m(-0.105 - k * 0.0125, 0, 0), M['nervure'], 'x', 24, t_moteur)
cyl('fond_capot', 0.074, 0.004, m(-0.1625, 0, 0), M['nervure'], 'x', 24, t_moteur)
fentes = []
for k in range(12):
    a = k * math.pi / 6
    fentes.append((0.0008, 0.034, 0.0062, m(-0.1648, 0.045 * math.cos(a), 0.045 * math.sin(a)), a))
jointes('grille', fentes, M['noir'], t_moteur)
cyl('moyeu_capot', 0.013, 0.008, m(-0.166, 0, 0), M['inox'], 'x', 20, t_moteur)

# boîte à bornes : corps, couvercle, 4 vis, presse-étoupe
boite('boite_bornes', 0.07, 0.045, 0.07, m(0.01, 0.1, 0), M['carcasse'], t_moteur, bev=0.003, seg=2)
boite('couvercle_bornes', 0.064, 0.005, 0.064, m(0.01, 0.1245, 0), M['capot'], t_moteur, bev=0.0015)
for sx in (-0.024, 0.024):
    for sz in (-0.024, 0.024): cyl('vis_couvercle', 0.0045, 0.003, m(0.01 + sx, 0.1285, sz), M['inox'], 'y', 6, t_moteur)
cyl('presse_etoupe', 0.0095, 0.012, m(0.0, 0.1325, 0), M['noir'], 'y', 16, t_moteur)
cyl('ecrou_presse_etoupe', 0.0125, 0.005, m(0.0, 0.1245, 0), M['noir'], 'y', 6, t_moteur)

# pattes de fixation + platines + boulons
for sx in (-0.07, 0.07):
    for sz in (-0.06, 0.06):
        boite('patte', 0.04, 0.05, 0.03, m(sx, -0.08, sz), M['carcasse'], t_moteur, bev=0.002)
        boite('platine_patte', 0.052, 0.005, 0.042, m(sx, -0.1075, sz), M['acier'], t_moteur, bev=0.001)
        cyl('boulon_patte', 0.0065, 0.005, m(sx, -0.1035, sz + (0.0 if sz < 0 else 0.0)), M['inox'], 'y', 6, t_moteur)

# flasque côté arbre, palier, arbre et clavette
cyl('flasque', 0.082, 0.012, m(0.106, 0, 0), M['carcasse'], 'x', 40, t_moteur)
cyl('palier', 0.032, 0.012, m(0.118, 0, 0), M['capot'], 'x', 24, t_moteur)
cyl('arbre', 0.012, 0.07, m(0.13, 0, 0), M['inox'], 'x', 24, t_moteur)
boite('clavette', 0.03, 0.004, 0.0035, m(0.15, 0.0108, 0), M['inox'], t_moteur, bev=0.0004)

# plaque signalétique (face avant)
boite('plaque_sign', 0.05, 0.016, 0.0016, m(0.01, 0.0, 0.0806), M['plaque'], t_moteur, bev=0.0004)
texte('plaque_texte', 'M1 3~', 0.0095, m(0.01, 0.0, 0.0817), M['texte'], t_moteur)

# disque (tourne autour de l'axe x) : 4 secteurs rouge / blanc, jante, moyeu, vis
for k in range(4):
    secteur('secteur_%d' % k, 0.075, k * math.pi / 2, (k + 1) * math.pi / 2, 0.012, m(0.17, 0, 0),
            M['blanc'] if k % 2 else M['rouge'], t_disque)
cyl('jante', 0.0762, 0.010, m(0.17, 0, 0), M['disque_gris'], 'x', 32, t_disque)
cyl('moyeu', 0.018, 0.02, m(0.174, 0, 0), M['inox'], 'x', 24, t_disque)
cyl('vis_moyeu', 0.007, 0.006, m(0.186, 0, 0), M['noir'], 'x', 6, t_disque)

# ================================================================== PORTAIL COULISSANT
P = vide('portail', (0, 0, 0))

# rail au sol + chevilles
boite('rail', 1.3, 0.012, 0.03, (0.9, 0.006, 0), M['rail'], P, bev=0.002)
for x in (0.3, 0.6, 0.9, 1.2, 1.5): cyl('cheville', 0.005, 0.003, (x, 0.0135, 0.0), M['inox'], 'y', 6, P)

# poteaux : fût, chapeau, platine, boulons
for x in (0.32, 0.94):
    boite('poteau', 0.05, 0.42, 0.05, (x, 0.21, 0.07), M['poteau'], P, bev=0.002)
    boite('chapeau_poteau', 0.058, 0.008, 0.058, (x, 0.424, 0.07), M['poteau'], P, bev=0.002)
    boite('platine_poteau', 0.09, 0.006, 0.09, (x, 0.003, 0.07), M['poteau'], P, bev=0.0015)
    for sx in (-0.037, 0.037):
        for sz in (-0.037, 0.037): cyl('boulon_poteau', 0.005, 0.005, (x + sx, 0.0085, 0.07 + sz), M['inox'], 'y', 6, P)

# vantail : cadre vert, 10 barreaux, diagonale, 2 galets, came jaune, crémaillère
VX, VY = 0.355, 0.03
def v(x, y, z): return (VX + x, VY + y, z)
t_vantail = vide('vantail', (VX, VY, 0), P)
boite('traverse_basse', 0.55, 0.025, 0.018, v(0.275, 0.0125, 0), M['fer'], t_vantail, bev=0.0015)
boite('traverse_haute', 0.55, 0.025, 0.018, v(0.275, 0.33, 0), M['fer'], t_vantail, bev=0.0015)
for x in (0.0125, 0.5375): boite('montant', 0.025, 0.3425, 0.02, v(x, 0.17125, 0), M['fer'], t_vantail, bev=0.0015)
jointes('barreaux', [(0.012, 0.32, 0.012, v(0.006 + k * 0.0489, 0.17, 0), 0) for k in range(1, 11)], M['fer'], t_vantail)
ang = math.atan2(0.305, 0.5)
boite('diagonale', 0.585, 0.014, 0.008, v(0.275, 0.17, 0.0), M['fer'], t_vantail, bev=0.001, rz=ang)
for x in (0.04, 0.5):
    cyl('galet', 0.018, 0.012, v(x, -0.012, 0), M['galet'], 'z', 20, t_vantail)
    cyl('moyeu_galet', 0.008, 0.016, v(x, -0.012, 0), M['inox'], 'z', 12, t_vantail)
    boite('chape_galet', 0.026, 0.026, 0.024, v(x, 0.004, 0), M['poteau'], t_vantail, bev=0.0015)
boite('came', 0.03, 0.015, 0.02, v(0.012, 0.0, -0.025), M['came'], t_vantail, bev=0.001)
boite('support_came', 0.03, 0.02, 0.006, v(0.012, 0.01, -0.012), M['poteau'], t_vantail, bev=0.001)
dents = [(0.008, 0.006, 0.005, v(0.06 + k * 0.016, 0.0125, -0.0165), 0) for k in range(30)]
boite('socle_cremaillere', 0.48, 0.006, 0.004, v(0.30, 0.0125 - 0.003, -0.0135), M['acier'], t_vantail, bev=0.0006)
jointes('cremaillere', dents, M['acier'], t_vantail)

# moteur du portail : caisson, capot, fentes d'aération, platine, boulons, presse-étoupe, voyant
MX, MZ = 1.0, -0.1
boite('caisson', 0.14, 0.2, 0.12, (MX, 0.1, MZ), M['mot_blanc'], P, bev=0.005, seg=2)
boite('capot_moteur', 0.146, 0.03, 0.126, (MX, 0.215, MZ), M['mot_gris'], P, bev=0.005, seg=2)
boite('platine_moteur', 0.17, 0.008, 0.15, (MX, 0.004, MZ), M['mot_gris'], P, bev=0.002)
for sx in (-0.07, 0.07):
    for sz in (-0.06, 0.06): cyl('boulon_moteur', 0.007, 0.006, (MX + sx, 0.011, MZ + sz), M['inox'], 'y', 6, P)
jointes('fentes_moteur', [(0.09, 0.005, 0.0015, (MX, 0.105 + k * 0.014, MZ + 0.0605), 0) for k in range(-3, 4)], M['noir2'], P)
cyl('presse_etoupe_moteur', 0.008, 0.016, (MX + 0.078, 0.06, MZ), M['noir'], 'x', 16, P)
boite('voyant_moteur', 0.016, 0.01, 0.002, (MX - 0.04, 0.17, MZ + 0.061), M['noir2'], P, bev=0.0005)

# fins de course : boîtier ambre, tête, axe, levier + galet
def fin_de_course(x, suffixe):
    g = vide('fdc_' + suffixe, (x, 0, -0.045), P)
    boite('boitier_fdc', 0.035, 0.05, 0.03, (x, 0.025, -0.045), M['ambre'], g, bev=0.002)
    boite('tete_fdc', 0.03, 0.01, 0.026, (x, 0.054, -0.045), M['noir2'], g, bev=0.0015)
    for sx in (-0.011, 0.011): cyl('vis_fdc', 0.0035, 0.002, (x + sx, 0.03, -0.0295), M['inox'], 'z', 6, g)
    cyl('presse_etoupe_fdc', 0.005, 0.01, (x, 0.012, -0.065), M['noir'], 'z', 12, g)
    lv = vide('levier_' + suffixe, (x, 0.05, -0.045), g)
    cyl('axe_levier', 0.005, 0.014, (x, 0.05, -0.045), M['inox'], 'z', 12, lv)
    boite('bras_levier', 0.004, 0.045, 0.004, (x, 0.0725, -0.045), M['levier'], lv, bev=0.0008)
    cyl('galet_levier', 0.008, 0.01, (x, 0.095, -0.045), M['noir'], 'z', 16, lv)
fin_de_course(0.34, 'ferme')
fin_de_course(0.92, 'ouvert')

# cellules photoélectriques : boîtier, lentille tournée vers l'autre cellule, collier
for i, (x, sens) in enumerate(((0.32, 1), (0.94, -1))):
    c = vide('cellule_%d' % (i + 1), (x, 0.12, 0.115), P)
    boite('boitier_cellule', 0.04, 0.07, 0.035, (x, 0.12, 0.115), M['noir2'], c, bev=0.003)
    cyl('lentille', 0.0125, 0.004, (x + sens * 0.021, 0.12, 0.115), M['lentille'], 'x', 24, c)
    cyl('bague_lentille', 0.0155, 0.003, (x + sens * 0.0195, 0.12, 0.115), M['inox'], 'x', 24, c)
    boite('collier_cellule', 0.036, 0.008, 0.03, (x, 0.092, 0.115), M['poteau'], c, bev=0.001)

# feu orange : embase, lentille (matériau remplacé par la page), calotte
FX, FY, FZ = 0.94, 0.46, 0.07
t_feu = vide('feu_groupe', (FX, FY, FZ), P)
cyl('embase_feu', 0.04, 0.006, (FX, 0.431, FZ), M['noir'], 'y', 24, t_feu)
cyl('feu', 0.035, 0.07, (FX, FY, FZ), M['feu'], 'y', 24, t_feu, r2=0.03)
cyl('calotte_feu', 0.032, 0.008, (FX, 0.499, FZ), M['noir'], 'y', 24, t_feu, r2=0.028)
for k in range(6):
    a = k * math.pi / 3
    boite('nervure_feu', 0.002, 0.07, 0.003, (FX + 0.0335 * math.sin(a), FY, FZ + 0.0335 * math.cos(a)), M['noir'], t_feu, bev=0.0004, ry=a)

# bouton d'ouverture S4 (poteau gauche) : boîtier, collerette, tête verte mobile
SX_, SY_, SZ_ = 0.32, 0.3, 0.1
t_s4 = vide('s4', (SX_, SY_, SZ_), P)
boite('boitier_s4', 0.055, 0.07, 0.03, (SX_, SY_, SZ_), M['mot_gris'], t_s4, bev=0.003)
cyl('collerette_s4', 0.0175, 0.004, (SX_, SY_, SZ_ + 0.0165), M['inox'], 'z', 20, t_s4)
t_tete = vide('s4_tete', (SX_, SY_, SZ_ + 0.018), t_s4)
cyl('tete_s4', 0.012, 0.012, (SX_, SY_, SZ_ + 0.018), M['vert'], 'z', 20, t_tete)

# ================================================================== COFFRET : coque, porte ouverte, goulottes, rails, bornier X1
CW, CH, CD = 0.62, 0.84, 0.24
t_coffret = vide('coffret_coque', (0, 0, 0))
boite('fond', CW, CH, 0.01, (0, 0, 0.005), M['tole'], t_coffret, bev=0.002)
for sx in (-CW / 2, CW / 2): boite('flanc', 0.01, CH, CD, (sx, 0, CD / 2), M['tole'], t_coffret, bev=0.002)
for sy in (-CH / 2, CH / 2): boite('traverse_coffret', CW, 0.01, CD, (0, sy, CD / 2), M['tole'], t_coffret, bev=0.002)
boite('plaque_montage', CW - 0.05, CH - 0.05, 0.004, (0, 0, 0.012), M['plaque_montage'], t_coffret, bev=0.0)
# rebord de la face avant
boite('rebord_haut', CW, 0.02, 0.006, (0, CH / 2 - 0.01, CD - 0.003), M['tole'], t_coffret, bev=0.0)
boite('rebord_bas', CW, 0.02, 0.006, (0, -CH / 2 + 0.01, CD - 0.003), M['tole'], t_coffret, bev=0.0)
for sx in (-CW / 2 + 0.01, CW / 2 - 0.01): boite('rebord_cote', 0.02, CH, 0.006, (sx, 0, CD - 0.003), M['tole'], t_coffret, bev=0.0)

# goulottes : couvercle et fente de fermeture (les verticales sont plus profondes que les horizontales)
GOUL_Y = [0.34, 0.125, -0.095, -0.30]
for y in GOUL_Y:
    boite('goulotte_h', CW - 0.08, 0.045, 0.056, (0, y, 0.04), M['goulotte'], t_coffret, bev=0.002)
    boite('couvercle_goulotte_h', CW - 0.09, 0.0015, 0.0008, (0, y, 0.0688), M['noir2'], t_coffret, bev=0.0)
for sx in (-CW / 2 + 0.045, CW / 2 - 0.045):
    boite('goulotte_v', 0.045, CH - 0.12, 0.06, (sx, 0.02, 0.044), M['goulotte'], t_coffret, bev=0.002)
    boite('couvercle_goulotte_v', 0.0015, CH - 0.13, 0.0008, (sx, 0.02, 0.0745), M['noir2'], t_coffret, bev=0.0)

# rails DIN : semelle, âme et deux lèvres
for y in (0.232, 0.015, -0.198):
    boite('rail_ame', CW - 0.16, 0.015, 0.008, (0, y, 0.018), M['rail_din'], t_coffret, bev=0.0)
    for dy in (-0.0125, 0.0125): boite('rail_levre', CW - 0.16, 0.008, 0.003, (0, y + dy, 0.0155), M['rail_din'], t_coffret, bev=0.0)

# bornier X1 : 30 bornes (terre, neutre, puis grises) + plaques d'extrémité
for k in range(30):
    cle = 'born_vert' if k in (0, 15) else ('born_bleu' if k in (1, 16) else 'born_gris')
    boite('borne', 0.0075, 0.05, 0.045, (-0.12 + k * 0.0082, -0.198, 0.044), M[cle], t_coffret, bev=0.0)
for x in (-0.1275, -0.12 + 29 * 0.0082 + 0.0045): boite('plaque_extremite', 0.003, 0.052, 0.047, (x, -0.198, 0.044), M['bornier_gris'], t_coffret, bev=0.0)

# porte ouverte, charnière à gauche (tournée de -1,95 rad autour de y, comme dans la scène)
t_char = vide('charniere', (-CW / 2, 0, CD), t_coffret)
def L(x, y, z): return (-CW / 2 + x, y, CD + z)     # repère de la porte -> repère du coffret (avant rotation)
boite('porte', CW, CH, 0.015, L(CW / 2, 0, 0), M['tole'], t_char, bev=0.002)
boite('poignee', 0.02, 0.1, 0.02, L(CW - 0.04, 0, 0.015), M['noir2'], t_char, bev=0.002)
boite('serrure', 0.03, 0.03, 0.006, L(CW - 0.04, 0.07, 0.0105), M['chrome'], t_char, bev=0.0)
for dy in (-0.3, 0.0, 0.3): cyl('charniere_axe', 0.007, 0.07, L(0.0, dy, 0.0), M['inox'], 'y', 12, t_char)
boite('nervure_porte', CW - 0.06, 0.012, 0.01, L(CW / 2, CH / 2 - 0.05, -0.0125), M['tole'], t_char, bev=0.0)
boite('nervure_porte2', CW - 0.06, 0.012, 0.01, L(CW / 2, -CH / 2 + 0.05, -0.0125), M['tole'], t_char, bev=0.0)
t_char.rotation_euler = (0, 0, -1.95)

# ================================================================== APPAREILS MODULAIRES (disjoncteurs, module d'extension)
def modulaire(nom, w, h):
    r = vide('app_' + nom, (0, 0, 0))
    boite('corps_' + nom, w, h, 0.05, (0, 0, 0.025), M['modulaire'], r, bev=0.0015)
    boite('marche_' + nom, w * 0.9, h * 0.35, 0.018, (0, 0, 0.059), M['modulaire'], r, bev=0.0012)
    boite('bandeau_' + nom, w * 0.7, 0.004, 0.0006, (0, h * 0.1, 0.0683), M['noir2'], r, bev=0.0)
    for yy in (h / 2 - 0.008, -h / 2 + 0.008):
        for k in range(max(1, round(w / 0.018))):
            x = -w / 2 + 0.009 + k * 0.018
            boite('bloc_' + nom, 0.012, 0.01, 0.003, (x, yy, 0.0515), M['bornier_gris'], r, bev=0.0)
            cyl('vis_' + nom, 0.0035, 0.004, (x, yy, 0.052), M['vis_grise'], 'z', 8, r)
    return r

q0 = modulaire('Q0', 0.036, 0.085)
boite('levier_Q0', 0.012, 0.022, 0.012, (0, 0.012, 0.074), M['noir2'], q0, bev=0.0)
boite('fente_Q0', 0.016, 0.03, 0.0008, (0, 0.008, 0.0686), M['noir'], q0, bev=0.0)

for nom in ('Q1M', 'Q2M'):                     # disjoncteurs moteur : bouton rotatif + indicateur de déclenchement
    r = modulaire(nom, 0.045, 0.09)
    cyl('collerette_' + nom, 0.019, 0.003, (0, 0.008, 0.0695), M['chrome'], 'z', 20, r)
    b = vide('bouton_' + nom, (0, 0.008, 0.07), r)
    cyl('manette_' + nom, 0.014, 0.012, (0, 0.008, 0.07), M['noir'], 'z', 24, b)
    boite('poignee_' + nom, 0.02, 0.005, 0.006, (0, 0.008, 0.078), M['noir'], b, bev=0.0)
    boite('repere_' + nom, 0.0025, 0.007, 0.0006, (0, 0.0135, 0.0763), M['blanc_t'], b, bev=0.0)
    d = vide('drapeau_' + nom, (0, -0.037, 0.055), r)
    boite('indicateur_' + nom, 0.01, 0.006, 0.004, (0, -0.037, 0.055), M['rouge'], d, bev=0.0)

r = modulaire('F1', 0.018, 0.085)
boite('levier_F1', 0.008, 0.018, 0.012, (0, 0.012, 0.074), M['noir2'], r, bev=0.0)
modulaire('DM8', 0.036, 0.09)

# ================================================================== CONTACTEUR (cloné 4 fois par la page) + RELAIS THERMIQUE F2
r = vide('contacteur', (0, 0, 0))
boite('corps_cont', 0.045, 0.08, 0.075, (0, 0, 0.0375), M['cont_corps'], r, bev=0.002)
boite('cache_cont', 0.04, 0.05, 0.012, (0, 0, 0.081), M['cont_cache'], r, bev=0.0015)
boite('fenetre_cont', 0.016, 0.03, 0.002, (0, 0, 0.0875), M['noir'], r, bev=0.0)
t = vide('temoin', (0, 0.006, 0.089), r)
boite('curseur', 0.012, 0.012, 0.006, (0, 0.006, 0.089), M['blanc_t'], t, bev=0.0)
for yy in (0.034, -0.034):
    for k in range(3):
        x = -0.014 + k * 0.014
        boite('bloc_cont', 0.012, 0.012, 0.002, (x, yy, 0.076), M['cont_cache'], r, bev=0.0)
        cyl('vis_cont', 0.004, 0.004, (x, yy, 0.077), M['vis_grise'], 'z', 8, r)

r = vide('relais_f2', (0, 0, 0))
boite('corps_f2', 0.045, 0.055, 0.06, (0, 0, 0.03), M['cont_corps'], r, bev=0.002)
cyl('cadran_f2', 0.009, 0.004, (-0.009, 0.009, 0.062), M['noir2'], 'z', 16, r)
boite('repere_cadran', 0.0025, 0.008, 0.0006, (-0.009, 0.013, 0.0642), M['blanc_t'], r, bev=0.0)
cyl('test_f2', 0.004, 0.006, (0.012, -0.012, 0.063), M['vis_grise'], 'z', 8, r)
b = vide('bouton_F2', (0.01, 0.01, 0.065), r)
cyl('tete_bouton_f2', 0.006, 0.01, (0.01, 0.01, 0.065), M['bleu_b'], 'z', 12, b)
d = vide('drapeau_F2', (-0.01, -0.012, 0.062), r)
boite('drapeau_f2_pastille', 0.012, 0.008, 0.004, (-0.01, -0.012, 0.062), M['rouge'], d, bev=0.0)
for yy in (0.0245, -0.0245):
    for k in range(3): cyl('vis_f2', 0.003, 0.003, (-0.014 + k * 0.014, yy, 0.0615), M['vis_grise'], 'z', 8, r)

# ================================================================== PUPITRE : coque, boutons, voyants, arrêt d'urgence
r = vide('pupitre_coque', (0, 0, 0))
boite('coffret_pupitre', 0.32, 0.25, 0.1, (0, 0, 0.05), M['pupitre'], r, bev=0.004)
for sx in (-0.145, 0.145):
    for sy in (-0.11, 0.11): cyl('vis_pupitre', 0.005, 0.003, (sx, sy, 0.1015), M['inox'], 'z', 8, r)
cyl('presse_etoupe_pupitre', 0.011, 0.015, (0, 0.1325, 0.03), M['noir2'], 'y', 16, r)

def bouton_poussoir(nom, mat_tete):
    g = vide('bouton_' + nom, (0, 0, 0))
    cyl('bague_' + nom, 0.024, 0.008, (0, 0, 0.004), M['chrome'], 'z', 20, g)
    cyl('collerette_' + nom, 0.0195, 0.004, (0, 0, 0.008), M['noir2'], 'z', 20, g)
    t = vide('tete_' + nom, (0, 0, 0.014), g)
    cyl('poussoir_' + nom, 0.017, 0.016, (0, 0, 0.014), mat_tete, 'z', 20, t, r2=0.0155)
bouton_poussoir('vert', M['bt_vert'])
bouton_poussoir('rouge', M['bt_rouge'])

for nom, cle in (('H1', 'dome_h1'), ('H2', 'dome_h2')):
    g = vide('voyant_' + nom, (0, 0, 0))
    cyl('bague_voyant_' + nom, 0.022, 0.008, (0, 0, 0.004), M['chrome'], 'z', 20, g)
    demi_sphere('dome_' + nom, 0.016, (0, 0, 0.008), M[cle], g, garde=(0, 0, 1), seg=16, anneaux=6)

g = vide('arret_urgence', (0, 0, 0))
cyl('collerette_jaune', 0.034, 0.003, (0, 0, 0.002), M['au_jaune'], 'z', 24, g)
cyl('socle_au', 0.027, 0.006, (0, 0, 0.006), M['noir2'], 'z', 20, g)
ch = vide('champignon', (0, 0, 0), g)
cyl('tige_au', 0.009, 0.022, (0, 0, 0.012), M['au_tige'], 'z', 16, ch)
demi_sphere('tete_au', 0.024, (0, 0, 0.018), M['au_tete'], ch, garde=(0, 0, 1), echelle=(1, 1, 0.6), seg=20, anneaux=6)

# ================================================================== DÉTECTEUR, CRÉPUSCULAIRE, BOUTON S5
r = vide('detecteur', (0, 0, 0))
cyl('plateau_det', 0.05, 0.006, (0, -0.017, 0), M['det_blanc'], 'y', 24, r)
cyl('base_det', 0.045, 0.02, (0, -0.03, 0), M['det_blanc'], 'y', 24, r)
demi_sphere('dome_det', 0.035, (0, -0.04, 0), M['dome_det'], r, garde=(0, -1, 0), seg=16, anneaux=6)
demi_sphere('led_det', 0.005, (0, -0.06, 0.028), M['led_det'], r, garde=(0, 0, 1), seg=6, anneaux=3)

r = vide('crepusculaire', (0, 0, 0))
boite('boitier_crep', 0.07, 0.1, 0.05, (0, 0, 0.025), M['crep'], r, bev=0.003)
boite('patte_crep', 0.09, 0.012, 0.004, (0, -0.056, 0.002), M['crep'], r, bev=0.0)
for sx in (-0.036, 0.036): cyl('vis_crep', 0.003, 0.003, (sx, -0.056, 0.0055), M['inox'], 'z', 8, r)
cyl('presse_etoupe_crep', 0.007, 0.012, (0, -0.056, 0.025), M['noir2'], 'y', 12, r)
demi_sphere('dome_crep', 0.02, (0, 0.05, 0.025), M['dome_crep'], r, garde=(0, 1, 0), seg=16, anneaux=8)

r = vide('s5', (0, 0, 0))
boite('boitier_s5', 0.085, 0.085, 0.055, (0, 0, 0.0275), M['mot_gris'], r, bev=0.003)
boite('plaque_s5', 0.065, 0.065, 0.006, (0, 0, 0.058), M['s5_plaque'], r, bev=0.002)
for sx in (-0.027, 0.027):
    for sy in (-0.027, 0.027): cyl('vis_s5', 0.003, 0.003, (sx, sy, 0.0615), M['inox'], 'z', 8, r)
t = vide('s5_tete', (0, 0, 0.064), r)
boite('pad_s5', 0.04, 0.04, 0.008, (0, 0, 0.064), M['blanc_t'], t, bev=0.0015)

# ================================================================== LUMINAIRE (cloné 2 fois par la page)
r = vide('luminaire', (0, 0, 0))
boite('boitier_lum', 0.62, 0.035, 0.08, (0, 0.01, 0), M['lum'], r, bev=0.003)
for sx in (-0.313, 0.313): boite('embout_lum', 0.006, 0.04, 0.085, (sx, 0.01, 0), M['rail_din'], r, bev=0.0)
boite('diffuseur', 0.6, 0.012, 0.07, (0, -0.012, 0), M['diffuseur'], r, bev=0.0)
for sx in (-0.25, 0.25):
    boite('suspente_lum', 0.03, 0.012, 0.024, (sx, 0.0325, 0), M['suspente'], r, bev=0.0)
    cyl('vis_suspente', 0.003, 0.004, (sx, 0.04, 0), M['inox'], 'y', 8, r)

# ------------------------------------------------------------------ fusion : un maillage par (nœud parent, matériau)
# (les nœuds animés ou cliquables - disque, vantail, leviers, cellules, bouton - gardent leurs pièces ensemble)
groupes = {}
for o in list(coll.objects):
    if o.type == 'MESH' and o.parent is not None and len(o.data.materials) == 1:
        groupes.setdefault((o.parent.name, o.data.materials[0].name), []).append(o)
for (pn, mn), objs in groupes.items():
    if len(objs) < 2: continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = '%s_%s' % (pn, mn)

# ------------------------------------------------------------------ export glTF
for o in bpy.data.objects: o.select_set(False)
for o in coll.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'atelier.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_yup=True, export_materials='EXPORT', export_texcoords=False)
bpy.ops.object.select_all(action='DESELECT')
print('export ->', os.path.join(OUT, 'atelier.glb'))
if os.environ.get('SANS_RENDU'): sys.exit(0)

# ------------------------------------------------------------------ rendus de contrôle
# le portail est à z = 0.78 dans la scène : on le décale pour le voir à côté de la table
P.location = Vector(p(0, 0, 0))
bpy.ops.mesh.primitive_plane_add(size=40, location=p(0, -0.0005, 0))
sol = bpy.context.active_object; sol.name = 'sol_rendu'
for c in list(sol.users_collection): c.objects.unlink(sol)
coll_rendu.objects.link(sol)
sol.data.materials.append(matiere('sol', 0x8c8e92, 0.8))


def lampe(nom, pos, taille, energie, couleur=(1, 1, 1)):
    l = bpy.data.lights.new(nom, 'AREA'); l.energy = energie; l.size = taille; l.color = couleur
    o = bpy.data.objects.new(nom, l); coll_rendu.objects.link(o); o.location = p(*pos)
    return o


def viser(o, cible):
    o.rotation_euler = (Vector(cible) - o.location).to_track_quat('-Z', 'Y').to_euler()


cle = lampe('cle', (0.0, 2.5, 3.0), 3.0, 900); viser(cle, p(0.5, 0.3, 0.3))
rempl = lampe('remplissage', (2.5, 1.2, 2.8), 3.0, 350, (0.9, 0.95, 1.0)); viser(rempl, p(0.5, 0.3, 0.3))
contre = lampe('contre', (-1.5, 1.8, -2.0), 2.0, 300); viser(contre, p(0.5, 0.3, 0.3))
w = scene.world = bpy.data.worlds.new('monde'); w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.6, 0.62, 0.65, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.5
scene.render.engine = 'CYCLES'; scene.cycles.samples = 64; scene.cycles.use_denoising = True; scene.cycles.device = 'CPU'
scene.render.resolution_x = 1100; scene.render.resolution_y = 825
try: scene.view_settings.view_transform = 'AgX'
except TypeError: pass
cam_data = bpy.data.cameras.new('cam'); cam_data.lens = 45
cam = bpy.data.objects.new('cam', cam_data); coll_rendu.objects.link(cam); scene.camera = cam


def rendre(nom, pos, cible, focale=45):
    cam_data.lens = focale
    cam.location = Vector(p(*pos)); viser(cam, p(*cible))
    scene.render.filepath = os.path.join(OUT, nom); bpy.ops.render.render(write_still=True)


# le portail et la table se superposent à l'origine : on masque l'un ou l'autre selon la vue
def montrer(racine, visible):
    for o in coll.objects:
        pr = o
        while pr.parent: pr = pr.parent
        if pr is racine: o.hide_render = not visible


montrer(P, False); montrer(t_table, True)
rendre('rendu_moteur.png', (0.55, 0.62, 0.62), (0.0, 0.46, 0.0), 55)
rendre('rendu_moteur_arriere.png', (-0.75, 0.75, 0.55), (0.0, 0.42, 0.0), 50)
montrer(t_table, False); montrer(P, True)
rendre('rendu_portail.png', (0.75, 0.72, 1.35), (0.75, 0.17, 0.0), 42)
rendre('rendu_portail_detail.png', (1.0, 0.45, 0.6), (0.95, 0.2, -0.02), 55)
print('OK ->', OUT)
