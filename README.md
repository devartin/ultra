<div align="center">

<img src="docs/media/icon.png" width="112" alt="">

# Ultra

**A free AI studio that runs on your own computer.**<br>
Chat, images, video, speech and 3D. No account, no subscription, and nothing you type leaves your machine.

[![Release](https://img.shields.io/github/v/release/devartin/ultra?color=151515&label=release)](https://github.com/devartin/ultra/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/devartin/ultra/build.yml?branch=main&color=151515&label=build)](https://github.com/devartin/ultra/actions/workflows/build.yml)
[![License](https://img.shields.io/badge/license-GPL--3.0-151515)](LICENSE)
![Platforms](https://img.shields.io/badge/runs%20on-macOS%20%7C%20Windows%20%7C%20Linux-151515)

[**Download**](#download) &nbsp;&nbsp; [What it does](#what-it-does) &nbsp;&nbsp; [What you need](#what-you-need) &nbsp;&nbsp; [Privacy](#privacy) &nbsp;&nbsp; [Build it yourself](#build-it-yourself)

<img src="docs/media/hero.webp" width="960" alt="Choosing a studio, describing a lighthouse at dusk, and watching the image sharpen from blocks of light into a finished picture">

</div>

## Download

| | Get it | Opening it the first time |
| --- | --- | --- |
| **macOS** 26 or later, Apple Silicon | [`Ultra-1.5.0-mac-arm64.dmg`](https://github.com/devartin/ultra/releases/download/v1.5.0/Ultra-1.5.0-mac-arm64.dmg) | Drag Ultra to Applications and open it. If macOS blocks it, go to **System Settings → Privacy & Security** and choose **Open Anyway**. |
| **Windows** 10 or 11, 64-bit | [`Ultra-1.5.0-windows-x64-setup.exe`](https://github.com/devartin/ultra/releases/download/v1.5.0/Ultra-1.5.0-windows-x64-setup.exe) | If SmartScreen appears, choose **More info**, then **Run anyway**. |
| **Linux** Ubuntu 24.04 or similar, 64-bit | [`.deb`](https://github.com/devartin/ultra/releases/download/v1.5.0/Ultra-1.5.0-linux-x64.deb) or [`.AppImage`](https://github.com/devartin/ultra/releases/download/v1.5.0/Ultra-1.5.0-linux-x64.AppImage) | Prefer the `.deb` on Ubuntu and Debian. It sets up the sandbox for you. |

The apps are not signed with a paid developer certificate, which is why your system asks. Every release lists SHA-256 checksums, and the Windows and Linux files are built in public by [GitHub Actions](https://github.com/devartin/ultra/actions/workflows/build.yml).

Then pick a studio, choose **Get** to download its model once, and start. After that it works offline.

## What it does

<table>
<tr>
<td width="50%" valign="top">

### Talk it through

Chat with open models, and add PDFs, Word files or notes. Answers list the passages they came from. Choose a role such as writer, coder or tutor, or write your own.

</td>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/chat-dark.webp"><img src="docs/media/chat.webp" alt="A chat answering from an attached field guide, with the source passage open below the answer"></picture>
</td>
</tr>
<tr>
<td width="50%">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/image-dark.webp"><img src="docs/media/image.webp" alt="The image studio showing a finished lighthouse photo, earlier results and the prompt bar"></picture>
</td>
<td width="50%" valign="top">

### Picture it

Describe a scene, remix a photo, make up to four at once, or lift a subject off its background. Send any result straight to 3D.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Find the right model

Search Hugging Face by task. Ultra shows how much memory each chat model needs, hides the ones your computer can't run, and picks the best version for you.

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

Compare up to four models side by side with their real speed. Or share a model with your editor and scripts through a private, OpenAI-compatible address on your own machine.

</td>
</tr>
</table>

| Studio | Starts with | Download |
| --- | --- | ---: |
| **Chat** | [Qwen2.5 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF), or a larger model such as Qwen3 8B | 1.1 GB |
| **Image** | [Stable Diffusion 1.5](https://huggingface.co/Comfy-Org/stable-diffusion-v1-5-archive), plus most single-file SD and SDXL checkpoints | 2.1 GB |
| **Video** | [Wan 2.1 1.3B](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged) | 6.8 GB |
| **3D** | [TripoSR](docs/MESH.md), from a single photo | 520 MB |
| **Voice** | Your system's voices, or [ZONOS3-Mini](docs/ZONOS.md) | 1.2 GB |

## What you need

| | Works | Comfortable |
| --- | --- | --- |
| **Memory** | 8 GB, with small models | 16 GB or more |
| **Graphics** | None. Everything can run on the processor. | Apple Silicon, or a card with Vulkan drivers (NVIDIA, AMD or Intel) |
| **Disk** | About 2 GB with the smallest chat model | 15 GB for all five studios |

Small models make mistakes. For better answers, open **Models → Recommended** and choose the largest one marked **Runs well**.

Video is slow. On an M2 Pro with 16 GB, [this one-second clip](docs/examples/sailboat.webm) took about three minutes.

## Privacy

- Prompts, files, chats and results stay in one folder on your computer.
- There is no telemetry, and no account.
- Ultra uses the network to search and download models, to install optional engines, and when you press **Check for updates**.
- Sharing a model accepts connections from your own computer only, and needs your key.
- Ultra downloads models from Hugging Face and verifies each file. Use models you trust, and check their licenses.

To erase everything, delete the folder that **Settings → Open models** shows, one level up.

## Shortcuts

Use <kbd>Ctrl</kbd> in place of <kbd>⌘</kbd> on Windows and Linux.

| | |
| --- | --- |
| <kbd>⌘</kbd> <kbd>K</kbd> | Search everything |
| <kbd>⌘</kbd> <kbd>N</kbd> | New chat |
| <kbd>⌘</kbd> <kbd>1</kbd> to <kbd>5</kbd> | Chat, Image, Video, 3D, Voice |
| <kbd>⌘</kbd> <kbd>,</kbd> | Settings |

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

| Folder | What is inside |
| --- | --- |
| `src` | The interface, in React. All motion lives in `motion.jsx`, and all colour and type in `style.css`. |
| `backend` | The Electron main process: job queue, model downloads, documents, and one adapter for each engine. |
| `scripts` | Engine downloads, packaging, and `smoke.mjs`, which drives the finished app through every studio. |
| `tests` | Fast offline tests. |

</details>

More guides: [workflow engine](docs/ENGINE.md), [ComfyUI workflows](docs/COMFY.md), [community projects](docs/EPISODE.md), and [what has been tested](docs/VERIFICATION.md).

## Thanks

Ultra stands on [llama.cpp](https://github.com/ggml-org/llama.cpp), [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp), [ZONOS3-Mini](https://github.com/Zyphra/ZONOS3-Mini), [TripoSR](https://github.com/VAST-AI-Research/TripoSR), [ComfyUI](https://github.com/comfyanonymous/ComfyUI), [uv](https://github.com/astral-sh/uv), [Electron](https://www.electronjs.org), [React](https://react.dev), [three.js](https://threejs.org) and [Archivo](https://github.com/Omnibus-Type/Archivo).

## License

[GPL-3.0](LICENSE). Bundled engines keep their own licenses, which ship inside the app. Models are downloaded separately and have their own terms.
