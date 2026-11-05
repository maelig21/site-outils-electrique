# ================================================================== PORTAILS DE MAISON (coulissant et battant)
# Inclus par magasin.py (exec) : mêmes outils, mêmes matériaux.
M.update({
    'pierre': matiere('pierre_claire', 0xc9c3b6, 0.9),
    'pierre_f': matiere('pierre_chapeau', 0x8e887c, 0.85),
    'fer_noir': matiere('fer_forge_noir', 0x2b2f33, 0.45, 0.6),
    'gravier': matiere('allee_gravier', 0xd8cfba, 0.95),
    'portail_vert': matiere('portail_vert_sapin', 0x2e6b4f, 0.45, 0.35),
    'hazard': matiere('butee_noire', 0x1b1d1f, 0.6),
    'boite_lettres': matiere('boite_lettres', 0xc4382e, 0.5),
    'haie': matiere('haie_verte', 0x3f8a4a, 0.9),
})


def pilier(nom, x, parent):
    boite(nom, 0.2, 1.65, 0.2, (x, 0.825, 0), M['pierre'], parent, bev=0.004)
    boite(nom + '_socle', 0.24, 0.12, 0.24, (x, 0.06, 0), M['pierre_f'], parent, bev=0.004)
    boite(nom + '_chapeau', 0.27, 0.06, 0.27, (x, 1.68, 0), M['pierre_f'], parent, bev=0.005)
    boite(nom + '_dessus', 0.2, 0.04, 0.2, (x, 1.73, 0), M['pierre'], parent, bev=0.004)


# ---- portail coulissant de maison : pilier gauche en x = 0, pilier droit en x = 1.75 ; vantail de 1,55 m qui coulisse vers la droite sur 1,7 m
G = vide('portail_maison', (0, 0, 0))
boite('allee', 2.4, 0.01, 1.8, (1.2, 0.005, 1.0), M['gravier'], G, bev=0.002)
pilier('pilier_g', 0.0, G)
pilier('pilier_d', 1.75, G)
boite('muret', 0.8, 0.7, 0.17, (-0.5, 0.35, 0), M['pierre'], G, bev=0.004)
boite('muret_chaperon', 0.86, 0.05, 0.22, (-0.5, 0.725, 0), M['pierre_f'], G, bev=0.004)
boite('boite_lettres', 0.22, 0.16, 0.09, (-0.5, 1.0, 0.09), M['boite_lettres'], G, bev=0.004)
for k in range(4):
    boite('poteau_cloture', 0.05, 1.05, 0.05, (1.95 + k * 0.55, 0.525, -0.06), M['fer_noir'], G, bev=0.002)
for y in (0.3, 0.9):
    boite('lisse_cloture', 1.75, 0.035, 0.03, (2.8, y, -0.06), M['fer_noir'], G, bev=0.001)
jointes('barreaux_cloture', [(0.014, 0.95, 0.014, (1.9 + k * 0.1, 0.55, -0.06), 0) for k in range(16)], M['fer_noir'], G)
boite('rail_sol', 3.7, 0.02, 0.04, (1.75, 0.01, 0.07), M['rail'], G, bev=0.002)
# vantail (coordonnées absolues, fermé : de x = 0,1 à 1,65)
V = vide('maison_vantail', (0.1, 0.2, 0.07), G)
boite('traverse_basse', 1.55, 0.05, 0.04, (0.875, 0.225, 0.07), M['portail_vert'], V, bev=0.003)
boite('traverse_haute', 1.55, 0.05, 0.04, (0.875, 1.25, 0.07), M['portail_vert'], V, bev=0.003)
for x in (0.125, 1.625):
    boite('montant', 0.05, 1.08, 0.04, (x, 0.74, 0.07), M['portail_vert'], V, bev=0.003)
