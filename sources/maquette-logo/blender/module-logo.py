"""Module LOGO! 230RCE - maquette 3D pour le site (cotes de la scène Three.js, en mètres).

Repère de la scène : x droite, y haut, z vers l'observateur, origine au centre de la face arrière.
Blender est en Z-haut / face avant vers -Y : on passe par p(x, y, z) -> (x, -z, y).
Usage : blender -b -P logo_module.py -- <dossier de sortie>
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def p(x, y, z): return (x, -z, y)

# ------------------------------------------------------------------ matériaux
def matiere(nom, couleur, rug=0.5, metal=0.0, emis=None, emis_force=0.0, coat=0.0):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*couleur, 1)
    b.inputs['Roughness'].default_value = rug
    b.inputs['Metallic'].default_value = metal
    if coat: b.inputs['Coat Weight'].default_value = coat
    if emis:
        b.inputs['Emission Color'].default_value = (*emis, 1)
        b.inputs['Emission Strength'].default_value = emis_force
    return m

M_CORPS   = matiere('plastique_corps', (0.60, 0.62, 0.62), 0.42, coat=0.15)
M_BORNIER = matiere('plastique_bornier', (0.36, 0.39, 0.41), 0.5)
M_CADRE   = matiere('cadre_ecran', (0.025, 0.03, 0.035), 0.12, coat=0.6)
M_TOUCHE  = matiere('touches', (0.55, 0.58, 0.60), 0.38)
M_VIS     = matiere('vis_inox', (0.80, 0.80, 0.78), 0.28, metal=1.0)
M_FENTE   = matiere('fente', (0.05, 0.05, 0.05), 0.6)
M_TEXTE   = matiere('impression', (0.06, 0.07, 0.08), 0.55)
M_LCD     = matiere('ecran_lcd', (0.62, 0.80, 0.85), 0.2, emis=(0.55, 0.85, 0.95), emis_force=1.0)

coll_export = bpy.data.collections.new('module'); scene.collection.children.link(coll_export)
coll_rendu  = bpy.data.collections.new('rendu_seul'); scene.collection.children.link(coll_rendu)

def lisser(o):
    for poly in o.data.polygons: poly.use_smooth = True

def boite(nom, w, h, d, ctr, mat, bev=0.0012, seg=2, coll=None):
    """Boîte w (x) × h (y haut) × d (z avant), centrée en ctr = (x, y, z) de la scène."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=p(*ctr))
    o = bpy.context.active_object; o.name = nom
    o.scale = (w, d, h); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bev:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bev; md.segments = seg; md.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='bev')
    o.data.materials.append(mat); lisser(o)
    for c in o.users_collection: c.objects.unlink(o)
    (coll or coll_export).objects.link(o)
    return o

def cyl(nom, r, long, ctr, mat, seg=16, coll=None):
    """Cylindre d'axe z (scène), de longueur `long` centré en ctr."""
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=long, vertices=seg, location=p(*ctr), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.name = nom
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(mat); lisser(o)
    for c in o.users_collection: c.objects.unlink(o)
    (coll or coll_export).objects.link(o)
    return o

def texte(nom, s, taille, pos, mat, ext=0.0004, align='LEFT', coll=None, gras=False):
    cv = bpy.data.curves.new(nom, 'FONT'); cv.body = s; cv.size = taille; cv.extrude = ext
    cv.align_x = align; cv.align_y = 'CENTER'; cv.resolution_u = 3; cv.bevel_resolution = 0
    o = bpy.data.objects.new(nom, cv); o.location = p(*pos); o.rotation_euler = (math.pi / 2, 0, 0)
    (coll or coll_export).objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.data.materials.append(mat); o.select_set(False)
    return o

# ------------------------------------------------------------------ boîtier (mêmes cotes que la scène)
Z_AV = 0.045                       # face avant du corps
boite('corps', 0.072, 0.090, 0.045, (0, 0, 0.0225), M_CORPS, bev=0.0018)
boite('face_avant', 0.072, 0.052, 0.014, (0, 0, 0.052), M_CORPS, bev=0.0016)
Z_FACE = 0.059                     # face avant du bloc central

