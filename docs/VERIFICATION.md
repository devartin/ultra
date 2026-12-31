# What has been tested

## Every push

Offline tests run on macOS, Windows and Linux.

## Every release

The Windows and Linux installers are installed on a clean machine without a graphics card. The [smoke test](../scripts/smoke.mjs) then uses the installed app to download a model, chat, answer from a PDF, speak with a system voice and ZONOS3-Mini, make an image, remove a background, build a 3D model and share a model with another program.

The Mac app is checked by hand on an M2 Pro with 16 GB.

## Measured on an M2 Pro with 16 GB

| | |
| --- | --- |
| First words from a chat model already in memory | 0.13 seconds |
| Qwen2.5 1.5B | About 115 tokens a second |
| A 512 × 512 image with Stable Diffusion 1.5 | About 13 seconds |
| A 3D model from one photo with TripoSR | About 8 seconds |
| Interface while text streams or an image is made | 120 frames a second |

## Not tested yet

- Graphics cards on Windows and Linux. Ultra uses Vulkan when it finds it and otherwise the processor.
- Images in chat with a vision model, and **Think before answering** with a reasoning model.
- SDXL checkpoints, gated downloads and a full video on Windows or Linux.
- Screen readers.
