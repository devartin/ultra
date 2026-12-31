<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/icon-dark.png"><img src="docs/media/icon.png" width="112" alt=""></picture>

# Ultra

**A free AI studio that runs on your own computer.**<br>
Say what you want. Ultra picks the model, fetches it, and does the rest.<br>
No account, no subscription, and nothing you type leaves your machine.

[![Release](https://img.shields.io/github/v/release/devartin/ultra?color=151515&label=release)](https://github.com/devartin/ultra/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/devartin/ultra/build.yml?branch=main&color=151515&label=build)](https://github.com/devartin/ultra/actions/workflows/build.yml)
[![License](https://img.shields.io/badge/license-GPL--3.0-151515)](LICENSE)
![Platforms](https://img.shields.io/badge/runs%20on-macOS%20%7C%20Windows%20%7C%20Linux-151515)

[**Download**](#download) &nbsp;&nbsp; [What it does](#what-it-does) &nbsp;&nbsp; [What you need](#what-you-need) &nbsp;&nbsp; [Privacy](#privacy) &nbsp;&nbsp; [Build it yourself](#build-it-yourself)

<img src="docs/media/hero.webp" width="960" alt="Typing a request on Home. The panel turns from blue to orange as Ultra works out that you want a picture, then the picture takes shape.">

</div>

## Download

|                                           | Get it                                                                                          | Opening it the first time                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS** 26 or later, Apple Silicon      | [**Mac download**](https://github.com/devartin/ultra/releases/latest) (`.dmg`)                  | Drag Ultra to Applications and open it. If macOS blocks it, go to **System Settings → Privacy & Security** and choose **Open Anyway**. |
| **Windows** 10 or 11, 64-bit              | [**Windows download**](https://github.com/devartin/ultra/releases/latest) (`.exe`)              | If SmartScreen appears, choose **More info**, then **Run anyway**.                                                                     |
| **Linux** Ubuntu 24.04 or similar, 64-bit | [**Linux download**](https://github.com/devartin/ultra/releases/latest) (`.deb` or `.AppImage`) | Prefer the `.deb` on Ubuntu and Debian. It sets up the sandbox for you.                                                                |

The apps are not signed with a paid developer certificate, which is why your system asks. Every release lists SHA-256 checksums, and all of them are built in public by [GitHub Actions](https://github.com/devartin/ultra/actions/workflows/build.yml).

There is nothing to set up. Type a question or drop in a file, and Ultra downloads what it needs the first time, then carries on with what you asked. After that, everything works offline.

## What it does

<table>
<tr>
<td width="50%" valign="top">

### One conversation for everything

Ask a question, then say "draw it". The box changes colour to show what you will get, and the picture appears in the chat. Add PDFs, Word files or notes, and see which passages each answer used.

</td>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/chat-dark.webp"><img src="docs/media/chat.webp" alt="A chat with a picture made inside the conversation"></picture>
</td>
</tr>
<tr>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/image-dark.webp"><img src="docs/media/image.webp" alt="The image studio showing a finished lighthouse photo, earlier results and the prompt bar"></picture>
</td>
<td width="50%" valign="top">

### Watch it take shape

See the real picture form as it is made. Then paint over any part to change it, remix it, cut out the subject, or turn it into 3D.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Find the right model

Search Hugging Face by task. Ultra shows how much memory each model needs, hides chat models your computer can't run, picks the best version, and fetches any helper files with it.

</td>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/models-dark.webp"><img src="docs/media/models.webp" alt="Coding models listed with memory bars marked Runs well or Tight fit"></picture>
</td>
</tr>
<tr>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/tools-dark.webp"><img src="docs/media/tools.webp" alt="The toolbox: compare models, remove a background, use in other apps, ask your documents"></picture>
</td>
<td width="50%" valign="top">

### Do more with it

Compare up to four models side by side with their real speed. Share one with your editor and scripts through a private, OpenAI-compatible address. Or press a shortcut in any app to ask Ultra from there.

</td>
</tr>
</table>

| Studio     | Starts with                                                                                                                                                                                  |      Download |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------: |
| **Chat**   | [Qwen3 4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF), or [Qwen2.5 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) with less than 16 GB of memory                              | 2.5 or 1.1 GB |
| **Image**  | [FLUX.2 klein](https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF), or [Stable Diffusion 1.5](https://huggingface.co/Comfy-Org/stable-diffusion-v1-5-archive) with less than 16 GB of memory | 5.3 or 2.1 GB |
| **Video**  | [Wan 2.2 5B](https://huggingface.co/QuantStack/Wan2.2-TI2V-5B-GGUF), or [Wan 2.1 1.3B](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged) with less than 16 GB of memory           | 8.5 or 6.8 GB |
| **3D**     | [TripoSR](docs/MESH.md), from a single photo                                                                                                                                                 |        520 MB |
| **Voice**  | [Kokoro](https://huggingface.co/ggml-org/Kokoro-82M-GGUF), your system's voices, or [ZONOS3-Mini](docs/ZONOS.md) to match a voice                                                            |        270 MB |
| **Listen** | [Whisper small](https://huggingface.co/Systran/faster-whisper-small), in almost any language                                                                                                 |        700 MB |

### It does the work, not just the talking

|                       |                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Exact answers**     | Sums, dates and conversions are worked out with real code in a sealed sandbox, not guessed.                                                  |
| **Your spreadsheets** | Drop in a CSV and ask for totals, averages or the biggest month.                                                                             |
| **Checked facts**     | Switch on the little book and Ultra looks things up on Wikipedia first, with links to what it read. It is off until you turn it on.          |
| **Web pages**         | With the book on, paste a link and ask about it.                                                                                             |
| **The right model**   | Attach a photo, a recording or a video, and Ultra uses a model that can see or hear it. If you don't have one, it gets one and then answers. |

### Nothing downloaded twice

Already use LM Studio, Ollama, Jan or Hugging Face? Ultra finds those models and uses the same files, so they take no extra space.

### Looks, in one tap

<img src="docs/media/looks.webp" width="960" alt="The same fox drawn fifteen ways: photo, film, noir, watercolour, oil, ink, comic, anime, clay, pixel art, 3D, isometric, paper cut, sticker and poster">

One sentence, fifteen looks. Each was drawn by FLUX.2, the picture model Ultra gets for you. They work with every picture model, and in Video too. If you have your own LoRA style files, add those too.

### Works with the newest models

|                      |                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Omni chat**        | Give a model like Gemma 4 a picture, a recording or a video, and ask about it.                                                                      |
| **Pictures**         | FLUX.2 and FLUX 3, Z-Image, Qwen-Image 2.1, Krea 2, ERNIE-Image, MOSS Image, MiniMax H3 and more. Several can edit a photo from plain instructions. |
| **Video**            | Wan 2.2, LTX 2.5 and MiniMax H3. Most can start from a photo, and some add sound.                                                                   |
| **Speech and songs** | Kokoro's many voices, voice matching, and YuE2, which sings your lyrics.                                                                            |

These come in several parts. Ultra knows which, downloads them together and picks the right settings. See [every supported model](docs/MODELS.md), and which ones we have run ourselves.

### Talk, out loud

<img src="docs/media/talk.webp" width="960" alt="The Talk screen. The word Listening fills the window, and its letters swell with the voice being heard.">

Press **Talk** and have a conversation. Ultra listens, thinks and answers in speech, and you can interrupt whenever you like. The same engine takes dictation in any chat, and turns recordings, meetings and videos into text with timestamps and subtitles.

### Run what it writes

Ask for a web page, a chart or a small game, then press **Run it**. It opens right in the chat, sealed off from the internet and your files.

## Simple on top, busy underneath

You see one box. Behind it, Ultra:

- **Works out what you want** as you type, on your computer, and always lets you overrule it.
- **Chooses the model** by what your message needs and what your computer can run.
- **Tests speed files.** Some models come with a small extra file that can make them faster. Ultra times it on your computer once and only uses it if it helps.
- **Starts loading the model** when you arrive, so the first words come quickly.
- **Keeps long conversations in mind** by taking its own notes when they outgrow the model's memory.
- **Remembers what you ask it to**, in a list you can read and edit in Settings.
- **Fills in what "it" means.** "Now paint it in winter" uses the conversation to write the full description.
- **Branches when you edit.** Changing an earlier message starts a new version and leaves the original alone.
- **Shares memory between engines**, so a chat model steps aside when a picture needs the room.

## What you need

|              | Works                                      | Comfortable                                                         |
| ------------ | ------------------------------------------ | ------------------------------------------------------------------- |
| **Memory**   | 8 GB, with small models                    | 16 GB or more                                                       |
| **Graphics** | None. Everything can run on the processor. | Apple Silicon, or a card with Vulkan drivers (NVIDIA, AMD or Intel) |
| **Disk**     | About 2 GB with the smallest chat model    | 18 GB for all six studios                                           |

Small models make mistakes. For better answers, open **Models → Recommended** and choose the largest one marked **Runs well**.

Video is slow. On an M2 Pro with 16 GB, [this one-second clip](docs/examples/sailboat.webm) took about three minutes.

## Privacy

- Prompts, files, chats and results stay in one folder on your computer.
- There is no telemetry, and no account.
- The microphone is used only while you dictate, record or talk, and sound is turned into text on your computer.
- Ultra uses the network to search and download models, to install optional engines, and when you press **Check for updates**.
- Looking things up is off by default. When it is on, the search words go to Wikipedia, and links you paste are opened. Nothing else leaves.
- Sharing a model accepts connections from your own computer only, and needs your key.
- Ultra downloads models from Hugging Face and verifies each file. Use models you trust, and check their licenses.

To erase everything, delete the folder that **Settings → Open models** shows, one level up.

## Shortcuts

Use <kbd>Ctrl</kbd> in place of <kbd>⌘</kbd> on Windows and Linux.

|                                                                                     |                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------- |
| <kbd>⌘</kbd> <kbd>K</kbd>                                                           | Search everything                                       |
| <kbd>⌘</kbd> <kbd>N</kbd>                                                           | New chat                                                |
| <kbd>⌘</kbd> <kbd>1</kbd> to <kbd>6</kbd>                                           | Chat, Image, Video, 3D, Voice, Listen                   |
| <kbd>⌘</kbd> <kbd>,</kbd>                                                           | Settings                                                |
| <kbd>⌥</kbd> <kbd>Space</kbd>, or <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd> | Quick Ask from any app, once you turn it on in Settings |

## Build it yourself

You need [Node.js](https://nodejs.org) 22.12 or later.

```sh
git clone https://github.com/devartin/ultra.git
cd ultra
npm ci
npm run vendor
npm start
```

`npm run vendor` downloads the pinned engines for your system and checks them. The [build guide](docs/BUILD.md) covers the speech engine, tests and installers.

<details>
<summary><b>How it is put together</b></summary>

| Folder    | What is inside                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------- |
| `src`     | The interface, in React. All motion lives in `motion.jsx`, and all colour and type in `style.css`. |
| `backend` | The Electron main process: job queue, model downloads, documents, and one adapter for each engine. |
| `scripts` | Engine downloads, packaging, and `smoke.mjs`, which drives the finished app through every studio.  |
| `tests`   | Fast offline tests.                                                                                |

</details>

More guides: [workflow engine](docs/ENGINE.md), [ComfyUI workflows](docs/COMFY.md), [community projects](docs/EPISODE.md), and [what has been tested](docs/VERIFICATION.md).

## Thanks

Ultra stands on [llama.cpp](https://github.com/ggml-org/llama.cpp), [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp), [ZONOS3-Mini](https://github.com/Zyphra/ZONOS3-Mini), [TripoSR](https://github.com/VAST-AI-Research/TripoSR), [faster-whisper](https://github.com/SYSTRAN/faster-whisper), [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN), [ComfyUI](https://github.com/comfyanonymous/ComfyUI), [uv](https://github.com/astral-sh/uv), [Electron](https://www.electronjs.org), [React](https://react.dev), [three.js](https://threejs.org) and [Archivo](https://github.com/Omnibus-Type/Archivo).

## License

[GPL-3.0](LICENSE). Bundled engines keep their own licenses, which ship inside the app. Models are downloaded separately and have their own terms.
