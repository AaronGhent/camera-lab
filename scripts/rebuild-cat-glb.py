"""Rebuild public/cat/cat.glb from the Blender source.

The glTF exporter cannot carry Blender particle hair, and the eye material in
the source relies on Generated texture coordinates that glTF cannot preserve.
This script converts both hair systems to skinned strand geometry, bakes an eye
texture with explicit UVs, and exports the existing rig and walk/run actions.

Run from the repository root:

    blender --background assets-src/cat/cat.blend --python scripts/rebuild-cat-glb.py

This script writes an uncompressed GLB. The committed public/cat/cat.glb is that
file after the four commands below, which use @gltf-transform/cli 4.5.1 through
pnpm dlx, so nothing is added to package.json. Copy the Blender output to
uncompressed.glb and run them from a scratch directory:

    pnpm dlx @gltf-transform/cli@4.5.1 webp uncompressed.glb 1.glb --pattern cat-skin-padded --near-lossless true --quality 60 --effort 100
    pnpm dlx @gltf-transform/cli@4.5.1 webp 1.glb 2.glb --pattern cat-eye --near-lossless true --quality 80 --effort 100
    pnpm dlx @gltf-transform/cli@4.5.1 webp 2.glb 3.glb --pattern cat-fur-normal --near-lossless true --quality 80 --effort 100
    pnpm dlx @gltf-transform/cli@4.5.1 meshopt 3.glb cat.glb --quantization-volume scene --quantize-position 16

Then copy cat.glb to public/cat/cat.glb. The three webp commands each convert one
texture. The skin colour map is near-lossless at quality 60, and the eye map and
the fur normal map are near-lossless at quality 80. Plain lossy WebP at quality
90 softened the fur grain in close-ups. The meshopt command applies
EXT_meshopt_compression and KHR_mesh_quantization. Two options matter. The scene
quantization volume keeps the four meshes on one shared skin, where the default
gives each mesh its own copy. The 16 bit positions keep the whisker tips, which
the default 14 bits shortened.

Use only these commands. The CLI's optimize, simplify, weld, join, flatten and
prune commands change the node, mesh or vertex structure that the walk and run
clips and the rest of the demo rely on, and the result was not checked against
them.

The compressed file needs the meshopt decoder at runtime. The demo loads it from
public/vendor/meshopt_decoder.js, see CatModelAsset.load in
src/engine/player/babylonjs/CatModel.ts.
"""

from pathlib import Path

import bpy
import json
import math
import random
import struct
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO_ROOT = Path(__file__).resolve().parents[1]
OUT_GLB = REPO_ROOT / "public" / "cat" / "cat.glb"
TEXTURE_PAD_PASSES = 48
BODY_FUR_CHILDREN = 3
FUR_SIDES = 3
FUR_BASE_RADIUS = 0.007
FUR_TIP_RADIUS = 0.0012
WHISKER_SIDES = 3
BODY_FUR_LENGTH_SCALE = 0.18
WHISKER_LENGTH_SCALE = 1.0
WHISKER_BASE_RADIUS = 0.004
WHISKER_TIP_RADIUS = 0.0006

scene = bpy.context.scene
body = bpy.data.objects["Cat"]
armature = bpy.data.objects["Armature"]

random.seed(7)
np.random.seed(7)


def srgb_to_linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def sample_texture(image, uv):
    width, height = image.size
    x = int((uv[0] % 1.0) * width)
    y = int((uv[1] % 1.0) * height)
    x = min(width - 1, max(0, x))
    y = min(height - 1, max(0, y))
    index = (y * width + x) * 4
    pixels = image.pixels
    return tuple(
        srgb_to_linear(min(1.0, max(0.0, pixels[index + channel])))
        for channel in range(3)
    )


