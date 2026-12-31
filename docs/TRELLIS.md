# TRELLIS Studio in Ultra

Use this connection to turn a single reference image into a GLB mesh through [TRELLIS Studio Desktop](https://github.com/yoslo59/TRELLIS-Studio). The engine is installed separately. It has its own library and model setup.

## Before connecting

- Select a generation profile in TRELLIS Studio's installer. Review the terms for its model weights and complete any required downloads. A Workshop-only installation can view assets but has no generation profile.
- Check the [installation and hardware requirements](https://github.com/yoslo59/TRELLIS-Studio#installation). The full generation pipeline targets compatible NVIDIA systems. The Apple silicon Workshop preview does not provide this GPU generation pipeline. Ultra's separate local mesh option is available on Apple silicon.
- Start the Desktop edition and confirm that a single-image generation works there. This adapter talks to Desktop on the same computer. It does not support Server credentials, LAN hosts or shared-account credits.

## Generate a mesh

1. Match the TRELLIS port in Ultra to your local Studio. Desktop from source defaults to `7860` and Windows Setup uses `7870`. [REST API reference](https://github.com/yoslo59/TRELLIS-Studio/blob/main/docs/API.md)
2. In the 3D workspace choose TRELLIS Studio. Select an available single-image profile. Profiles that require a clay render or several camera views need the Studio interface.
3. Upload a JPEG, PNG or WebP image under 20 MB. Use one centered object and a simple background. Start generation.
4. Ultra copies the finished `model.glb` from Studio's model library. The original upload and generated asset can remain in Studio. Use Studio for rigging, animation, refinishing or additional export formats.

A cancelled job sends a targeted cancellation request when Studio has returned an ID. If the application or connection closes during submission, check Studio's queue before retrying. A job already accepted by that engine may continue running.
