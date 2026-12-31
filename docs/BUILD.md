# Building Ultra

You need Node.js 22.12 or later and npm. macOS builds need macOS 26 on Apple Silicon and Apple's Command Line Tools. The dark version of the icon also needs Xcode; without it, the app keeps the light icon. The speech engine also needs CMake, Git and a C++ compiler.

## Run from source

```sh
npm ci
npm run vendor
npm start
```

`npm run vendor` downloads llama.cpp, stable-diffusion.cpp and uv for your system. Each file is pinned to a version and a SHA-256 checksum in [vendor.mjs](../scripts/vendor.mjs).

To include ZONOS3-Mini speech, build its command line tool once. Without it, everything else still works.

```sh
node backend/zonos/build.mjs
```

## Test

```sh
npm test
npm run build
npm run smoke
```

`npm test` is fast and works offline. `npm run smoke` opens the real app in a temporary profile, downloads a small model, and checks chat, documents, voice and sharing. To cover images, natural speech, background removal and 3D as well, which downloads about 4 GB, run:

```sh
node scripts/smoke.mjs "" --full
```

## Package

```sh
npm run dist
```

| System  | Result in `release`                 |
| ------- | ----------------------------------- |
| macOS   | `Ultra.app`, a DMG and its checksum |
| Windows | An installer and a portable ZIP     |
| Linux   | A `.deb` and an AppImage            |

Each system builds its own installer. [The build workflow](../.github/workflows/build.yml) does this for Windows and Linux, installs the result, and runs the full smoke test against it.

The Mac app has an ad hoc signature, and the Windows installer is unsigned. Public distribution without a warning needs paid certificates from Apple and a Windows certificate authority.