def build_eye_texture():
    source = bpy.data.images["11967-diffuse.jpg.001"]
    src_w, src_h = source.size
    source_pixels = np.array(source.pixels[:], dtype=np.float32).reshape(
        src_h, src_w, 4
    )

    size = 1024
    center = np.array([size / 2.0, size / 2.0])
    coords = np.mgrid[0:size, 0:size].astype(np.float32)
    x = coords[1] - center[0]
    y = coords[0] - center[1]
    radius = np.sqrt(x * x + y * y) / size

    sclera = np.empty((size, size, 4), dtype=np.float32)
    sclera[..., 0] = 0.80
    sclera[..., 1] = 0.77
    sclera[..., 2] = 0.70
    sclera[..., 3] = 1.0
    shade = np.clip(1.0 - 0.16 * radius * 2.2, 0.7, 1.0)
    sclera[..., 0] *= shade
    sclera[..., 1] *= shade
    sclera[..., 2] *= shade

    iris_radius = 0.232
    iris_mask = radius <= iris_radius
    source_radius = 0.46
    source_center = np.array([src_w / 2.0, src_h / 2.0])
    source_x = np.clip(
        np.round(source_center[0] + x / (iris_radius * size) * source_radius * src_w),
        0,
        src_w - 1,
    ).astype(np.int32)
    source_y = np.clip(
        np.round(source_center[1] + y / (iris_radius * size) * source_radius * src_h),
        0,
        src_h - 1,
    ).astype(np.int32)
    iris = source_pixels[source_y, source_x]

    result = sclera.copy()
    result[iris_mask, :3] = iris[iris_mask, :3]

    limbal = (radius > iris_radius - 0.010) & iris_mask
    result[limbal, :3] *= 0.35

    feather = (radius > iris_radius) & (radius < iris_radius + 0.01)
    result[feather, :3] *= 0.55

    highlight_x = int(center[0] - 0.075 * size)
    highlight_y = int(center[1] + 0.10 * size)
    highlight_radius = int(0.018 * size)
    yy, xx = np.mgrid[0:size, 0:size]
    highlight = (xx - highlight_x) ** 2 + (yy - highlight_y) ** 2 <= highlight_radius**2
    result[highlight, :3] = 0.97

    image = bpy.data.images.new("cat-eye", width=size, height=size, alpha=True)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(result.ravel())
    image.pack()
    return image


def rebuild_eye_uvs(eye):
    mesh = eye.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active
    center = Vector(
        (
            (eye.bound_box[0][0] + eye.bound_box[6][0]) * 0.5,
            (eye.bound_box[0][1] + eye.bound_box[6][1]) * 0.5,
            (eye.bound_box[0][2] + eye.bound_box[6][2]) * 0.5,
        )
    )
    world_center = eye.matrix_world @ center
    sign = 1.0 if world_center.x >= 0 else -1.0
    world_gaze = Vector((0.22 * sign, -1.0, 0.02)).normalized()
    local_gaze = (eye.matrix_world.to_3x3().inverted() @ world_gaze).normalized()
    local_up = (eye.matrix_world.to_3x3().inverted() @ Vector((0.0, 0.0, 1.0)))
    local_up = (local_up - local_gaze * local_up.dot(local_gaze)).normalized()
    local_side = local_gaze.cross(local_up).normalized()

    for loop in mesh.loops:
        direction = (mesh.vertices[loop.vertex_index].co - center).normalized()
        cos_angle = max(-1.0, min(1.0, direction.dot(local_gaze)))
        angle = math.acos(cos_angle)
        radial = angle / math.pi
        sin_angle = math.sin(angle)
        if sin_angle > 1e-5:
            u = 0.5 + 0.5 * radial * direction.dot(local_side) / sin_angle
            v = 0.5 + 0.5 * radial * direction.dot(local_up) / sin_angle
        else:
            u = 0.5
            v = 0.5
        uv_layer.data[loop.index].uv = (u, v)


def resample_keys(keys, maximum=8):
    points = [key.co.copy() for key in keys]
    if len(points) <= maximum:
        return points
    distances = [0.0]
    for index in range(1, len(points)):
        distances.append(distances[-1] + (points[index] - points[index - 1]).length)
    total = distances[-1]
    result = []
    for step in range(maximum):
        target = total * step / (maximum - 1)
        for index in range(1, len(distances)):
            if distances[index] >= target:
                span = distances[index] - distances[index - 1]
                t = 0.0 if span <= 1e-8 else (target - distances[index - 1]) / span
                result.append(points[index - 1].lerp(points[index], t))
                break
    return result


