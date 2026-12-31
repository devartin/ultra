# Models Ultra can use

Ultra reads a model's own files to work out what it can do, so most new releases work the day they appear. Search in **Models**, press **Download**, and Ultra brings any helper files the model needs.

## Chat, vision and omni

Any GGUF model whose design [llama.cpp](https://github.com/ggml-org/llama.cpp) `b13800` supports. Models that need a newer engine are hidden, and Ultra tells you why if you open one.

If the model comes with a vision or audio part, Ultra downloads it too and marks the model **sees**, **hears** or both.

| You attach | What the model gets                                                    | Works with       |
| ---------- | ---------------------------------------------------------------------- | ---------------- |
| Pictures   | Up to eight                                                            | Models that see  |
| Sound      | Up to two minutes                                                      | Models that hear |
| Video      | Three to eight frames in order, plus the soundtrack if the model hears | Models that see  |

Ultra can get either of these for you the first time you attach something: [Gemma 4 E4B](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF) (sees and hears, 6 GB) and [LFM3 Omni 2B](https://huggingface.co/ggml-org/LFM3-Omni-2B-GGUF) (sees and hears, 1.6 GB).

### Speed files

Some models have a small extra file, called a draft, MTP, DFlash or EAGLE file, that guesses ahead so answers arrive sooner. When a model's publisher offers one, Ultra downloads it with the model. While you are away it times the model with and without the file on your computer, and keeps whichever is faster.

### Models from other apps

**Models > Installed** finds chat models that LM Studio, Ollama, Hugging Face tools, Jan and Msty have already downloaded. Using one takes no extra space when both apps are on the same drive.

## Pictures

Single-file Stable Diffusion 1.5 and SDXL checkpoints work on their own. The families below come in parts. Ultra recognises them by name, downloads the parts and sets the right steps and guidance. "Helper files" are shared, so a second model often needs far less.

| Family               | Helper files | What it does                               | Run by us |
| -------------------- | -----------: | ------------------------------------------ | --------- |
| Z-Image Turbo        |       2.8 GB | Text to image                              | Yes       |
| Z-Image              |       2.8 GB | Text to image                              | Not yet   |
| FLUX.2 klein         |       2.8 GB | Text to image, and edits from instructions | Yes       |
| FLUX.2 klein base    |       2.8 GB | Text to image, and edits from instructions | Not yet   |
| FLUX.2 klein 9B      |       5.4 GB | Text to image, and edits from instructions | Not yet   |
| FLUX.2 klein base 9B |       5.4 GB | Text to image, and edits from instructions | Not yet   |
| FLUX.2 dev           |      14.7 GB | Text to image, and edits from instructions | Not yet   |
| FLUX 3 klein         |       2.8 GB | Text to image, and edits from instructions | Not yet   |
| FLUX 3 klein base    |       2.8 GB | Text to image, and edits from instructions | Not yet   |
| Qwen-Image 2.1 Turbo |       6.5 GB | Text to image, and edits from instructions | Not yet   |
| Qwen-Image 2.1       |       6.5 GB | Text to image, and edits from instructions | Not yet   |
| Qwen-Image           |       4.9 GB | Text to image                              | Not yet   |
| Qwen-Image Edit 2511 |       6.3 GB | Edits a picture from instructions          | Not yet   |
| Qwen-Image Edit      |       6.3 GB | Edits a picture from instructions          | Not yet   |
| Krea 2 Turbo         |       2.8 GB | Text to image                              | Not yet   |
| ERNIE-Image Turbo    |       2.5 GB | Text to image                              | Not yet   |
| Ideogram 4.6         |       5.4 GB | Text to image                              | Not yet   |
| MOSS Image           |       6.0 GB | Text to image                              | Not yet   |
| Chroma               |       3.2 GB | Text to image                              | Not yet   |
| LongCat Image        |       5.0 GB | Text to image                              | Not yet   |
| MiniMax H3 Image     |      19.4 GB | Text to image, and edits from instructions | Not yet   |
| FLUX.1 Kontext       |       3.5 GB | Edits a picture from instructions          | Not yet   |
| FLUX.1 schnell       |       3.5 GB | Text to image                              | Not yet   |
| FLUX.1 dev           |       3.5 GB | Text to image                              | Not yet   |

### Looks and style files

The fifteen looks are descriptions added to your prompt, so they work with every picture model. For a specific style, download a LoRA style file that matches your model, then choose it under **Exact settings**.

## Video

| Family                     | Helper files | What it does                              | Run by us |
| -------------------------- | -----------: | ----------------------------------------- | --------- |
| Wan 2.1                    |       3.9 GB | Text to video                             | Yes       |
| Wan 2.1 photo to video     |       5.2 GB | Needs a starting picture                  | Not yet   |
| Wan 2.2 14B                |       3.9 GB | Text to video                             | Not yet   |
| Wan 2.2 14B photo to video |       3.9 GB | Needs a starting picture                  | Not yet   |
| LTX 2.5 with sound         |      28.1 GB | Can start from a picture. Makes sound too | Not yet   |
| LTX 2.5 dev with sound     |      28.1 GB | Can start from a picture. Makes sound too | Not yet   |
| LTX 2.3 with sound         |      11.4 GB | Can start from a picture. Makes sound too | Not yet   |
| LTX 2.3 dev with sound     |      11.4 GB | Can start from a picture. Makes sound too | Not yet   |
| MiniMax H3 with sound      |      24.0 GB | Can start from a picture. Makes sound too | Not yet   |
| Wan 2.2 5B                 |       5.1 GB | Can start from a picture                  | Yes       |

"Not yet" means the recipe follows the [engine's own documentation](https://github.com/leejet/stable-diffusion.cpp/tree/master/docs/models) and every file has been checked, but we have not run that model from start to finish. If one gives you trouble, [tell us](https://github.com/devartin/ultra/issues/new/choose).

## Speech and songs

| Family                                                         | What it does                                                                                | Run by us |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------- |
| Your system's voices                                           | Reads text aloud                                                                            | Yes       |
| [ZONOS3-Mini](ZONOS.md)                                        | Natural speech, and matches a voice you have permission to use                              | Yes       |
| [Kokoro](https://huggingface.co/ggml-org/Kokoro-82M-GGUF)      | Many voices in 270 MB. Once installed, Ultra also uses it to read answers aloud and to talk | Yes       |
| [YuE2](https://huggingface.co/ggml-org/YuE2-3B-GGUF)           | Sings your lyrics. Licensed for non-commercial use                                          | Yes       |
| Other speech models that llama.cpp supports, such as Qwen3-TTS | Speech, and voice matching where the model offers it                                        | Not yet   |

## Listening

[Whisper small](https://huggingface.co/Systran/faster-whisper-small), in almost any language.

## 3D

[TripoSR](MESH.md) is built in. [TRELLIS](TRELLIS.md) and Hunyuan3D work through a separate engine.

## Not supported yet

- Models made only for ComfyUI nodes, which need the [workflow engine](COMFY.md).
- Control, VACE and speech-to-video add-ons, and more than one style file at a time.
- Any file that Hugging Face keeps behind an approval form, until you add your own token in Settings.
