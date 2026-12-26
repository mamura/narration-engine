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