# patte de fixation sur rail DIN (arrière, en bas)
boite('clip_din', 0.030, 0.010, 0.005, (0, -0.040, 0.0025), M_BORNIER, bev=0.0006, seg=2)

# ------------------------------------------------------------------ écran
EC = (-0.012, 0.006)
boite('cadre_ecran', 0.043, 0.029, 0.0012, (EC[0], EC[1], Z_FACE + 0.0004), M_CADRE, bev=0.0008, seg=3)
# plan de l'écran : l'appli y pose sa texture dynamique (UV 0-1 complets)
bpy.ops.mesh.primitive_plane_add(size=1, location=p(EC[0], EC[1], Z_FACE + 0.00105), rotation=(math.pi / 2, 0, 0))
ecran = bpy.context.active_object; ecran.name = 'ecran'; ecran.scale = (0.039, 0.0245, 1)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); ecran.data.materials.append(M_LCD)
for c in list(ecran.users_collection): c.objects.unlink(ecran)
coll_export.objects.link(ecran)
# la face du plan regarde vers l'avant : on la retourne si besoin
if ecran.data.polygons[0].normal.y > 0:
    bpy.context.view_layer.objects.active = ecran
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode='OBJECT')

# texte de démonstration (rendu seulement, n'est pas exporté : l'appli dessine le vrai contenu)
for i, l in enumerate(['Je 23:30', '', 'I:12345678', 'Q:1234']):
    if l: texte('demo%d' % i, l, 0.0042, (EC[0] - 0.0185, EC[1] + 0.0085 - i * 0.0057, Z_FACE + 0.0012), M_FENTE, ext=0.0001, coll=coll_rendu)

# ------------------------------------------------------------------ touches (croix + OK + ESC)
CX, CY = 0.0235, 0.009
def touche(nom, x, y, w=0.0058, h=0.0058, h_mm=0.0028):
    return boite(nom, w, h, h_mm, (x, y, Z_FACE + h_mm / 2 - 0.0002), M_TOUCHE, bev=0.0010, seg=3)

touche('touche_haut', CX, CY + 0.0072); touche('touche_bas', CX, CY - 0.0072)
touche('touche_gauche', CX - 0.0072, CY); touche('touche_droite', CX + 0.0072, CY)
touche('touche_ok', CX, CY, 0.0058, 0.0058, 0.0030)
touche('touche_esc', CX, CY - 0.0185, 0.0170, 0.0052, 0.0026)

def triangle(nom, cx, cy, ang):
    me = bpy.data.meshes.new(nom); o = bpy.data.objects.new(nom, me)
    s = 0.0014; pts = [(0, s * 1.2), (-s, -s * 0.8), (s, -s * 0.8)]
    c, sn = math.cos(ang), math.sin(ang)
    v = [p(cx + x * c - y * sn, cy + x * sn + y * c, Z_FACE + 0.0030) for x, y in pts]
    bm = bmesh.new(); vs = [bm.verts.new(a) for a in v]; bm.faces.new(vs[::-1]); bm.to_mesh(me); bm.free()
    o.data.materials.append(M_TEXTE); coll_export.objects.link(o)
for nom, dx, dy, a in [('fl_haut', 0, 0.0072, 0), ('fl_bas', 0, -0.0072, math.pi), ('fl_g', -0.0072, 0, math.pi / 2), ('fl_d', 0.0072, 0, -math.pi / 2)]:
    triangle(nom, CX + dx, CY + dy, a)
texte('txt_ok', 'OK', 0.0020, (CX, CY, Z_FACE + 0.0031), M_TEXTE, ext=0.0, align='CENTER')
texte('txt_esc', 'ESC', 0.0021, (CX, CY - 0.0185, Z_FACE + 0.0028), M_TEXTE, ext=0.0, align='CENTER')

