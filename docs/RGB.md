# RGB MoCap on Apple Silicon

Ultra can install and launch the experimental [RGB MoCap macOS port](https://github.com/toyxyz/toyxyz_RGBMocap/blob/ada9d9b88e113c6366fb555c829c80670b00f0b2/docs/MACOS.md). It opens its own desktop window. You choose the video, models, processing options and exports there.

## Before you install

- Allow about 1.2 GB of downloads and at least 9 GB free for setup. Models and projects require additional space. Upstream estimates roughly 15 GiB for GVHMR with all its add-ons.
- Ultra checks for an Apple Silicon Mac, FFmpeg and FFprobe. It searches the standard system, Homebrew and `/usr/local/bin` directories. The project also recommends Apple's Command Line Tools, CMake 3.24+ and Git for source work. The pinned archive contains a prebuilt arm64 motion-correction module.
- Review the project's [third-party notices](https://github.com/toyxyz/toyxyz_RGBMocap/blob/ada9d9b88e113c6366fb555c829c80670b00f0b2/THIRD_PARTY_NOTICES.md) before installing. Its original code is MIT-licensed. GVHMR, ExMR and FootMR have educational, research and nonprofit restrictions. Other dependencies and checkpoints have separate terms. Confirm that your intended use is permitted.

Choose **Install RGB MoCap** and confirm to run the upstream installer. Ultra checks the pinned source archive's SHA-256 before extraction. The installer provisions private Python 3.10 and 3.12 environments, six runtime groups, support files and auxiliary data. Installation requires internet access. It does not sign in to providers, accept model agreements or send your videos to a remote inference service.

## First capture

1. Choose **Start RGB MoCap**. Select a body model in its desktop window and open [Model Manager](https://github.com/toyxyz/toyxyz_RGBMocap/blob/ada9d9b88e113c6366fb555c829c80670b00f0b2/docs/USER_GUIDE.md#prepare-models).
2. Use **Auto Download** where available. For registered or gated assets, use **Manual Download** and **Import** with files obtained through your own account. Examples include [SMPL-X](https://smpl-x.is.tue.mpg.de/modellicense.html) for GVHMR and ExMR, [MANO or SMPL-H](https://mano.is.tue.mpg.de/license.html) for certain hand or body workflows, and gated Hugging Face checkpoints. Google Drive limits can also require manual import.
3. Start with a short, well-lit clip of one person in full view. Select the subject, run reconstruction and inspect tracking in the viewport before processing a longer clip. Keep projects and model files local and use footage you have permission to process.
4. Plain FBX and BVH export work independently. Compatibility FBX, Blender projects and character retargeting require a separate Blender installation. Use `/Applications/Blender.app` for automatic discovery.

The port uses Apple's MPS GPU backend and has limited upstream testing. Moving-camera and multi-subject jobs can take substantial time and memory. Avoid concurrent large generations on low-memory Macs. MAMMA, PromptHMR, GEM-X, the Unreal Live Link sender and MAMMA gravity alignment are unavailable in the documented macOS build.

## Storage and recovery

The managed workspace is `~/Library/Application Support/Ultra/engines/RGBMoCap`. Its default `models` and `projects` directories belong to RGB MoCap. The launch log is `.ultra-launch.log`, and setup logs are under `.setup/logs`. Close the RGB MoCap window separately when done. Its running indicator tracks launches from the current Ultra session.

After an interrupted setup, use **Install RGB MoCap** again to resume the project's verification and repair process. Ultra leaves unrelated installations untouched. Avoid editing or updating the managed checkout in place. Back up projects and models before moving the workspace.

## Verification

On an Apple M2 Pro running macOS 27.3.1, Ultra's managed setup completed in about three minutes. The installer verified all six runtime groups and reported 70,120 checked files. The disposable installation occupied about 5 GiB before models. Times and storage vary by machine and network.

The installed Python 3.10.22 environment loaded PySide6 6.8.3, Torch 2.7.1 and native motion correction. The offline GVHMR CLI check confirmed the runtime and reported six missing model assets, as expected before Model Manager setup. A launcher fixture tested process startup. The actual desktop window and video reconstruction remain untested.