def strand_geometry(points, base_radius, tip_radius, sides, color):
    vertices = []
    faces = []
    colors = []
    for ring, point in enumerate(points):
        if ring == 0:
            tangent = points[1] - point
        elif ring == len(points) - 1:
            tangent = point - points[ring - 1]
        else:
            tangent = points[ring + 1] - points[ring - 1]
        tangent.normalize()
        reference = Vector((0.31, 0.62, 0.72))
        if abs(tangent.dot(reference)) > 0.94:
            reference = Vector((0.87, 0.19, 0.45))
        side = tangent.cross(reference).normalized()
        other = side.cross(tangent).normalized()
        t = ring / (len(points) - 1)
        radius = base_radius + (tip_radius - base_radius) * (t**0.8)
        ring_color = (
            min(1.0, color[0] * (1.0 + 0.08 * t)),
            min(1.0, color[1] * (1.0 + 0.08 * t)),
            min(1.0, color[2] * (1.0 + 0.08 * t)),
            max(0.08, 1.0 - 0.92 * (t**1.4)),
        )
        for corner in range(sides):
            angle = 2.0 * math.pi * corner / sides
            offset = side * (math.cos(angle) * radius) + other * (
                math.sin(angle) * radius
            )
            vertices.append(point + offset)
            colors.append(ring_color)
    for ring in range(len(points) - 1):
        for corner in range(sides):
            a = ring * sides + corner
            b = ring * sides + (corner + 1) % sides
            c = (ring + 1) * sides + corner
            d = (ring + 1) * sides + (corner + 1) % sides
            faces.append((a, b, d, c))
    return vertices, faces, colors


def make_hair_object(name, material):
    obj = bpy.data.objects.get(name)
    if obj:
        bpy.data.objects.remove(obj, do_unlink=True)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = armature
    obj.matrix_parent_inverse = armature.matrix_world.inverted()
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = armature
    mesh.materials.append(material)
    return obj


def pad_texture_edges(image, passes=TEXTURE_PAD_PASSES):
    """Extend island colours into the white atlas background.

    Filtering samples a few texels past the edge of a UV island, so a bare white
    background bleeds into the fur as a pale seam line. Copy neighbouring island
    colour outward, one texel per pass, and leave covered texels untouched.
    """
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    white = np.all(pixels[:, :, :3] >= 0.999, axis=-1)
    known = ~white
    for _ in range(passes):
        filled = np.zeros_like(white)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            source = np.zeros_like(pixels)
            source_known = np.zeros_like(known)
            if dy == 1:
                source[1:] = pixels[:-1]
                source_known[1:] = known[:-1]
            elif dy == -1:
                source[:-1] = pixels[1:]
                source_known[:-1] = known[1:]
            elif dx == 1:
                source[:, 1:] = pixels[:, :-1]
                source_known[:, 1:] = known[:, :-1]
            else:
                source[:, :-1] = pixels[:, 1:]
                source_known[:, :-1] = known[:, 1:]
            take = white & source_known & ~filled
            pixels[take] = source[take]
            filled |= take
        known |= filled
        if known.all():
            break

    padded = bpy.data.images.new("cat-skin-padded", width=width, height=height, alpha=True)
    padded.colorspace_settings.name = image.colorspace_settings.name
    padded.pixels.foreach_set(pixels.ravel())
    padded.pack()
    return padded


def build_normal_texture(source):
    width, height = source.size
    pixels = np.array(source.pixels[:], dtype=np.float32).reshape(height, width, 4)
    color = pixels[..., :3]
    linear = np.where(
        color <= 0.04045, color / 12.92, ((color + 0.055) / 1.055) ** 2.4
    )
    gray = linear[..., 0] * 0.299 + linear[..., 1] * 0.587 + linear[..., 2] * 0.114
    blurred = np.zeros_like(gray)
    kernel = np.array([1.0, 2.0, 3.0, 2.0, 1.0], dtype=np.float32)
    kernel /= kernel.sum()
    for axis in (0, 1):
        for offset, weight in zip(range(-2, 3), kernel):
            blurred += np.roll(gray, offset, axis=axis) * weight
    height_map = np.clip((gray - blurred) * 3.0, -0.6, 0.6)
    gradient_y, gradient_x = np.gradient(height_map)
    normal_x = -gradient_x * 2.2
    normal_y = -gradient_y * 2.2
    normal_z = np.ones_like(height_map)
    length = np.sqrt(normal_x**2 + normal_y**2 + normal_z**2)
    normal = np.stack(
        (
            normal_x / length * 0.5 + 0.5,
            normal_y / length * 0.5 + 0.5,
            normal_z / length * 0.5 + 0.5,
        ),
        axis=-1,
    )
    normal = np.concatenate(
        [normal, np.ones((height, width, 1), dtype=np.float32)], axis=-1
    )
    image = bpy.data.images.new(
        "cat-fur-normal", width=width, height=height, alpha=False
    )
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(normal.ravel())
    image.pack()
    return image


