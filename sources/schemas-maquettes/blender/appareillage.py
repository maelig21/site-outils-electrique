"""Appareillage électrique pour la vue 3D de « Schémas de maquettes » (unité : 1 unité = 1 cm).

Chaque appareil est un objet unique dont l'origine est au centre de sa face arrière ; il se pose sur le mur, face avant vers +Z (scène three.js).
Repère de la scène : x droite, y haut, z vers l'observateur. Blender est en Z-haut / face avant vers -Y : on passe par p(x, y, z) -> (x, -z, y).
Usage : blender -b -P appareillage.py -- <dossier de sortie>
"""
import bpy, math, sys, os

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def p(x, y, z): return (x, -z, y)

def matiere(nom, couleur, rug=0.5, metal=0.0, emis=None, force=0.0):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*couleur, 1)
    b.inputs['Roughness'].default_value = rug
    b.inputs['Metallic'].default_value = metal
    if emis:
        b.inputs['Emission Color'].default_value = (*emis, 1); b.inputs['Emission Strength'].default_value = force
    return m

BLANC = matiere('plastique_blanc', (0.90, 0.90, 0.87), 0.4)
GRIS = matiere('plastique_gris', (0.55, 0.57, 0.58), 0.45)
CLAIR = matiere('gris_clair', (0.78, 0.80, 0.82), 0.45)
NOIR = matiere('noir', (0.03, 0.03, 0.035), 0.6)
VERRE = matiere('verre', (0.55, 0.75, 0.85), 0.15, emis=(0.55, 0.8, 0.95), force=0.4)
LAMPE = matiere('lampe', (1.0, 0.97, 0.85), 0.3, emis=(1.0, 0.95, 0.75), force=0.8)
INOX = matiere('vis', (0.8, 0.8, 0.78), 0.3, metal=1.0)

coll = bpy.data.collections.new('appareillage'); scene.collection.children.link(coll)

def poser(o, mat, bev=0.0):
    if bev:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bev; md.segments = 2; md.limit_method = 'ANGLE'
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='bev')
    o.data.materials.append(mat)
    for poly in o.data.polygons: poly.use_smooth = True
    for c in o.users_collection: c.objects.unlink(o)
    coll.objects.link(o)
    return o

def boite(w, h, d, ctr, mat, bev=0.0):
    """Boîte w (x) × h (y) × d (z), centrée en ctr = (x, y, z) de la scène."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=p(*ctr))
    o = bpy.context.active_object; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return poser(o, mat, bev)

def cyl(r, long, ctr, mat, seg=28):
    """Cylindre d'axe z de la scène."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=long, location=p(*ctr), rotation=(math.pi / 2, 0, 0))
    return poser(bpy.context.active_object, mat)

def dome(r, ctr, mat, ez=1.0, seg=28):
    """Demi-sphère (côté +z de la scène) de rayon r, écrasée selon z par ez."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=14, radius=r, location=p(*ctr))
    o = bpy.context.active_object; o.scale = (1, ez, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(ctr[0], -ctr[2], ctr[1]), plane_no=(0, 1, 0), clear_inner=True, clear_outer=False)
    bm.to_mesh(o.data); bm.free()
    return poser(o, mat)

def assembler(nom, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.active_object; o.name = nom
    # origine au centre de la face arrière : (0, 0, 0)
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return o

# ------------------------------------------------------------------ appareils (face arrière en z = 0, face avant vers +z)
def d_prise():
    return assembler('d_prise', [boite(8, 8, .8, (0, 0, .4), BLANC, .15), cyl(2.7, .5, (0, 0, 1.05), CLAIR), cyl(2.2, .3, (0, 0, 1.3), BLANC),
        cyl(.42, .4, (-1.1, 0, 1.45), NOIR, 12), cyl(.42, .4, (1.1, 0, 1.45), NOIR, 12), boite(.5, .35, .3, (0, 1.85, 1.45), NOIR)])

def d_inter():
    return assembler('d_inter', [boite(8, 8, .8, (0, 0, .4), BLANC, .15), boite(3.2, 5.2, .5, (0, 0, 1.0), CLAIR, .2), boite(2.8, 2.4, .35, (0, .9, 1.35), BLANC, .15)])

def d_bp():
    return assembler('d_bp', [boite(8, 8, .8, (0, 0, .4), BLANC, .15), cyl(2.3, .45, (0, 0, 1.0), CLAIR), cyl(1.6, .6, (0, 0, 1.35), GRIS)])

def d_rj():
    return assembler('d_rj', [boite(8, 8, .8, (0, 0, .4), BLANC, .15), boite(3.4, 2.8, .6, (0, 0, 1.0), CLAIR, .1), boite(2.4, 1.6, .4, (0, -.1, 1.3), NOIR)])

def d_dcl():
    return assembler('d_dcl', [cyl(3.5, .5, (0, 0, .25), BLANC), dome(3.0, (0, 0, .5), LAMPE, 0.55)])

def d_det():
    return assembler('d_det', [cyl(3.8, .6, (0, 0, .3), BLANC), dome(3.4, (0, 0, .6), BLANC, 0.7), dome(2.0, (0, -.6, 1.0), VERRE, 0.5)])

def d_bd():
    return assembler('d_bd', [boite(8, 8, 3.6, (0, 0, 1.8), BLANC, .25), boite(7.2, 7.2, .4, (0, 0, 3.7), CLAIR, .1)] +
        [cyl(.35, .3, (x, y, 3.95), INOX, 10) for x in (-3.1, 3.1) for y in (-3.1, 3.1)])

def d_modul():
    return assembler('d_modul', [boite(6, 9, 5.5, (0, 0, 2.75), GRIS, .2), boite(5.2, 6.2, .4, (0, .4, 5.65), BLANC, .1), boite(1.6, 1.0, .5, (0, -3.2, 5.7), NOIR, .1)])

def d_boite():
    return assembler('d_boite', [boite(10, 8, 4.5, (0, 0, 2.25), BLANC, .3), boite(8.6, 6.4, .35, (0, 0, 4.6), CLAIR, .1)])

def d_boitier():
    """Boîtier de saillie sous un appareil posé en apparent."""
    return assembler('d_boitier', [boite(8.6, 8.6, 3.2, (0, 0, 1.6), BLANC, .3)])

def d_tableau():
    parts = [boite(24, 30, 11, (0, 0, 5.5), CLAIR, .4), boite(22.4, 28.4, .8, (0, 0, 11.3), BLANC, .25), boite(18, 22, .4, (0, 1.5, 11.8), VERRE, .2), boite(.9, 4, 1.2, (10.2, 0, 12.0), GRIS, .2)]
    for k in range(3): parts.append(boite(16, 1.2, .5, (0, 8 - k * 7.2, 12.1), NOIR, .1))
    return assembler('d_tableau', parts)

for f in (d_prise, d_inter, d_bp, d_rj, d_dcl, d_det, d_bd, d_modul, d_boite, d_boitier, d_tableau): f()

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'appareillage.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
print('OK', os.path.join(OUT, 'appareillage.glb'))
