"""Scène « magasin » de la box 3D : tapis roulant (cellule en bout de tapis, butées, carton), porte automatique de magasin
à deux battants coulissants (avec ses capteurs) et gondole de rayonnage.
Cotes de la scène Three.js, en mètres. Réutilise les outils et les matériaux de atelier.py.

Nœuds exportés (la page les retrouve par leur nom) :
  tapis                origine = centre du tapis, au sol (longueur 0,80 m le long de x, largeur 0,24 m, dessus de la bande à y = 0,45)
    bande              dessus de la bande (cliquable : pose un article)
    rayure_0 … rayure_9   rayures de la bande (la page les fait défiler en x)
    butee_avant / butee_arriere
    tcellule_1 / tcellule_2   émetteur et récepteur de la cellule, à x = 0,32 (cliquables)
  carton               un article (0,10 × 0,07 × 0,10 m), origine = son centre ; la page le clone
  porte_magasin        origine = centre de la porte, au sol (2,60 m de large, 2,40 m de haut avec le bandeau)
    battant_g / battant_d      battants coulissants (géométrie en cotes absolues : la page les translate en x, ± 0,58 m)
    porte_cellule_1 / porte_cellule_2   cellules photoélectriques sur potelets (cliquables), faisceau à y = 0,12 et z = 0,20
    porte_s4 > porte_s4_tete   bouton d'ouverture sur le montant droit
    porte_levier_ferme / porte_levier_ouvert   leviers des fins de course (rotation z), dans le bandeau
    porte_feu            matériau « feu_orange » remplacé par la page (clignotement)
    vitre (matériau « vitre_magasin » remplacé par la page)
  gondole              rayonnage de 1,20 m avec produits (origine = centre au sol, fond vers -z)

Usage : blender -b -P magasin.py -- <dossier de sortie>
"""
import os, sys, random

_dir = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_dir, 'atelier.py'), encoding='utf-8').read().split("t_table = vide('table'")[0]
exec(compile(_src, 'atelier.py (outils)', 'exec'))

M.update({
    'cadre_tapis': matiere('cadre_tapis', 0x56626b, 0.4, 0.55),
    'caoutchouc': matiere('bande_caoutchouc', 0x24272a, 0.9),
    'rayure': matiere('rayure_bande', 0x6d7378, 0.8),
    'rouleau': matiere('rouleau', 0x9aa3a8, 0.35, 0.7),
    'carton': matiere('carton', 0xb98a55, 0.9),
    'carton_clair': matiere('carton_ruban', 0xd7c39a, 0.8),
    'alu': matiere('aluminium_porte', 0xc3cacf, 0.35, 0.6),
    'alu_noir': matiere('alu_anodise', 0x2c3236, 0.4, 0.6),
    'vitre': matiere('vitre_magasin', 0x9cc9f0, 0.1),
    'signal': matiere('bande_signalisation', 0xffffff, 0.5),
    'bandeau': matiere('bandeau_vert', 0x23704A, 0.45),
    'paillasson': matiere('paillasson', 0x33383b, 0.95),
    'joint': matiere('joint_brosse', 0x101213, 0.9),
    'etiq': matiere('etiquette_colis', 0xf4f4f0, 0.6),
    'code': matiere('code_barres', 0x1a1a1a, 0.6),
    'gond': matiere('gondole', 0x5d6d77, 0.5, 0.3),
    'gond_fond': matiere('gondole_fond', 0xe6e2d8, 0.8),
    'etagere': matiere('etagere', 0xd9dde0, 0.45, 0.3),
    'p_rouge': matiere('produit_rouge', 0xd2453a, 0.6),
    'p_bleu': matiere('produit_bleu', 0x2f6cb3, 0.6),
    'p_jaune': matiere('produit_jaune', 0xf0c23b, 0.6),
    'p_vert': matiere('produit_vert', 0x4aa35a, 0.6),
    'p_blanc': matiere('produit_blanc', 0xf1efe8, 0.6),
    'p_orange': matiere('produit_orange', 0xe8833a, 0.6),
})