# ------------------------------------------------------------------ marquage
texte('logo', 'LOGO!', 0.0100, (-0.0330, -0.0165, Z_FACE + 0.0002), M_TEXTE, ext=0.0)
texte('logo_sous', 'Logic Module', 0.0021, (-0.0330, -0.0225, Z_FACE + 0.0002), M_TEXTE, ext=0.0)

# ------------------------------------------------------------------ borniers à vis (4 en haut, 4 en bas)
def bornier(k, haut):
    x = -0.027 + k * 0.018; y = 0.037 if haut else -0.037
    boite('bornier%s%d' % ('_h' if haut else '_b', k), 0.0135, 0.0105, 0.0030, (x, y, Z_AV + 0.0015), M_BORNIER, bev=0.0008, seg=2)
    boite('entree%s%d' % ('_h' if haut else '_b', k), 0.0080, 0.0012, 0.0016, (x, y + (0.0055 if haut else -0.0055), Z_AV + 0.0016), M_FENTE, bev=0.0002, seg=1)
    cyl('vis%s%d' % ('_h' if haut else '_b', k), 0.0031, 0.0020, (x, y, Z_AV + 0.0034), M_VIS, seg=16)
    a = math.radians(30 if (k + haut) % 2 else -20)
    for i, r in enumerate((0, math.pi / 2)):
        # fente en croix : l'axe de la vis (z de la scène) est l'axe Y de Blender
        f = boite('fente%s%d_%d' % ('_h' if haut else '_b', k, i), 0.0052, 0.00024, 0.0006, (x, y, Z_AV + 0.00445), M_FENTE, bev=0)
        f.rotation_euler = (0, a + r, 0)
for k in range(4): bornier(k, True); bornier(k, False)

# ------------------------------------------------------------------ export glTF (sans le texte de démo)
for o in coll_rendu.objects: o.hide_viewport = True
for o in coll_export.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'logo-module.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_yup=True, export_materials='EXPORT', export_texcoords=False)
for o in coll_rendu.objects: o.hide_viewport = False
bpy.ops.object.select_all(action='DESELECT')

if os.environ.get('SANS_RENDU'): print('export seul'); sys.exit(0)
# ------------------------------------------------------------------ scène de rendu
bpy.ops.mesh.primitive_plane_add(size=40, location=p(0, -0.0455, 0.0))
sol = bpy.context.active_object; sol.name = 'sol_rendu'
sol.data.materials.append(matiere('sol', (0.55, 0.56, 0.58), 0.7))

def lampe(nom, pos, taille, energie, couleur=(1, 1, 1)):
    l = bpy.data.lights.new(nom, 'AREA'); l.energy = energie; l.size = taille; l.color = couleur
    o = bpy.data.objects.new(nom, l); scene.collection.objects.link(o); o.location = p(*pos)
    d = Vector(p(0, 0, 0.03)) - o.location; o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
lampe('cle', (-0.25, 0.28, 0.42), 0.35, 11)
lampe('remplissage', (0.30, 0.05, 0.38), 0.45, 3.5, (0.9, 0.95, 1.0))
lampe('contre', (0.05, 0.30, -0.15), 0.3, 4)

w = scene.world = bpy.data.worlds.new('monde'); w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.57, 0.6, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.22

scene.render.engine = 'CYCLES'; scene.cycles.samples = 96; scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
scene.render.resolution_x = 1280; scene.render.resolution_y = 1000
try: scene.view_settings.view_transform = 'AgX'
except TypeError: pass

cam_data = bpy.data.cameras.new('cam'); cam_data.lens = 70
cam = bpy.data.objects.new('cam', cam_data); scene.collection.objects.link(cam); scene.camera = cam
cible = Vector(p(0, 0.002, 0.03))
def rendre(nom, pos):
    cam.location = Vector(p(*pos)); cam.rotation_euler = (cible - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, nom); bpy.ops.render.render(write_still=True)
rendre('rendu_3_4.png', (-0.19, 0.12, 0.30))
rendre('rendu_face.png', (0.0, 0.07, 0.50))
print('OK ->', OUT)