def create_fur_material():
    material = bpy.data.materials.get("fur-strands")
    if material:
        bpy.data.materials.remove(material)
    material = bpy.data.materials.new("fur-strands")
    material.use_nodes = True
    material.use_backface_culling = False
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    principled = nodes.new("ShaderNodeBsdfPrincipled")
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Col"
    principled.inputs["Roughness"].default_value = 0.9
    for socket_name in ("Specular IOR Level", "Specular"):
        socket = principled.inputs.get(socket_name)
        if socket is not None:
            socket.default_value = 0.12
            break
    if hasattr(material, "blend_method"):
        material.blend_method = "CLIP"
    if hasattr(material, "alpha_threshold"):
        material.alpha_threshold = 0.5
    material.show_transparent_back = False
    material.node_tree.links.new(color.outputs["Color"], principled.inputs["Base Color"])
    material.node_tree.links.new(color.outputs["Alpha"], principled.inputs["Alpha"])
    material.node_tree.links.new(principled.outputs["BSDF"], output.inputs["Surface"])
    output.location = (400, 0)
    principled.location = (100, 0)
    color.location = (-200, 0)
    return material


armature.data.pose_position = "REST"
scene.frame_set(1)
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()
body_eval = body.evaluated_get(depsgraph)

body_texture = bpy.data.images["Untitled"]
mesh = body.data
mesh.calc_loop_triangles()
triangle_polygons = [tuple(triangle.vertices) for triangle in mesh.loop_triangles]
vertex_positions = [vertex.co.copy() for vertex in mesh.vertices]
bvh = BVHTree.FromPolygons(vertex_positions, triangle_polygons, all_triangles=True)
uv_data = mesh.uv_layers.active.data


def barycentric(point, a, b, c):
    v0 = b - a
    v1 = c - a
    v2 = point - a
    d00 = v0.dot(v0)
    d01 = v0.dot(v1)
    d11 = v1.dot(v1)
    d20 = v2.dot(v0)
    d21 = v2.dot(v1)
    denominator = d00 * d11 - d01 * d01
    if abs(denominator) < 1e-10:
        return 1.0, 0.0, 0.0
    v = (d11 * d20 - d01 * d21) / denominator
    w = (d00 * d21 - d01 * d20) / denominator
    u = 1.0 - v - w
    return u, v, w


def sample_surface(point):
    location, normal, triangle_index, _ = bvh.find_nearest(point)
    triangle = mesh.loop_triangles[triangle_index]
    a, b, c = (mesh.vertices[index].co for index in triangle.vertices)
    weights = barycentric(point, a, b, c)
    uv = Vector((0.0, 0.0))
    group_weights = {}
    for weight, loop_index, vertex_index in zip(
        weights, triangle.loops, triangle.vertices
    ):
        uv += Vector(tuple(uv_data[loop_index].uv)) * weight
        for group in mesh.vertices[vertex_index].groups:
            if group.weight <= 0.0001:
                continue
            name = body.vertex_groups[group.group].name
            group_weights[name] = group_weights.get(name, 0.0) + group.weight * weight
    total = sum(group_weights.values())
    if total > 0:
        group_weights = {name: weight / total for name, weight in group_weights.items()}
    return tuple(uv), group_weights, normal

fur_material = create_fur_material()
fur_object = make_hair_object("CatFur", fur_material)

vertices = []
faces = []
colors = []
weight_entries = {}

body_system = body_eval.particle_systems["ParticleSystem"]
whisker_system = body_eval.particle_systems["ParticleSystem 2"]


