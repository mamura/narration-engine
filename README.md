# Narration Engine

A provider-agnostic text-to-speech engine built with TypeScript and Node.js for expressive, natural-sounding narration.

> **Status:** Experimental - Early development.

## Overview

Narration Engine is an experimental project focused on generating
high-quality narration through different text-to-speech providers.

The project originated from the need to produce natural, expressive,
and consistent voiceovers for technology-related audiovisual content.

Its initial focus is Brazilian Portuguese (pt-BR), with the possibility
of supporting additional languages in the future.

## Goals

- Generate natural and expressive narration.
- Support multiple text-to-speech providers.
- Maintain consistent vocal identities.
- Control speech delivery, pacing, and expressiveness.
- Monitor usage, quotas, and generation costs.
- Provide both a programmatic API and a command-line interface.
- Enable integration with audiovisual production workflows.

## Design Principles

- **Provider independence** - Keep provider-specific implementations
  isolated from the core engine.
- **Incremental development** - Introduce abstractions as requirements
  become clearer.
- **Cost awareness** - Make resource consumption and generation costs
  transparent.
- **Reproducibility** - Preserve generation parameters and metadata.
- **Simplicity** - Minimize dependencies and unnecessary complexity.
- **Compliance** - Respect provider quotas, licensing, and usage policies.

## Technology Stack

- Node.js
- TypeScript
- Google Gen AI SDK

## Local Installation (WSL2 Ubuntu)

Use Node.js 26 and npm 11 or later inside WSL. The CLI executes TypeScript
natively; no build step or global npm installation is required.

From your existing repository checkout:

```bash
nvm use 26
npm ci
chmod +x src/cli/main.ts
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/src/cli/main.ts" "$HOME/.local/bin/narration-engine"
export PATH="$HOME/.local/bin:$PATH"
```

The link command intentionally fails if the destination already exists.
Run it from the repository root, including when the checkout path contains
spaces. To retain the PATH change across sessions, add the export line to
your shell configuration yourself.

The `#!/usr/bin/env node` shebang selects Node from PATH. With NVM, activate
Node 26 in every shell that runs the command. Noninteractive shells and agents
must also receive the correct Node PATH. Switching to an older Node version
can break native TypeScript execution. Keep the checkout and its `node_modules`
available: the symlink points to the source tree, not an independent executable.

### Credentials

The CLI checks credentials in this order:

1. The `GEMINI_API_KEY` environment variable.
2. `$XDG_CONFIG_HOME/narration-engine/.env` when `XDG_CONFIG_HOME` is absolute;
   otherwise `$HOME/.config/narration-engine/.env`.
3. The checkout's `.env`, only when running from the repository root.

Relative `XDG_CONFIG_HOME` values are ignored. The CLI never searches arbitrary
working-directory `.env` files or parent directories. Empty keys fall through
to the next permitted source; unreadable credential files produce an error.
The library does not read credentials from the environment.

To prepare the default user configuration manually:

```bash
mkdir -p "$HOME/.config/narration-engine"
chmod 700 "$HOME/.config/narration-engine"
touch "$HOME/.config/narration-engine/.env"
chmod 600 "$HOME/.config/narration-engine/.env"
```

Edit that file privately and set `GEMINI_API_KEY=your-key`.
If you use an absolute `XDG_CONFIG_HOME`, apply the same permissions to the
corresponding directory and file there. Never pass an API key as a CLI argument
or commit the credential file.

### Usage From Any Directory

```bash
narration-engine --help
narration-engine --version
narration-engine "scripts/my narration.txt" --dry-run --json
narration-engine roteiro.md --output "audio/narration.wav" --voice Fola
narration-engine roteiro.txt --json
```

Help, version and dry-run require no credentials and never generate audio.
Generation commands contact Gemini and may incur provider usage.
Input scripts must be valid UTF-8 `.txt` or `.md` files without null bytes;
both symlink names and resolved targets must have an accepted extension.
Relative input and output paths are resolved from the current working directory.
Without `--output`, the input extension is replaced with `.wav`. Existing
destinations are never overwritten.

`--json` writes exactly one JSON document to stdout without audio bytes, script
contents or credentials. If saving fails after generation, the error includes
`generationCompleted: true` and available usage and processing-time metrics.
Check these fields before requesting another generation.

From the repository root, the existing script is also supported:

```bash
npm run narrate -- samples/hello-world.txt --dry-run
npm run --silent narrate -- samples/hello-world.txt --dry-run --json
```

To uninstall only the command link, leaving the checkout and credentials intact:

```bash
unlink "$HOME/.local/bin/narration-engine"
```

## Providers

| Provider                    | Status                  |
| --------------------------- | ----------------------- |
| Google Gemini TTS           | Initial experimentation |
| ElevenLabs                  | Under consideration     |
| Azure AI Speech             | Under consideration     |
| Google Cloud Text-to-Speech | Under consideration     |
| Amazon Polly                | Under consideration     |

## Roadmap

### Phase 1 - Voice Laboratory

- [ ] Integrate Google Gemini TTS.
- [ ] Generate narration from text files.
- [ ] Support configurable voices and models.
- [ ] Support speech delivery instructions.
- [ ] Export WAV audio files.
- [ ] Record generation metadata.
- [ ] Evaluate narration quality.

### Phase 2 - Provider Evaluation

- [ ] Evaluate additional providers.
- [ ] Compare voice quality and consistency.
- [ ] Evaluate free-tier availability and usage restrictions.
- [ ] Compare generation costs and performance.

### Phase 3 - Narration Engine

- [ ] Define a unified narration contract.
- [ ] Implement provider adapters.
- [ ] Introduce voice profiles.
- [ ] Implement provider selection strategies.
- [ ] Introduce quota management and caching.

### Phase 4 - Audiovisual Integration

- [ ] Introduce audio processing and normalization.
- [ ] Support external production workflows.
- [ ] Provide integration examples.

## Development Status

The project is currently in its experimental phase.

The initial milestone is to validate narration quality, speech
expressiveness, and API integration before introducing a more
generalized architecture.
