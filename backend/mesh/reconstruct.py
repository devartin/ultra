import io
import json
import os
import sys

import mcubes
import numpy as np
import onnxruntime as ort
import trimesh
from PIL import Image, ImageOps, UnidentifiedImageError


RESOLUTION = 144
RADIUS = 0.87


def report(progress, message):
    print(json.dumps(dict(progress=progress, message=message)), flush=True)


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = min(os.cpu_count() or 4, 6)
    options.inter_op_num_threads = 1
    return ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])


def foreground(image, segmenter):
    alpha = image.getchannel("A")
    if alpha.getextrema()[0] < 128:
        return alpha

    photo = ImageOps.contain(image.convert("RGB"), (320, 320))
    x, y = (320 - photo.width) // 2, (320 - photo.height) // 2
    canvas = Image.new("RGB", (320, 320), (124, 116, 104))
    canvas.paste(photo, (x, y))
    pixels = np.asarray(canvas, dtype=np.float32) / 255
    pixels -= [0.485, 0.456, 0.406]
    pixels /= [0.229, 0.224, 0.225]
    model = session(segmenter)
    outputs = model.run(None, {model.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]})
    mask = outputs[0][0, 0, y:y+photo.height, x:x+photo.width]
    if np.ptp(mask) < 0.01:
        raise ValueError("Could not isolate the subject. Try a transparent PNG.")
    mask = (mask - mask.min()) / np.ptp(mask)
    return Image.fromarray(np.round(mask * 255).astype(np.uint8)).resize(image.size)


def prepare(segmenter):
    source = io.BytesIO(sys.stdin.buffer.read())
    try:
        with Image.open(source, formats=["JPEG", "PNG", "WEBP"]) as photo:
            if min(photo.size) < 16 or photo.width * photo.height > 48_000_000:
                raise ValueError("Use an image at least 16 pixels wide and tall, up to 48 megapixels.")
            photo.thumbnail((1536, 1536), Image.Resampling.LANCZOS)
            image = ImageOps.exif_transpose(photo).convert("RGBA")
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ValueError("Could not read this image. Use a PNG, JPEG or WebP file.") from exc

    alpha = foreground(image, segmenter)
    box = alpha.point(lambda value: 255 if value >= 64 else 0).getbbox()
    if not box:
        raise ValueError("The image is transparent. Choose a visible object.")
    image.putalpha(alpha)
    cutout = ImageOps.contain(image.crop(box), (435, 435), Image.Resampling.LANCZOS)
    frame = Image.new("RGB", (512, 512), (128, 128, 128))
    frame.paste(cutout, ((512-cutout.width)//2, (512-cutout.height)//2), cutout)
    return np.asarray(frame, dtype=np.float32).transpose(2, 0, 1)[None] / 255


def sample_field(decoder, scene):
    axis = np.linspace(-RADIUS, RADIUS, RESOLUTION, dtype=np.float32)
    field = np.empty((RESOLUTION,) * 3, dtype=np.float32)
    for start in range(0, RESOLUTION, 4):
        report(0.36 + 0.49 * start / RESOLUTION, "Reconstructing geometry")
        grid = np.meshgrid(axis[start:start+4], axis, axis, indexing="ij")
        pts = np.stack(grid, axis=-1).reshape(1, -1, 3)
        density, = decoder.run(["density"], {"scene_codes": scene, "points": pts})
        field[start:start+4] = density.reshape(-1, RESOLUTION, RESOLUTION)
    return field


def surface(decoder, scene, field):
    report(0.85, "Extracting the surface")
    vertices, faces = mcubes.marching_cubes(field, 25.0)
    if not len(faces):
        raise ValueError("No surface detected. Try a well-lit object on a plain background.")
    xyz = ((vertices / (RESOLUTION - 1) * 2 - 1) * RADIUS).astype(np.float32)
    report(0.90, "Sampling vertex colors")
    colors = []
    for start in range(0, len(xyz), 65536):
        pts = xyz[None, start:start+65536]
        color, = decoder.run(["color"], {"scene_codes": scene, "points": pts})
        colors.append(color[0])
    rgb = np.clip(np.concatenate(colors), 0, 1)
    linear = np.where(rgb < 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    upright = xyz[:, [1, 2, 0]] * [-1, 1, -1]
    mesh = trimesh.Trimesh(upright, faces, vertex_colors=np.round(linear * 255).astype(np.uint8),
                           process=False)
    if mesh.volume < 0:
        mesh.invert()
    return mesh


def matte_material(tree):
    tree["materials"] = [dict(doubleSided=True, pbrMetallicRoughness=dict(
        metallicFactor=0, roughnessFactor=0.85))]
    tree["meshes"][0]["primitives"][0]["material"] = 0


def reconstruct(encoder, decoder, segmenter, output):
    report(0.08, "Isolating the subject")
    image = prepare(segmenter)
    report(0.14, "Encoding the image with TripoSR")
    scene, = session(encoder).run(None, {"image": image})
    model = session(decoder)
    field = sample_field(model, scene)
    mesh = surface(model, scene, field)
    report(0.96, "Writing a colored GLB mesh")
    glb = trimesh.exchange.gltf.export_glb(mesh, include_normals=True, tree_postprocessor=matte_material)
    with open(output, "xb") as stream:
        stream.write(glb)


if __name__ == "__main__":
    try:
        reconstruct(*sys.argv[1:])
    except ValueError as error:
        sys.exit(str(error))