# ================================================================== TAPIS ROULANT
L, W, HB, XC = 0.8, 0.24, 0.45, 0.32
T = vide('tapis', (0, 0, 0))
pieds = [(-L / 2 + 0.05, -W / 2), (L / 2 - 0.05, -W / 2), (-L / 2 + 0.05, W / 2), (L / 2 - 0.05, W / 2)]
for i, (x, z) in enumerate(pieds):
    boite('pied_%d' % i, 0.03, HB - 0.045, 0.03, (x, (HB - 0.045) / 2 + 0.008, z), M['acier'], T, bev=0.002)
    boite('semelle_%d' % i, 0.06, 0.008, 0.06, (x, 0.004, z), M['acier'], T, bev=0.002)
    cyl('vis_pied_%d' % i, 0.007, 0.01, (x, 0.012, z), M['inox'], 'y', 6, T)
for z in (-W / 2, W / 2):
    boite('entretoise_long', L - 0.1, 0.02, 0.02, (0, 0.17, z), M['acier'], T, bev=0.002)
for x in (-L / 2 + 0.05, L / 2 - 0.05):
    boite('entretoise_trav', 0.02, 0.02, W, (x, 0.17, 0), M['acier'], T, bev=0.002)
for s, z in (('g', -(W / 2 + 0.01)), ('d', W / 2 + 0.01)):
    boite('longeron_' + s, L + 0.04, 0.06, 0.02, (0, HB - 0.05, z), M['cadre_tapis'], T, bev=0.003, seg=2)
    boite('levre_' + s, L + 0.04, 0.008, 0.034, (0, HB - 0.018, z * 1.05), M['inox'], T, bev=0.001)
    boite('garde_' + s, L - 0.08, 0.034, 0.005, (0, HB + 0.017, (W / 2 + 0.004) * (1 if z > 0 else -1)), M['inox'], T, bev=0.001)
boite('lit_tapis', L - 0.02, 0.012, W - 0.004, (0, HB - 0.034, 0), M['acier'], T, bev=0.001)
boite('bande', L, 0.012, W, (0, HB - 0.006, 0), M['caoutchouc'], T, bev=0.0015)
for s, x in (('av', L / 2), ('ar', -L / 2)):
    cyl('rouleau_' + s, 0.03, W, (x, HB - 0.03, 0), M['rouleau'], 'z', 24, T)
    cyl('axe_' + s, 0.008, W + 0.05, (x, HB - 0.03, 0), M['inox'], 'z', 8, T)
    for z in (-1, 1): boite('palier_' + s, 0.04, 0.04, 0.012, (x, HB - 0.03, z * (W / 2 + 0.02)), M['cadre_tapis'], T, bev=0.002)
for k in range(10):
    boite('rayure_%d' % k, 0.012, 0.0015, W - 0.012, (-L / 2 + k * L / 10, HB + 0.0008, 0), M['rayure'], T)
boite('butee_avant', 0.02, 0.09, W + 0.04, (L / 2 + 0.03, HB + 0.02, 0), M['came'], T, bev=0.002)
for k in range(3):
    boite('rayure_butee', 0.0212, 0.022, 0.03, (L / 2 + 0.03, HB + 0.02, -0.07 + k * 0.07), M['noir'], T, bev=0.0)
boite('butee_arriere', 0.02, 0.05, W, (-L / 2 - 0.02, HB + 0.005, 0), M['cadre_tapis'], T, bev=0.002)
for n, z in ((1, -(W / 2 + 0.03)), (2, W / 2 + 0.03)):
    c = vide('tcellule_%d' % n, (XC, HB + 0.04, z), T)
    boite('tcellule_%d_equerre' % n, 0.03, 0.02, 0.026, (XC, HB + 0.006, z - (-0.003 if n == 1 else 0.003)), M['acier'], c, bev=0.001)
    boite('tcellule_%d_corps' % n, 0.03, 0.05, 0.03, (XC, HB + 0.04, z), M['noir2'], c, bev=0.003)
    cyl('tcellule_%d_lentille' % n, 0.006, 0.004, (XC, HB + 0.04, z + (0.017 if n == 1 else -0.017)), M['lentille'], 'z', 16, c)

