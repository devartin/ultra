# Security

Please report security problems privately through [GitHub's advisory form](https://github.com/devartin/ultra/security/advisories/new), not in a public issue. Include the version, your system and the steps to reproduce it.

Only the latest release receives fixes.

## How Ultra limits risk

- The interface runs sandboxed, without access to Node.js, and cannot open other websites.
- Pages opened with **Run it** are sealed off from the network, your files and the rest of Ultra.
- Models come from Hugging Face and are checked against its published hashes. Optional tools come from GitHub and the Python Package Index, at pinned versions with known hashes.
- Local engines listen on your own computer only. Ultra's own engines need a random key. The optional ComfyUI engine has no key, so other programs on your computer can use it while it runs.
- Hugging Face tokens stay in memory and are gone when you quit.
- Code that a model runs to work something out is sealed in its own window with no network, no files and an eight second limit.
- Looking things up is off until you turn it on. Ultra then talks to Wikipedia, and opens only links you typed yourself, never addresses on your own network.

Model files, ComfyUI extensions and community projects come from other people. Install the ones you trust.
