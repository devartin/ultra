# Managed workflow engine

Ultra can install [ComfyUI 0.50.0](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.50.0) inside its data directory on Apple Silicon. The setup requires internet access to GitHub and PyPI. Reserve at least 5 GB for the runtime, cached packages and installation overhead, plus space for each model. The app uses its bundled uv binary and a separate Python 3.12 environment.

## Getting started

1. Install the workflow engine in Ultra. The engine and model packs have separate downloads.
2. Start the engine. It binds to `127.0.0.1` on the configured port, normally 8188. If you already use a local ComfyUI server, point Ultra at that port and leave the managed copy stopped. Ultra’s Stop control only shuts down its own process.
3. Select an installed model in the studio, or load an exported ComfyUI API workflow as described in [the workflow guide](COMFY.md). The managed engine starts in offline mode with cloud partner nodes disabled. Downloads initiated from the model library still require connectivity.
4. After adding a new model repository with nested folders, restart the engine to refresh the list of model directories.

If setup is interrupted, run it again. Existing verified source and cached Python packages are reused. If another app is already listening, stop that app or choose a different port. If startup fails after an update, preserve the engine’s input, output and user directories before moving the managed copy aside and reinstalling.

## Storage

The following paths are relative to Ultra’s data folder.

| Path               | Contents                                                                  |
| ------------------ | ------------------------------------------------------------------------- |
| `engines/ComfyUI`  | Managed source, local user files, inputs, outputs and the private `.venv` |
| `engines/python`   | uv-managed Python                                                         |
| `engines/uv-cache` | Cached packages for installation and repair                               |
| `models`           | Shared Hugging Face model library                                         |

Ultra regenerates `engines/ComfyUI/extra_model_paths.yaml` at startup. Checkpoints are discovered recursively in the shared library. Paths for diffusion models, text encoders, VAEs, LoRAs and other supported components are mapped from matching subfolders, including those in the MiniMax H3 and PAN 2 packs. ComfyUI may retain additional copies of submitted files and generated results in its input and output folders.

## Episode extensions

Stop the managed engine and explicitly install **H3 Character Sheet Designer** or **Panorama Stickers**. Start the engine again to load the pack, then open the workflow editor to use its interface. Extensions are third-party Python and JavaScript code running locally with your account’s permissions. Install only the packs you trust.

- [H3 Character Sheet Designer](https://github.com/ukr8b3g-cmyk/H3-Character-Sheet-Designer/tree/3be40ad73b94af0ce203e5e969cd9108b473a146) provides layout and prompt tools. Its example graphs are under `custom_nodes/H3-Character-Sheet-Designer/workflows`. Check H3 access and hardware requirements before downloading weights.
- [Panorama Stickers](https://github.com/nomadoor/ComfyUI-Panorama-Stickers/tree/86d46c8c6debd0ae33aad5cdfe73b35d4c9b34ea) provides the panorama editor and nodes. Example graphs are under `custom_nodes/ComfyUI-Panorama-Stickers/example_workflows`.
- Model files and additional nodes referenced by templates are separate. The managed engine only enables the two approved packs that were installed. Other extensions require a separately managed installation. [SplatKit World](https://github.com/mickmumpitz/ComfyUI-SplatKit-World) and [Paint a Plate](https://github.com/AInVFX/ainvfx-paintaplate) call for NVIDIA GPUs. [ZenTrainer](https://github.com/Nynxz/ZenTrainer) documents Linux and Windows training environments.

## Developer checks

The hashes in `backend/engine.mjs` pin the ComfyUI and extension source archives. Dependencies are installed from `backend/comfy-requirements.txt` with wheel-only and hash verification enabled. Generate a replacement dependency lock on Apple Silicon from the selected ComfyUI release’s requirements file with the following command and test it before shipping.

```sh
vendor/uv/uv pip compile /path/to/ComfyUI/requirements.txt --python 3.12 --managed-python \
  --only-binary :all: --no-annotate --no-header --generate-hashes -o backend/comfy-requirements.txt
```

Run `node --test tests/engine.test.mjs` for isolated tests. To exercise real startup and shutdown, set `ULTRA_COMFY_TEST_ROOT` to the root of an existing test installation, with loopback port 18477 available. This optional integration test does not fetch models or install extensions.