# ================================================================== CARTON (article)
C = vide('carton', (0, 0, 0))
boite('carton_corps', 0.1, 0.07, 0.1, (0, 0, 0), M['carton'], C, bev=0.002)
boite('carton_ruban', 0.102, 0.071, 0.02, (0, 0, 0), M['carton_clair'], C, bev=0.0)
boite('carton_etiquette', 0.034, 0.0016, 0.028, (-0.026, 0.0352, 0.026), M['etiq'], C, bev=0.0)
jointes('carton_code', [(0.0016 + (k % 2) * 0.0012, 0.0008, 0.016, (-0.036 + k * 0.0026, 0.0361, 0.026), 0) for k in range(8)], M['code'], C)

# ================================================================== PORTE AUTOMATIQUE DE MAGASIN
D = vide('porte_magasin', (0, 0, 0))
HW, HH = 1.3, 2.1                                   # demi-largeur hors tout ; hauteur sous bandeau
boite('seuil', 2.6, 0.02, 0.2, (0, 0.01, 0.0), M['inox'], D, bev=0.003)
boite('rail_guidage', 2.4, 0.012, 0.03, (0, 0.026, 0.04), M['joint'], D, bev=0.002)
for sx in (-1, 1):
    boite('montant_cadre', 0.07, HH, 0.12, (sx * 1.265, HH / 2 + 0.02, 0), M['alu_noir'], D, bev=0.004, seg=2)
    boite('liseré_montant', 0.004, HH - 0.02, 0.124, (sx * 1.2275, HH / 2 + 0.02, 0), M['alu'], D, bev=0.0)
boite('bandeau', 2.6, 0.3, 0.2, (0, 2.25, 0), M['alu_noir'], D, bev=0.008, seg=2)
boite('bandeau_face', 2.5, 0.2, 0.004, (0, 2.25, 0.102), M['bandeau'], D, bev=0.0)
texte('texte_bandeau', 'PORTE AUTOMATIQUE', 0.075, (0, 2.285, 0.106), M['texte'], D)
texte('texte_bandeau2', 'SORTIE  ·  ENTRÉE', 0.04, (0, 2.205, 0.106), M['texte'], D)
# parties vitrées fixes (derrière les battants)
for sx in (-1, 1):
    cx = sx * 0.93
    boite('cadre_fixe_h', 0.64, 0.04, 0.05, (cx, 2.07, -0.02), M['alu'], D, bev=0.002)
    boite('cadre_fixe_b', 0.64, 0.12, 0.05, (cx, 0.1, -0.02), M['alu'], D, bev=0.002)
    for dx in (-0.31, 0.31): boite('cadre_fixe_v', 0.03, 1.95, 0.05, (cx + dx, 1.08, -0.02), M['alu'], D, bev=0.002)
    boite('vitre_fixe', 0.6, 1.9, 0.006, (cx, 1.1, -0.02), M['vitre'], D, bev=0.0)
    boite('bande_fixe', 0.6, 0.05, 0.007, (cx, 1.05, -0.02), M['signal'], D, bev=0.0)
    boite('bande_fixe', 0.6, 0.05, 0.007, (cx, 1.55, -0.02), M['signal'], D, bev=0.0)
