# AGENTS.md

Android app for browsing, searching, saving, and managing song chords.
Use `scripts/run-debug.ps1` for local Windows install/run on a connected Android device.

## Stack

- Kotlin
- Jetpack Compose
- MVVM
- Hilt
- Room
- DataStore
- Coroutines + Flow

## Architecture

Use layered architecture:

- `ui` -> screens, components, navigation, viewmodels
- `domain` -> models, repository interfaces, use cases if they add real value
- `data` -> local, remote, repository implementations

Rules:

- `ui` must not access `data` directly
- repository interfaces belong in `domain`
- implementations belong in `data`
- keep changes small and focused
- prefer simple implementations over premature abstraction

## Product direction

This is a consumer app, not an internal tool.
Aim for fast, polished, low-friction UX.

## Scope rules

- do not implement large features unless explicitly requested
- do not invent backend behavior
- do not add heavy architecture for future hypotheticals
- do not create wrappers or use cases that only forward one call unless there is a clear reason

## Quality bar

- code should compile
- names should be explicit
- keep files reasonably focused
- preserve a clean path for future growth
