# Security

Please report security problems privately through [GitHub's advisory form](https://github.com/devartin/ultra/security/advisories/new), not in a public issue. Include the version, your system and the steps to reproduce it.

Only the latest release receives fixes.

## How Ultra limits risk

- The interface runs sandboxed, without access to Node.js, and cannot open other websites.
- Downloads come from Hugging Face only and are checked against published hashes.
- Local engines listen on your own computer only and need a random key.
- Hugging Face tokens stay in memory and are gone when you quit.

Model files, ComfyUI extensions and community projects come from other people. Install the ones you trust.
