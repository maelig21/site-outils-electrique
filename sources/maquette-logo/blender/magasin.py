"""Scène « magasin » de la box 3D : tapis roulant (avec cellule en bout de tapis, butées, carton) et vantail vitré de porte automatique.
Cotes de la scène Three.js, en mètres. Réutilise les outils et les matériaux de atelier.py.

Nœuds exportés (la page les retrouve par leur nom) :
  tapis                origine = centre du tapis, au sol (longueur 0,80 m le long de x, largeur 0,24 m, dessus de la bande à y = 0,45)
    bande              dessus de la bande (cliquable : pose un article)
    rayure_0 … rayure_9   rayures de la bande (la page les fait défiler en x)
    butee_avant / butee_arriere
    tcellule_1 / tcellule_2   émetteur et récepteur de la cellule, à x = 0,32 (cliquables)
  carton               un article (0,10 × 0,07 × 0,10 m), origine = son centre ; la page le clone
  vantail_vitre        origine = pivot du vantail (comme « vantail » de atelier.glb) : cadre aluminium + vitre (matériau « vitre_magasin » remplacé par la page)

Usage : blender -b -P magasin.py -- <dossier de sortie>
"""
import os, sys

_dir = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_dir, 'atelier.py'), encoding='utf-8').read().split("t_table = vide('table'")[0]
exec(compile(_src, 'atelier.py (outils)', 'exec'))

M.update({
    'cadre_tapis': matiere('cadre_tapis', 0x6f7a82, 0.45, 0.5),
    'caoutchouc': matiere('bande_caoutchouc', 0x2a2d30, 0.9),
    'rayure': matiere('rayure_bande', 0xd8d8d4, 0.8),
    'rouleau': matiere('rouleau', 0x9aa3a8, 0.4, 0.6),
    'carton': matiere('carton', 0xb98a55, 0.9),
    'carton_clair': matiere('carton_ruban', 0xd7c39a, 0.8),
    'alu': matiere('aluminium_porte', 0xb8c0c6, 0.4, 0.5),
    'vitre': matiere('vitre_magasin', 0x9cc9f0, 0.1),
    'signal': matiere('bande_signalisation', 0xffffff, 0.5),
})

L, W, HB, XC = 0.8, 0.24, 0.45, 0.32
T = vide('tapis', (0, 0, 0))
for i, (x, z) in enumerate([(-L / 2 + 0.05, -W / 2), (L / 2 - 0.05, -W / 2), (-L / 2 + 0.05, W / 2), (L / 2 - 0.05, W / 2)]):
    boite('pied_%d' % i, 0.03, HB - 0.03, 0.03, (x, (HB - 0.03) / 2, z), M['acier'], T)
for s, z in (('g', -(W / 2 + 0.01)), ('d', W / 2 + 0.01)):
    boite('longeron_' + s, L + 0.04, 0.05, 0.02, (0, HB - 0.045, z), M['cadre_tapis'], T)
boite('bande', L, 0.012, W, (0, HB - 0.006, 0), M['caoutchouc'], T)
for s, x in (('av', L / 2), ('ar', -L / 2)):
    cyl('rouleau_' + s, 0.03, W, (x, HB - 0.03, 0), M['rouleau'], axe='z', parent=T)
for k in range(10):
    boite('rayure_%d' % k, 0.012, 0.0015, W - 0.012, (-L / 2 + k * L / 10, HB + 0.0008, 0), M['rayure'], T)
boite('butee_avant', 0.02, 0.09, W + 0.04, (L / 2 + 0.03, HB + 0.02, 0), M['came'], T)
boite('butee_arriere', 0.02, 0.05, W, (-L / 2 - 0.02, HB + 0.005, 0), M['cadre_tapis'], T)
for n, z in ((1, -(W / 2 + 0.03)), (2, W / 2 + 0.03)):
    c = vide('tcellule_%d' % n, (XC, HB + 0.04, z), T)
    boite('tcellule_%d_corps' % n, 0.03, 0.05, 0.03, (XC, HB + 0.04, z), M['noir2'], c)
    boite('tcellule_%d_lentille' % n, 0.012, 0.012, 0.004, (XC, HB + 0.04, z + (0.017 if n == 1 else -0.017)), M['lentille'], c)

C = vide('carton', (0, 0, 0))
boite('carton_corps', 0.1, 0.07, 0.1, (0, 0, 0), M['carton'], C, bev=0.002)
boite('carton_ruban', 0.102, 0.071, 0.02, (0, 0, 0), M['carton_clair'], C)

V = vide('vantail_vitre', (0, 0, 0))
boite('vitre_bas', 0.55, 0.025, 0.02, (0.275, 0.0125, 0), M['alu'], V)
boite('vitre_haut', 0.55, 0.025, 0.02, (0.275, 0.33, 0), M['alu'], V)
boite('vitre_gauche', 0.025, 0.32, 0.02, (0.0125, 0.17, 0), M['alu'], V)
boite('vitre_droite', 0.025, 0.32, 0.02, (0.5375, 0.17, 0), M['alu'], V)
boite('vitre', 0.5, 0.31, 0.006, (0.275, 0.17, 0), M['vitre'], V)
boite('vitre_signal', 0.5, 0.03, 0.007, (0.275, 0.17, 0.0005), M['signal'], V)

for o in bpy.data.objects: o.select_set(False)
for o in coll.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'magasin.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_yup=True, export_materials='EXPORT', export_texcoords=False)
print('export ->', os.path.join(OUT, 'magasin.glb'))
