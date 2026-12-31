# Local image to 3D

Choose **TripoSR** in Ultra's 3D workspace. Install it once, then select a PNG, JPEG or WebP and generate a GLB. The CPU worker runs offline after setup. It works independently of ComfyUI and uses no cloud inference.

## Getting a useful mesh

- Use a single object with a clear silhouette, even lighting and a plain background. A three-quarter view helps reveal the object's depth.
- Prefer a transparent PNG cutout for difficult objects. For opaque images, Ultra runs U²-Net locally to estimate the foreground.
- Choose an image up to 20 MB and 48 megapixels with both sides at least 16 pixels long.
- TripoSR estimates the hidden surfaces. Expect variation in the back, thin details, glossy materials and holes. Check proportions and mesh integrity before printing or measuring.
- Each GLB includes triangles, normals and vertex colors. There is no separate texture file, UV atlas, rig or animation.

## Installation and storage

The Apple Silicon build includes the installer. The initial download is roughly 520 MB with a fresh cache. Allow about 1 GB of free space for the environment, models and cache.

| Component                                                                                                                    | Purpose                                           | Location under Ultra's data folder               |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| [TripoSR ONNX](https://huggingface.co/fernandotonon/QtMeshEditor-triposr-onnx/tree/01b2f1add36601f964a89fd8a3159919ced4aa40) | 436 MB int8 encoder and field decoder             | `models/fernandotonon/QtMeshEditor-triposr-onnx` |
| [U²-Netp ONNX](https://huggingface.co/BritishWerewolf/U-2-Netp/tree/7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8)                | 4.6 MB foreground model                           | `models/BritishWerewolf/U-2-Netp`                |
| Private Python 3.12 and pinned wheels                                                                                        | ONNX Runtime, Pillow, PyMCubes, NumPy and trimesh | `runtimes/triposr`                               |

Setup uses the bundled [uv](https://docs.astral.sh/uv/) to provision managed Python and hash-checked binary wheels from PyPI. The model downloads are pinned to specific Hugging Face commits and verified against their SHA-256 values. Run setup again to restore missing model files or resume an interrupted download. If a mismatched file already exists, remove that file in the model library before reinstalling.

Ultra passes the image to the worker over standard input. It samples the field in slices on a 144³ grid, extracts a surface with marching cubes and samples the model's color field at the vertices. The finished asset uses glTF's Y-up coordinates. Cancelling the job stops the private worker.

The original [TripoSR](https://huggingface.co/stabilityai/TripoSR) weights are from Tripo AI and Stability AI, under MIT terms. The QtMeshEditor conversion credits those authors. The lightweight [U²-Net](https://github.com/xuebinqin/U-2-Net) model card lists Apache 2.0.

## Developer checks

Run the offline unit tests from the project root with `node --test tests/mesh.test.mjs`. To exercise a real CPU reconstruction and cancellation, point the optional test at a data folder where TripoSR is already installed.

```sh
ULTRA_MESH_TEST_ROOT=output/test-data node --test tests/mesh.test.mjs
```

To refresh the wheel hashes after updating dependency versions, use the private environment's Python.

```sh
vendor/uv/uv pip compile --only-binary :all: \
  --python output/test-data/runtimes/triposr/venv/bin/python \
  --generate-hashes --no-annotate --no-header \
  backend/mesh/requirements.in -o backend/mesh/requirements.txt
```