# battants : géométrie en cotes absolues (fermés), la page les translate en x
def battant(nom, sens):
    t = vide(nom, (0, 0, 0), D)
    z = 0.05
    cx, ext, inter = sens * 0.31, sens * 0.585, sens * 0.025                # centre, montant extérieur, montant central
    boite('montant_ext', 0.05, 2.06, 0.05, (ext, 1.075, z), M['alu'], t, bev=0.003)
    boite('montant_int', 0.05, 2.06, 0.05, (inter, 1.075, z), M['alu'], t, bev=0.003)
    boite('traverse_haute', 0.62, 0.07, 0.05, (cx, 2.065, z), M['alu'], t, bev=0.003)
    boite('traverse_basse', 0.62, 0.16, 0.05, (cx, 0.125, z), M['alu'], t, bev=0.003)
    boite('vitre', 0.52, 1.83, 0.006, (cx, 1.125, z), M['vitre'], t, bev=0.0)
    boite('bande_sec', 0.52, 0.05, 0.008, (cx, 1.05, z), M['signal'], t, bev=0.0)
    boite('bande_sec', 0.52, 0.05, 0.008, (cx, 1.55, z), M['signal'], t, bev=0.0)
    boite('joint_brosse', 0.01, 1.9, 0.02, (sens * 0.004, 1.075, z), M['joint'], t, bev=0.0)
    # poignée verticale (côté montant central) : barre inox sur deux entretoises
    px = sens * 0.075
    cyl('poignee', 0.011, 0.55, (px, 1.0, z + 0.06), M['inox'], 'y', 12, t)
    for y in (0.78, 1.22): cyl('entretoise_poignee', 0.006, 0.04, (px, y, z + 0.04), M['inox'], 'z', 8, t)
    # galets suspendus dans le bandeau (visibles quand le battant est ouvert)
    for gx in (sens * 0.1, sens * 0.52): boite('chariot', 0.06, 0.04, 0.03, (gx, 2.12, z), M['acier'], t, bev=0.002)
    return t
battant('battant_g', -1)
battant('battant_d', 1)
# capteurs : détecteur de présence sur le bandeau, cellules sur potelets, bouton S4, fins de course, feu
boite('radar', 0.2, 0.06, 0.09, (0, 2.45, 0.05), M['det_blanc'], D, bev=0.006, seg=2)
demi_sphere('dome_radar', 0.034, (0, 2.45, 0.098), M['dome_det'], D, garde=(0, 0, 1), echelle=(1.6, 0.7, 0.5))
for sx in (-1, 1):
    px = sx * 0.74
    boite('potelet', 0.06, 0.5, 0.06, (px, 0.27, 0.2), M['poteau'], D, bev=0.004, seg=2)
    boite('platine_potelet', 0.1, 0.008, 0.1, (px, 0.004, 0.2), M['poteau'], D, bev=0.002)
    boite('chapeau_potelet', 0.066, 0.01, 0.066, (px, 0.525, 0.2), M['came'], D, bev=0.002)
    n = 1 if sx < 0 else 2
    cx = px - sx * 0.045
    c = vide('porte_cellule_%d' % n, (cx, 0.12, 0.2), D)
    boite('boitier_cellule', 0.04, 0.07, 0.035, (cx, 0.12, 0.2), M['noir2'], c, bev=0.003)
    cyl('lentille', 0.0125, 0.004, (cx - sx * 0.021, 0.12, 0.2), M['lentille'], 'x', 24, c)
    cyl('bague_lentille', 0.0155, 0.003, (cx - sx * 0.0195, 0.12, 0.2), M['inox'], 'x', 24, c)
S = vide('porte_s4', (1.265, 1.1, 0.075), D)
boite('boitier_s4', 0.07, 0.09, 0.03, (1.265, 1.1, 0.075), M['mot_gris'], S, bev=0.004)
cyl('collerette_s4', 0.0225, 0.004, (1.265, 1.1, 0.092), M['inox'], 'z', 24, S)
Ts = vide('porte_s4_tete', (1.265, 1.1, 0.093), S)
cyl('tete_s4', 0.016, 0.014, (1.265, 1.1, 0.093), M['vert'], 'z', 24, Ts)
def fin_de_course(x, suffixe):
    yb, zf = 2.17, 0.12
    g = vide('porte_fdc_' + suffixe, (x, yb, zf), D)
    boite('boitier_fdc', 0.035, 0.05, 0.03, (x, yb + 0.025, zf), M['ambre'], g, bev=0.002)
    boite('tete_fdc', 0.03, 0.01, 0.026, (x, yb + 0.054, zf), M['noir2'], g, bev=0.0015)
    lv = vide('porte_levier_' + suffixe, (x, yb + 0.05, zf), g)
    cyl('axe_levier', 0.005, 0.014, (x, yb + 0.05, zf), M['inox'], 'z', 12, lv)
    boite('bras_levier', 0.004, 0.045, 0.004, (x, yb + 0.0725, zf), M['levier'], lv, bev=0.0008)
    cyl('galet_levier', 0.008, 0.01, (x, yb + 0.095, zf), M['noir'], 'z', 16, lv)