jointes('barreaux', [(0.016, 1.0, 0.016, (0.2 + k * 0.1, 0.74, 0.07), 0) for k in range(15)], M['portail_vert'], V)
jointes('pointes', [(0.03, 0.04, 0.03, (0.2 + k * 0.1, 1.29, 0.07), 0) for k in range(15)], M['portail_vert'], V)
boite('diagonale', 1.75, 0.03, 0.02, (0.875, 0.74, 0.07), M['portail_vert'], V, bev=0.001, rz=math.atan2(0.95, 1.5))
for x in (0.3, 1.45):
    cyl('galet', 0.03, 0.03, (x, 0.17, 0.07), M['galet'], 'z', 20, V)
    boite('chape_galet', 0.07, 0.07, 0.06, (x, 0.2, 0.07), M['poteau'], V, bev=0.002)
boite('came', 0.05, 0.03, 0.03, (0.14, 0.18, 0.045), M['came'], V, bev=0.002)
jointes('cremaillere', [(0.012, 0.01, 0.01, (0.3 + k * 0.03, 0.195, 0.045), 0) for k in range(40)], M['acier'], V)
# armoire moteur derrière le pilier droit
boite('armoire', 0.34, 0.55, 0.26, (1.95, 0.275, -0.22), M['mot_blanc'], G, bev=0.01, seg=2)
boite('armoire_capot', 0.37, 0.05, 0.29, (1.95, 0.575, -0.22), M['mot_gris'], G, bev=0.01, seg=2)


def fdc_maison(x, nom):
    g = vide('maison_fdc_' + nom, (x, 0, -0.035), G)
    boite('boitier_fdc', 0.06, 0.09, 0.05, (x, 0.045, -0.035), M['ambre'], g, bev=0.004)
    boite('tete_fdc', 0.05, 0.015, 0.045, (x, 0.098, -0.035), M['noir2'], g, bev=0.002)
    lv = vide('maison_levier_' + nom, (x, 0.09, -0.035), g)
    cyl('axe_levier', 0.008, 0.02, (x, 0.09, -0.035), M['inox'], 'z', 12, lv)
    boite('bras_levier', 0.006, 0.08, 0.006, (x, 0.13, -0.035), M['levier'], lv, bev=0.001)
    cyl('galet_levier', 0.013, 0.015, (x, 0.175, -0.035), M['noir'], 'z', 16, lv)


fdc_maison(0.3, 'ferme')
fdc_maison(3.3, 'ouvert')
# cellules photoélectriques sur les faces intérieures des piliers
for i, (x, s) in enumerate(((0.1, 1), (1.65, -1))):
    c = vide('maison_cellule_%d' % (i + 1), (x + s * 0.02, 0.3, 0.0), G)
    boite('boitier_cellule', 0.04, 0.08, 0.05, (x + s * 0.02, 0.3, 0.0), M['noir2'], c, bev=0.003)
    cyl('lentille', 0.015, 0.004, (x + s * 0.042, 0.3, 0.0), M['lentille'], 'x', 24, c)
    cyl('bague_lentille', 0.019, 0.003, (x + s * 0.04, 0.3, 0.0), M['inox'], 'x', 24, c)
# bouton d'ouverture sur la face avant du pilier gauche
S4 = vide('maison_s4', (0, 1.05, 0.1), G)
boite('boitier_s4', 0.09, 0.11, 0.03, (0, 1.05, 0.115), M['mot_gris'], S4, bev=0.004)
cyl('collerette_s4', 0.026, 0.004, (0, 1.05, 0.132), M['inox'], 'z', 24, S4)
T4 = vide('maison_s4_tete', (0, 1.05, 0.118), S4)
cyl('tete_s4', 0.019, 0.014, (0, 1.05, 0.125), M['vert'], 'z', 24, T4)
# feu orange sur le pilier gauche
tf = vide('maison_feu_groupe', (0, 1.78, 0), G)
cyl('embase_feu', 0.07, 0.01, (0, 1.755, 0), M['noir'], 'y', 24, tf)
cyl('maison_feu', 0.06, 0.12, (0, 1.82, 0), M['feu'], 'y', 24, tf, r2=0.05)
cyl('calotte_feu', 0.055, 0.012, (0, 1.886, 0), M['noir'], 'y', 24, tf, r2=0.045)

