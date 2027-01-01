# What has been tested

## Every push

Offline tests run on macOS, Windows and Linux.

## Every release

The Mac, Windows and Linux versions are installed on clean machines with the same one-line command people use, and the test checks that Ultra opens by itself. The Mac version is installed on macOS 15 and 26.

The [smoke test](../scripts/smoke.mjs) then uses the installed app like a new person would. With nothing installed, it types a question and waits for the answer, which means Ultra has to choose, download and start a model on its own. It goes on to work out a sum, add up a spreadsheet, check a fact on Wikipedia, answer from a PDF, speak with a system voice and ZONOS3-Mini, transcribe a recording, take dictation, hold a spoken conversation, make, enlarge and cut out a picture, build a 3D model, make a picture inside a chat, think before answering with Qwen3 4B, describe a photo with a vision model, run a web page that a model wrote, and share a model with another app.

A second set of machines runs the newest kinds of model from start to finish: an omni model that is given a recording, a picture and a video; Kokoro speech; a FLUX.2 picture and a FLUX.2 edit; and, where there is enough memory, a Z-Image picture, Gemma 4 with a picture and a recording, a speed file, a Wan 2.2 video made from a photo and a short YuE2 song. [Supported models](MODELS.md) lists which families we have run and which follow the engine's documentation only.

The Mac app is also checked by hand on an M2 Pro with 16 GB.

## Measured on an M2 Pro with 16 GB

|                                                  |                           |
| ------------------------------------------------ | ------------------------- |
| First words when a chat is opened and used       | 0.2 seconds               |
| Qwen2.5 1.5B                                     | About 115 tokens a second |
| A 512 × 512 image with Stable Diffusion 1.5      | About 13 seconds          |
| A 3D model from one photo with TripoSR           | About 8 seconds           |
| Interface while text streams or an image is made | 120 frames a second       |

## Not tested yet

- macOS 14. Ultra is built to run on it, but we have no machine to check it on.
- Graphics cards on Windows and Linux. Ultra uses Vulkan when it finds it and otherwise the processor.
- SDXL checkpoints and gated downloads.
- Model families marked "Not yet" in [Supported models](MODELS.md).
- Screen readers.