def add_strand(points, base_radius, tip_radius, sides, color, group_weights):
    offset = len(vertices)
    strand_vertices, strand_faces, strand_colors = strand_geometry(
        points, base_radius, tip_radius, sides, color
    )
    vertices.extend(strand_vertices)
    faces.extend(
        tuple(index + offset for index in face) for face in strand_faces
    )
    colors.extend(strand_colors)
    for group_name, weight in group_weights.items():
        weight_entries.setdefault(group_name, []).append(
            (offset, len(strand_vertices), weight)
        )


fur_count = 0


def scaled_points(points, root, scale):
    return [root + (point - root) * scale for point in points]


for particle in body_system.particles:
    keys = list(particle.hair_keys)
    if len(keys) < 2:
        continue
    base_points = resample_keys(keys)
    root = base_points[0]
    uv, group_weights, _ = sample_surface(root)
    color = sample_texture(body_texture, uv)
    points = scaled_points(base_points, root, BODY_FUR_LENGTH_SCALE)
    add_strand(
        points,
        FUR_BASE_RADIUS,
        FUR_TIP_RADIUS,
        FUR_SIDES,
        color,
        group_weights,
    )
    fur_count += 1

    for _ in range(BODY_FUR_CHILDREN):
        _, _, normal = sample_surface(root)
        reference = Vector((0.37, 0.21, 0.81))
        if abs(normal.dot(reference)) > 0.9:
            reference = Vector((0.71, 0.64, 0.12))
        tangent_a = normal.cross(reference).normalized()
        tangent_b = normal.cross(tangent_a).normalized()
        offset = (
            tangent_a * random.uniform(-0.024, 0.024)
            + tangent_b * random.uniform(-0.024, 0.024)
            + normal * 0.002
        )
        child_root = root + offset
        child_uv, child_weights, _ = sample_surface(child_root)
        child_color = sample_texture(body_texture, child_uv)
        variation = random.uniform(0.84, 1.08)
        color = tuple(min(1.0, channel * variation) for channel in child_color)
        length_scale = BODY_FUR_LENGTH_SCALE * random.uniform(0.72, 1.0)
        points = scaled_points(base_points, root, length_scale)
        points = [point + offset * (1.0 - index / (len(points) - 1)) for index, point in enumerate(points)]
        add_strand(
            points,
            FUR_BASE_RADIUS * 0.92,
            FUR_TIP_RADIUS,
            FUR_SIDES,
            color,
            child_weights,
        )
        fur_count += 1

whisker_count = 0
for particle in whisker_system.particles:
    keys = list(particle.hair_keys)
    if len(keys) < 2:
        continue
    base_points = resample_keys(keys)
    root = base_points[0]
    _, group_weights, _ = sample_surface(root)
    points = scaled_points(base_points, root, WHISKER_LENGTH_SCALE)
    add_strand(
        points,
        WHISKER_BASE_RADIUS,
        WHISKER_TIP_RADIUS,
        WHISKER_SIDES,
        (0.90, 0.88, 0.82),
        group_weights,
    )
    whisker_count += 1

fur_mesh = fur_object.data
fur_mesh.from_pydata(vertices, [], faces)
fur_mesh.update()

color_layer = fur_mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
for index, color in enumerate(colors):
    color_layer.data[index].color = color

for polygon in fur_mesh.polygons:
    polygon.use_smooth = True

for group_name, entries in weight_entries.items():
    group = fur_object.vertex_groups.new(name=group_name)
    for start, count, weight in entries:
        group.add(list(range(start, start + count)), weight, "REPLACE")

armature.data.pose_position = "POSE"

skin_material = bpy.data.materials["skin"]
skin_image = None
for node in skin_material.node_tree.nodes:
    if node.type == "TEX_IMAGE" and node.image is not None:
        skin_image = node.image
        break
if skin_image is None:
    raise RuntimeError("skin material lost its texture")
skin_image = pad_texture_edges(skin_image)
skin_material.use_nodes = True
skin_nodes = skin_material.node_tree.nodes
skin_nodes.clear()
skin_output = skin_nodes.new("ShaderNodeOutputMaterial")
skin_principled = skin_nodes.new("ShaderNodeBsdfPrincipled")
skin_texture = skin_nodes.new("ShaderNodeTexImage")
skin_texture.image = skin_image
skin_principled.inputs["Roughness"].default_value = 0.68
for socket_name in ("Specular IOR Level", "Specular"):
    socket = skin_principled.inputs.get(socket_name)
    if socket is not None:
        socket.default_value = 0.25
        break
