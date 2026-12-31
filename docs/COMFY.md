# ComfyUI in Ultra

Use the local [ComfyUI server](https://docs.comfy.org/development/comfyui-server/comms_routes) for checkpoint-based image and video generation, single-view reconstruction and imported workflows. The adapter accepts only local loopback connections. The default port is `8188`.

## Setup

1. Install and start Ultra's managed ComfyUI engine or start a compatible local ComfyUI instance and match its port in Ultra. Only one server can use a given port. The managed install uses ComfyUI 0.50.0 with a private Python environment.
2. Download a model in Ultra or place its weights in the model folders for your separate ComfyUI installation. Check model terms, disk space and hardware compatibility before downloading. A single file from a split model repository rarely suffices.
3. Restart the managed engine after adding a new model folder or extension. It writes `extra_model_paths.yaml` in its own installation so the engine can read Ultra's downloaded weights directly. For a separate installation you can [configure additional model paths](https://docs.comfy.org/basic-concepts/dependencies) manually.
4. Select the desired ComfyUI workflow in the matching workspace. Choose a compatible checkpoint or split model and supply the inputs below. Source images must be PNG, JPEG or WebP files up to 20 MB.

## Built-in workflows

| Task             | Required files and inputs                                                                                                                                                                                                                                    | Result              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Image            | A complete Stable Diffusion 1.x or SDXL checkpoint in `models/checkpoints` and a prompt. A reference image switches to image-to-image.                                                                                                                       | PNG                 |
| Video            | [Stable Video Diffusion](https://comfyanonymous.github.io/ComfyUI_examples/video/) checkpoint in `models/checkpoints` and a source frame. Use 14 frames for SVD and 25 for SVD-XT, typically 1024 × 576. Text has no effect on this workflow.                | MP4                 |
| Image to 3D      | [Single-view Hunyuan3D 2.0](https://docs.comfy.org/tutorials/3d/hunyuan3D-2) checkpoint in `models/checkpoints`, such as [Kijai's FP16 file](https://huggingface.co/Kijai/Hunyuan3D-2_safetensors), and one centered object. Remove excess background first. | Untextured GLB mesh |
| MiniMax H3 Image | Split weights below, a detailed prompt and optionally one image. Try 2048 × 2048 with 6 steps and guidance 1. Refer to your input as `<Picture 1>`.                                                                                                          | PNG                 |
| PAN 2            | Split weights below, a prompt and optionally a starting frame. Try 1248 × 704, 49 frames at 24 fps, 50 steps and guidance 2.5. FastPAN2 uses 8 steps and guidance 1.                                                                                         | MP4                 |

Ultra uses the [native MiniMax H3 Image conditioning node](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy_extras/nodes_minimax_h3.py). It sends the prompt directly to the model. The optional LLM prompt enhancer is omitted. PAN 2 accepts an [authored JSON timeline](https://github.com/ifm-ai/PAN2/blob/main/inference/prompts/examples.json) or plain text. Plain text becomes a simple single-shot caption with a static camera. Use structured captions for specific actions and camera moves. Both presets expect multiples of 32 for width and height. PAN 2 uses a frame count of four times an integer plus one, such as 49 or 121.

## Split model files

Use a current ComfyUI release with the native nodes. The original [community PAN 2 fork](https://github.com/speedyrulz/ComfyUI) is an alternative if it supports the same nodes, weight formats and HTTP routes. Ultra uses the native implementation in its managed release. The quantized packs below are large, roughly 49 GB and 38 GB on disk respectively. Inference also needs working memory. A 16 GB Mac is a poor fit for either preset.

| ComfyUI folder            | [MiniMax H3 Image pack](https://huggingface.co/Comfy-Org/MiniMax-H3-Image) | [PAN 2 pack](https://huggingface.co/Comfy-Org/PAN2)                    |
| ------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `models/diffusion_models` | `minimax_h3_image_pruned_int8_convrot.safetensors`                         | `pan2_int8_convrot.safetensors` or `fastpan2_int8_convrot.safetensors` |
| `models/text_encoders`    | `qwen3vl_32b_minimax_h3_int8_convrot.safetensors`                          | `qwen3.5_9b_int8_convrot.safetensors`                                  |
| `models/vae`              | `minimax_h3_image_vae_fp16.safetensors`                                    | `wan2.2_vae.safetensors`                                               |

## Use a custom workflow

1. Open a trusted workflow in the ComfyUI editor. Confirm it works locally with all its required model files. Add a Save Image, Save Video or Save GLB node for the result you want to bring back to Ultra.
2. Export the graph using ComfyUI's API JSON format. The normal editor graph and a PNG containing workflow metadata cannot be used directly. Keep the file under 4 MB and within 512 nodes.
3. Import that file as a custom workflow. Ultra accepts local core nodes and recognized [H3 Character Sheet Designer](https://github.com/ukr8b3g-cmyk/H3-Character-Sheet-Designer) and [Panorama Stickers](https://github.com/nomadoor/ComfyUI-Panorama-Stickers) nodes when installed under their original module names. Configure views, stickers and layouts in the editor before exporting. Partner API nodes and other third-party nodes are rejected. Use only workflows and extensions you trust. Installed nodes run Python code on your machine.
4. For ordinary API graphs, supplied prompts target the first sampler's linked CLIP text encoders, a supplied image replaces the first Load Image input, and Ultra replaces the first integer seed. Leave a prompt empty to preserve text in the workflow. Other values stay as exported unless a placeholder is used.

To specify bindings precisely, put a placeholder in the appropriate node's `inputs` object before import. The supported names are `{{prompt}}`, `{{negative}}`, `{{image}}`, `{{model}}`, `{{seed}}`, `{{width}}`, `{{height}}`, `{{steps}}`, `{{guidance}}`, `{{fps}}`, `{{frames}}` and `{{denoise}}`. Exact placeholders become the corresponding values with their original types. For example, `"seed": "{{seed}}"` becomes an integer. A prompt embedded in `"text": "Studio lighting, {{prompt}}"` stays a string. Placeholders are replaced once. Where the app has no control for a parameter, keep your preferred constant in the workflow.

## Storage and cancellation

ComfyUI keeps its own uploaded inputs and results. Ultra streams saved outputs into its separate local history folder. Only files for the selected mode are copied, up to 64 files per job and 2 GB per file. Preview-only outputs stay in ComfyUI. Check embedded metadata before sharing results from a separately configured server.

Stopping a generation asks ComfyUI to cancel that specific job. On older servers without per-job cancellation, Ultra can only remove pending jobs from the queue. An already running render may finish in ComfyUI. The adapter stops waiting after four hours. If a connection fails, check the ComfyUI queue before retrying.

## Developer checks

Run `node --test tests/comfy.test.mjs tests/trellis.test.mjs` for the isolated adapters. To exercise a managed test installation, set `ULTRA_COMFY_MEDIA_ROOT` to the root of that installation and leave loopback port 18497 available. This optional integration test saves a small PNG, uploads it as input, then produces a single-frame MP4 without any model downloads. ComfyUI keeps its own copies in the test installation. The test checks the transport and encoder only. It does not establish model performance or hardware compatibility.