fin_de_course(-0.95, 'ferme')
fin_de_course(0.95, 'ouvert')
tf = vide('porte_feu_groupe', (1.0, 2.5, 0.0), D)
cyl('embase_feu', 0.04, 0.006, (1.0, 2.403, 0.0), M['noir'], 'y', 24, tf)
cyl('porte_feu', 0.035, 0.07, (1.0, 2.44, 0.0), M['feu'], 'y', 24, tf, r2=0.03)
cyl('calotte_feu', 0.032, 0.008, (1.0, 2.479, 0.0), M['noir'], 'y', 24, tf, r2=0.028)
# tapis d'accueil devant la porte
boite('paillasson', 1.7, 0.014, 0.7, (0, 0.007, 0.62), M['paillasson'], D, bev=0.004, seg=2)
boite('paillasson_bord', 1.74, 0.01, 0.74, (0, 0.005, 0.62), M['alu_noir'], D, bev=0.002)

# ================================================================== GONDOLE (rayonnage de magasin)
G = vide('gondole', (0, 0, 0))
GW, GH, GD = 1.2, 1.75, 0.5
for sx in (-1, 1): boite('flanc_gondole', 0.03, GH, GD, (sx * (GW / 2 - 0.015), GH / 2, 0), M['gond'], G, bev=0.003)
boite('fond_gondole', GW - 0.06, GH - 0.1, 0.02, (0, GH / 2 + 0.05, -GD / 2 + 0.01), M['gond_fond'], G, bev=0.0)
boite('socle_gondole', GW, 0.1, GD, (0, 0.05, 0), M['gond'], G, bev=0.004)
boite('tete_gondole', GW + 0.02, 0.22, 0.07, (0, GH + 0.11, 0), M['bandeau'], G, bev=0.004)
texte('texte_gondole', 'PROMO', 0.09, (0, GH + 0.11, 0.037), M['texte'], G)
rnd = random.Random(7)
coul = ['p_rouge', 'p_bleu', 'p_jaune', 'p_vert', 'p_blanc', 'p_orange']
lots = {c: [] for c in coul}
for y in (0.2, 0.58, 0.96, 1.34):
    boite('etagere', GW - 0.06, 0.02, GD - 0.02, (0, y, 0.0), M['etagere'], G, bev=0.002)
    boite('liseré_prix', GW - 0.06, 0.03, 0.004, (0, y + 0.002, GD / 2 - 0.008), M['p_jaune'], G, bev=0.0)
    for rang, zc in ((0, 0.1), (1, -0.1)):
        x = -GW / 2 + 0.05
        while x < GW / 2 - 0.1:
            w = rnd.uniform(0.06, 0.12); h = rnd.uniform(0.12, 0.30 if rang else 0.26); d = rnd.uniform(0.09, 0.15)
            c = coul[rnd.randrange(len(coul))]
            n = rnd.choice((1, 1, 2, 3))                                     # une pile de n boîtes identiques
            for k in range(n):
                if x + w > GW / 2 - 0.04: break
                lots[c].append((w, h, d, (x + w / 2, y + 0.01 + h / 2, zc), 0)); x += w + 0.004
            x += rnd.uniform(0.0, 0.02)
for c, items in lots.items():
    if items: jointes('produits_' + c, items, M[c], G)

for o in bpy.data.objects: o.select_set(False)
for o in coll.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'magasin.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_yup=True, export_materials='EXPORT', export_texcoords=False)
print('export ->', os.path.join(OUT, 'magasin.glb'))