skin_normal_texture = skin_nodes.new("ShaderNodeTexImage")
skin_normal_texture.image = build_normal_texture(skin_image)
skin_normal_map = skin_nodes.new("ShaderNodeNormalMap")
skin_normal_map.inputs["Strength"].default_value = 0.8
skin_material.node_tree.links.new(
    skin_texture.outputs["Color"], skin_principled.inputs["Base Color"]
)
skin_material.node_tree.links.new(
    skin_normal_texture.outputs["Color"], skin_normal_map.inputs["Color"]
)
skin_material.node_tree.links.new(
    skin_normal_map.outputs["Normal"], skin_principled.inputs["Normal"]
)
skin_material.node_tree.links.new(
    skin_principled.outputs["BSDF"], skin_output.inputs["Surface"]
)
skin_output.location = (400, 0)
skin_principled.location = (100, 0)
skin_texture.location = (-400, 80)
skin_normal_texture.location = (-400, -160)
skin_normal_map.location = (-160, -160)

eye_texture = build_eye_texture()

for eye_name in ("Sphere", "Sphere.001"):
    eye = bpy.data.objects[eye_name]
    rebuild_eye_uvs(eye)
    eye.data.update()
    material = eye.data.materials[0]
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    principled = nodes.new("ShaderNodeBsdfPrincipled")
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = eye_texture
    principled.inputs["Roughness"].default_value = 0.22
    for socket_name in ("Specular IOR Level", "Specular"):
        socket = principled.inputs.get(socket_name)
        if socket is not None:
            socket.default_value = 0.6
            break
    material.node_tree.links.new(texture.outputs["Color"], principled.inputs["Base Color"])
    material.node_tree.links.new(principled.outputs["BSDF"], output.inputs["Surface"])
    output.location = (400, 0)
    principled.location = (100, 0)
    texture.location = (-200, 0)

def patch_glb_alpha_mode(path):
    """Force the exported fur material to alpha-tested MASK."""
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", data, 0)
    offset = 12
    chunks = []
    while offset < length:
        chunk_length, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        chunks.append((chunk_type, data[offset : offset + chunk_length]))
        offset += chunk_length

    rebuilt = [(chunk_type, chunk) for chunk_type, chunk in chunks]
    for index, (chunk_type, chunk) in enumerate(rebuilt):
        if chunk_type != 0x4E4F534A:
            continue
        document = json.loads(chunk.decode("utf-8"))
        for material in document.get("materials", []):
            if material.get("name") == "fur-strands":
                material["alphaMode"] = "MASK"
                material["alphaCutoff"] = 0.5
        rebuilt[index] = (chunk_type, json.dumps(document, separators=(",", ":")).encode("utf-8"))

    out = bytearray(struct.pack("<III", 0x46546C67, 2, 0))
    for chunk_type, chunk in rebuilt:
        padding = (4 - len(chunk) % 4) % 4
        filler = b"\x20" if chunk_type == 0x4E4F534A else b"\x00"
        chunk = chunk + filler * padding
        out += struct.pack("<II", len(chunk), chunk_type)
        out += chunk
    struct.pack_into("<I", out, 8, len(out))
    path.write_bytes(bytes(out))


bpy.ops.object.select_all(action="DESELECT")
for name in ("Cat", "Sphere", "Sphere.001", "CatFur", "Armature"):
    bpy.data.objects[name].select_set(True)
bpy.context.view_layer.objects.active = armature

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_skins=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_vertex_color="MATERIAL",
    export_all_vertex_colors=False,
    export_cameras=False,
    export_lights=False,
    export_copyright="Rigged and animated Cat by JonasDichelle (BlendSwap), CC-BY 3.0",
)
patch_glb_alpha_mode(OUT_GLB)

print(
    f"RESULT|fur_strands={fur_count} whiskers={whisker_count} "
    f"verts={len(vertices)} tris={len(faces) * 2} groups={len(weight_entries)}"
)


assert bpy.data.objects.get("Cat") is not None, "open assets-src/cat/cat.blend first"
print(f"Wrote {OUT_GLB}")