# ---- portail battant à deux vantaux (ils s'ouvrent vers l'observateur) : piliers en x = ± 1,55 ;
# le vantail 1 (à gauche) porte la butée qui recouvre le bord du vantail 2
B = vide('portail_battant', (0, 0, 0))
boite('allee', 3.6, 0.01, 2.2, (0, 0.005, 1.1), M['gravier'], B, bev=0.002)
pilier('pilier_g', -1.55, B)
pilier('pilier_d', 1.55, B)
for sx in (-1, 1):
    boite('muret', 1.0, 0.7, 0.17, (sx * 2.25, 0.35, 0), M['pierre'], B, bev=0.004)
    boite('muret_chaperon', 1.06, 0.05, 0.22, (sx * 2.25, 0.725, 0), M['pierre_f'], B, bev=0.004)
boite('seuil_rail', 2.8, 0.012, 0.05, (0, 0.006, 0.0), M['rail'], B, bev=0.002)


def vantail(nom, x_char, sens, z, largeur):
    """Vantail de 1,3 m de haut : x_char = charnière, sens = +1 vers la droite ; géométrie en cotes absolues, la page tourne le nœud autour de la charnière."""
    t = vide(nom, (x_char, 0, 0), B)
    xc = x_char + sens * largeur / 2
    boite('traverse_basse', largeur, 0.06, 0.04, (xc, 0.2, z), M['fer_noir'], t, bev=0.003)
    boite('traverse_haute', largeur, 0.06, 0.04, (xc, 1.4, z), M['fer_noir'], t, bev=0.003)
    boite('montant_charniere', 0.06, 1.26, 0.045, (x_char + sens * 0.03, 0.8, z), M['fer_noir'], t, bev=0.003)
    boite('montant_libre', 0.05, 1.26, 0.045, (x_char + sens * (largeur - 0.025), 0.8, z), M['fer_noir'], t, bev=0.003)
    n = int((largeur - 0.15) / 0.11)
    jointes('barreaux', [(0.016, 1.2, 0.016, (x_char + sens * (0.1 + k * (largeur - 0.2) / n), 0.8, z), 0) for k in range(n + 1)], M['fer_noir'], t)
    jointes('pointes', [(0.032, 0.05, 0.032, (x_char + sens * (0.1 + k * (largeur - 0.2) / n), 1.45, z), 0) for k in range(n + 1)], M['fer_noir'], t)
    boite('enroulement', largeur - 0.2, 0.02, 0.02, (xc, 1.1, z), M['fer_noir'], t, bev=0.001)
    cyl('roulette', 0.04, 0.03, (x_char + sens * (largeur - 0.1), 0.1, z), M['galet'], 'z', 16, t)
    return t


v1 = vantail('batt_v1', -1.42, 1, 0.035, 1.5)
v2 = vantail('batt_v2', 1.42, -1, -0.015, 1.42)
# butée du vantail 1 : barre jaune et noire côté libre, elle recouvre le bord du vantail 2
boite('butee', 0.08, 1.3, 0.06, (0.075, 0.8, 0.038), M['came'], v1, bev=0.003)
for k in range(8):
    boite('butee_rayure', 0.082, 0.07, 0.062, (0.075, 0.2 + k * 0.17, 0.038), M['hazard'], v1, bev=0.0)
boite('verin_g', 0.12, 0.3, 0.12, (-1.45, 0.6, -0.22), M['mot_blanc'], B, bev=0.01, seg=2)
boite('verin_d', 0.12, 0.3, 0.12, (1.45, 0.6, -0.22), M['mot_blanc'], B, bev=0.01, seg=2)
tf = vide('battant_feu_groupe', (-1.55, 1.78, 0), B)
cyl('embase_feu', 0.07, 0.01, (-1.55, 1.755, 0), M['noir'], 'y', 24, tf)
cyl('battant_feu', 0.06, 0.12, (-1.55, 1.82, 0), M['feu'], 'y', 24, tf, r2=0.05)
cyl('calotte_feu', 0.055, 0.012, (-1.55, 1.886, 0), M['noir'], 'y', 24, tf, r2=0.045)
