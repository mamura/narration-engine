# AGENTS.md

## Project Overview

Narration Engine is a TypeScript library and CLI for generating
expressive and natural-sounding narration through text-to-speech
providers.

The project originated from the audiovisual production workflow
of the Mamura Dev technology channel.

The primary language for narration is Brazilian Portuguese (pt-BR).

The project is currently in its experimental development phase.

## Technology Stack

- Node.js 26 LTS
- TypeScript 6
- ECMAScript Modules (ESM)
- npm
- ESLint
- Prettier
- Node.js native test runner
- Google Gen AI SDK

## Development Principles

- Follow incremental development.
- Prefer simple and maintainable solutions.
- Apply SOLID principles where appropriate.
- Introduce abstractions when justified by concrete requirements.
- Keep provider-specific implementations isolated.
- Prefer native Node.js capabilities.
- Minimize external dependencies.
- Preserve backward compatibility whenever practical.
- Keep the library independent of the CLI.
- Keep the project independent of external Skills.

## Current Architecture

### src/audio

Provider-independent audio processing and inspection.

Responsibilities include:

- WAV validation.
- Audio properties extraction.
- Duration calculation.
- Future audio processing capabilities.

### src/providers

Provider-specific integrations.

Each provider is responsible for:

- SDK initialization.
- Request construction.
- API communication.
- Response extraction.
- Provider-specific error handling.

### src/cli

Command-line interaction and orchestration.

The CLI is responsible for receiving arguments, loading
configuration and presenting results to the user.

### tests

- tests/unit: isolated unit tests.
- tests/integration: local integration tests.
- tests/fixtures: reusable test data and factories.

### playground

Private experimental scripts.

Do not depend on playground files in production code or
automated tests.

### output

Locally generated artifacts.

Do not commit generated audio, private transcripts or
experimental API responses.

## Coding Standards

- Write code, identifiers, comments and documentation in English.
- Communicate with the user in Brazilian Portuguese.
- Use TypeScript strict mode.
- Use two spaces for indentation.
- Use kebab-case for filenames.
- Use explicit .ts extensions in relative imports.
- Use type-only imports when appropriate.
- Avoid explicit any.
- Avoid unnecessary type assertions.
- Prefer named exports.
- Prefer pure functions when appropriate.
- Use native async/await.
- Avoid unnecessary classes and design patterns.

Maintain compatibility with native Node.js TypeScript execution.

Do not introduce TypeScript features that require runtime
transformation while erasableSyntaxOnly is enabled.

## Testing

Use node:test and node:assert/strict.

- Write descriptive test names in English.
- Follow Arrange, Act, Assert when appropriate.
- Keep tests deterministic and independent.
- Reuse existing fixtures.
- Prefer native mocking capabilities.
- Cover success, failure and relevant edge cases.
- Add regression tests when fixing bugs.
- Maintain meaningful coverage.

Automated tests must never make real requests to external
AI providers.

## Quality Commands

| Command                  | Purpose                         |
| ------------------------ | ------------------------------- |
| npm run check            | Run all standard quality checks |
| npm run typecheck        | Validate TypeScript             |
| npm run lint             | Run ESLint                      |
| npm run lint:fix         | Fix supported lint issues       |
| npm run format           | Format project files            |
| npm run format:check     | Check formatting                |
| npm test                 | Run all local tests             |
| npm run test:unit        | Run unit tests                  |
| npm run test:integration | Run integration tests           |
| npm run test:coverage    | Generate coverage report        |

Run npm run check after implementing changes.

Run npm run test:coverage when modifying application behavior.

Do not weaken tests or quality rules to make checks pass.

## Provider Configuration

The initial provider is Google Gemini TTS.

Current experimental defaults:

- Model: gemini-3.8-flash-tts
- Voice: Alnilam
- Temperature: 1
- API version: v1beta
- Output format: WAV
- Automatic retries: disabled

Preserve provider independence when introducing new features.

## Security and Cost Control

- Never commit credentials.
- Never display API keys or sensitive environment variables.
- Do not inspect .env contents during routine development.
- Use .env.example as the configuration reference.
- Never enable billing.
- Never make real provider requests without explicit authorization.
- Never introduce automatic retries without prior discussion.
- Respect provider quotas and usage conditions.
- Avoid logging raw provider responses containing sensitive data.

## Audio Processing

- Preserve original audio unless explicitly instructed otherwise.
- Keep audio processing independent of provider implementations.
- Validate audio before consuming it.
- Preserve additional WAV chunks when storing original audio.
- Keep generation and persistence as separate operations.

## Git Workflow

- Follow Conventional Commits.
- Do not create commits without explicit authorization.
- Do not push changes without explicit authorization.
- Do not modify remote repositories without explicit authorization.
- Preserve existing uncommitted user changes.
- Avoid unrelated modifications.

## Collaboration Workflow

The project is developed collaboratively and incrementally.

- Understand the requested task before modifying files.
- Inspect existing implementations and tests.
- Respect previously established architectural decisions.
- Keep changes focused on the requested scope.
- Explain significant architectural trade-offs.
- Discuss new dependencies before introducing them.
- Report modified files and validation results.
- Identify remaining risks and limitations.

When asked to analyze or review, do not modify files.

When asked to implement, complete the requested scope and
validate the resulting behavior.
