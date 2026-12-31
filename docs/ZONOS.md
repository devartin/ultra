# ZONOS3-Mini in Ultra

Choose **ZONOS3-Mini** in the voice studio and install its model pack. The download is 1.16 GB. It includes the quantized backbone, compact decoder, speaker encoder and four tiny voice embeddings. Once installed, speech runs locally on the Mac CPU without a network connection, Python, FFmpeg or another app.

## Creating speech

1. Type up to 1,000 characters. Spell out numbers, abbreviations and dates as you want them pronounced. This build uses the direct synthesis path and skips the upstream server’s text normalization.
2. Choose Savannah, Wyatt, Imogen or Cillian. To condition speech on an authorized recording instead, attach a WAV, MP3, M4A, FLAC or AIFF file of up to 20 MB. The engine reads at most 60 seconds. Use a short clean recording of one speaker and confirm you have permission.
3. Generate a WAV file. Ultra splits longer text into short passages and joins the 44.1 kHz mono PCM audio. Prosody may change across passage boundaries. If the decoder reaches its time limit, try shorter sentences.

A reference recording is decoded through macOS Core Audio in a private temporary folder. The voice runner removes its scratch files on normal completion, error or cancellation. The output WAV, script and generation settings are retained in Ultra’s local history. Use only voices you have the right to use.

## Implementation and reproducibility

- The [Zyphra model files](https://huggingface.co/Zyphra/ZONOS3-Mini/tree/8843977b1f3340c2bd8d7082692809ad5189e33c/gguf) are downloaded into the standard Ultra library under `models/Zyphra/ZONOS3-Mini/gguf`. Setup uses the pinned revision, checks file hashes and resumes unfinished transfers. Remove model files from Ultra’s library to reclaim space. Re-run setup to restore missing components.
- The bundled native executable is based on [Zyphra’s ggml CLI](https://github.com/Zyphra/ZONOS3-Mini/tree/9d9dfaae33f8b8303f22966e7b047fb976f261b2/servers/ggml). The standalone CLI targets macOS 13.3 or later on Apple Silicon. The full Ultra app requires macOS 26 or later. It replaces the external decoder with Core Audio, receives text through stdin, and excludes the HTTP server. See [native component notices](../backend/zonos/bin/NOTICES.txt).
- To rebuild the native CLI on Apple Silicon, install the Xcode Command Line Tools, CMake and Node.js 22. Run `node backend/zonos/build.mjs` from the project root. The build fetches the pinned source and ggml dependency under `output/zonos`, compiles the executable, signs it locally and regenerates notices.
- Run the offline validation suite with `node --test tests/zonos.test.mjs`. To include actual preset and synthetic-reference speech, set `ULTRA_ZONOS_TEST_ROOT` to an Ultra data folder with the complete model pack. The test needs no network, saves audio to temporary storage and removes it on completion.

The [model card](https://huggingface.co/Zyphra/ZONOS3-Mini) lists the weights under Apache 2.0. This integration exposes speech and speaker conditioning. The upstream voice editor, individual-word steering and dubbing features are outside this build.

## Rebuilding the bundled files

Run this from the Ultra project folder on a developer Mac with CMake, Node.js 22.12 or newer and the Xcode Command Line Tools installed.

```sh
node backend/zonos/build.mjs
codesign --verify --strict backend/zonos/bin/zonos3-cli
node --test tests/zonos.test.mjs
```

This rebuilds both `backend/zonos/bin/zonos3-cli` and `backend/zonos/bin/NOTICES.txt`. End users need no build tools. To test an installed pack, run the following command with the app's default data path.

```sh
ULTRA_ZONOS_TEST_ROOT="$HOME/Library/Application Support/Ultra" node --test tests/zonos.test.mjs
```
