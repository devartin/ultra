# Running the Free & Local projects

The creator lists twelve projects in the [episode description](https://www.youtube.com/watch?v=VQX7zeW2gVU), including full applications, extension packs and model weights. **Tools** follows the chapter order. The Open Source Higgsfield chapter introduces a competition. Its three featured projects appear individually below.

## Compatibility on the tested 16 GB M2 Pro

| Chapter | What to choose in Ultra | What else is needed | Verification |
| --- | --- | --- | --- |
| [0:32 · MiniMax H3 Image](https://github.com/MiniMax-AI/MiniMax-H3-Image) | Image → MiniMax H3 Image. Optional LCM sampler and [Ostris VAE](https://huggingface.co/ostris/ostris_h3_image_vae) in Advanced settings. | [ComfyUI pack](https://huggingface.co/Comfy-Org/MiniMax-H3-Image), about 49 GB, a compatible high-memory system and permission under the [model terms](https://huggingface.co/MiniMaxAI/MiniMax-H3-Image). For the alternate VAE choose `ostris_h3_image_vae_fp16.safetensors`. | Node schema and graph tested. Full weights exceed this Mac’s memory. |
| [2:02 · H3 Character Sheet Designer](https://github.com/ukr8b3g-cmyk/H3-Character-Sheet-Designer) | Tools → Install node → Start engine → Open editor. Select the designer in ComfyUI. | H3 weights and any other dependencies used by your template. Use a compatible external instance for templates needing additional third-party nodes. | Installed and detected the designer nodes. Full character-sheet generation unverified. |
| [2:36 · TRELLIS Studio](https://github.com/yoslo59/TRELLIS-Studio) | 3D → TRELLIS Studio. Choose a single-image profile for GLB output. Open the Studio workspace for rigging. | A working [Desktop installation](TRELLIS.md) with compatible GPU profiles, directly on loopback or through a local tunnel. | API contract tests. This Mac cannot verify NVIDIA generation. The separate built-in TripoSR path produced a mesh here. |
| [3:09 · RGB MoCap](https://github.com/toyxyz/toyxyz_RGBMocap) | Tools → Install RGB MoCap → Start RGB MoCap. The experimental desktop tool opens its own window. | [Mac requirements, weights and licensing](RGB.md). Some body files require registration. | Real installer and offline runtime check passed. Motion capture, licensed assets and desktop operation remain unverified. |
| [3:39 · ZenTrainer](https://github.com/Nynxz/ZenTrainer) | Tools → Open local UI for the installed extension. | Configure a supported training environment with its own models and datasets. Use the extension route on the selected ComfyUI port, or set the port to 8189 for a default standalone server. | Connection path supplied. Training on Linux or Windows unverified. |
| [4:23 · inside-llm](https://github.com/manuelgscom/inside-llm) | Tools → Open Chat enables Ultra’s own token probabilities. For the original full inspector, Open local UI connects on port 8642. | The original activation and comparison interface requires its Linux or Windows server. | Built-in probabilities verified with real Qwen inference. External activation inspector unverified. |
| [5:01 · ZONOS3-Mini](https://github.com/Zyphra/ZONOS3-Mini) | Voice → ZONOS3-Mini. Choose a speaker or attach authorized reference audio. | [1.16 GB model pack](ZONOS.md). CPU inference on Apple Silicon. | Real preset and reference-conditioned speech tested. |
| [5:35 · PAN 2](https://github.com/ifm-ai/PAN2) | Video → PAN 2. Enter a prompt or timeline JSON. A starting image is optional. | [Quantized pack](https://huggingface.co/Comfy-Org/PAN2), about 38 GB, and compatible high-memory ComfyUI. The managed release includes native PAN 2 nodes. | Graph and native node schemas verified. Large-model inference unverified. |
| [6:41 · 4DAnyone](https://github.com/robbyant-research/4DAnyone) | Video → 4DAnyone → Setup guide. Save the included worker, connect it and choose 6 or 24 views. | [CUDA worker instructions](4D.md). Use a 24 GB class NVIDIA GPU, the upstream checkout, authorized assets and a local tunnel. | Real transport tested with a stand-in inference process. Produces synchronized MP4 views. Training the 4D Gaussian splat is a separate upstream step. |
| [8:56 · Panorama Stickers](https://github.com/nomadoor/ComfyUI-Panorama-Stickers) | Tools → Install node → Start engine → Open editor. Add Panorama Studio. | Some workflows use the [360° LoRA](https://huggingface.co/nomadoor/flux-2-klein-9B-360-erp-outpaint-lora) and a compatible base model. | Installed and detected the panorama nodes. Full outpainting unverified. |
| [9:24 · SplatKit World](https://github.com/mickmumpitz/ComfyUI-SplatKit-World) | Tools → Open local UI opens the extension’s world editor. | Existing extension and model setup. Upstream recommends 24 GB or more NVIDIA VRAM and 64 GB RAM. | Local connection path supplied. World creation unverified. |
| [9:42 · Paint a Plate](https://github.com/AInVFX/ainvfx-paintaplate) | Tools → Open local UI opens the Paint a Plate editor. | Compatible ComfyUI with Paint a Plate, ComfyUI-LTXVideo and required weights. The upstream guide specifies a 16 GB NVIDIA minimum and about 79 GB in model downloads. | Connection path supplied. Full VFX rendering unverified. |

## Using a compatible workstation

Ultra’s default studios need no second computer. For a CUDA-only project, install the upstream components on a workstation you control. Test the service there first. Keep it bound to loopback. For example, to access ComfyUI on your workstation while avoiding conflicts with the Mac’s local engine, run this on the Mac and replace the login and hostname.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18188:127.0.0.1:8188 user@gpu-host
```

Stop Ultra’s managed ComfyUI engine, set **Settings → ComfyUI** to **18188** and keep the tunnel open. Use **Connect** or **Open local UI**. Install the model files on the inference workstation. Ultra’s Hub downloads go to the Mac. The connection forwards inputs and results, without synchronizing model libraries. The local UI window restricts network requests to that service, so use the installed project’s own desktop interface for assets or account screens requiring another domain.

The optional engines, weights, data and extensions have their own terms. Check the upstream links before use, particularly for commercial work, geographic restrictions or third-party assets. Ultra never signs a model agreement for you.
