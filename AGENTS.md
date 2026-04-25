# AGENTS.md

Android app for browsing, searching, saving, and managing song chords.
Use `scripts/run-debug.ps1` to install and run on a connected Android device (Windows).

## Stack

- Kotlin
- Jetpack Compose
- MVVM
- Hilt
- Room
- DataStore
- Coroutines + Flow

## Architecture

Layered:

- `ui` -> screens, components, navigation, viewmodels
- `domain` -> models, repository interfaces, use cases (only when they add real value)
- `data` -> local, remote, repository implementations

Rules:

- `ui` must not access `data` directly
- repository interfaces live in `domain`, implementations in `data`
- keep changes small and focused
- prefer simple implementations over premature abstraction
- avoid wrappers or use cases that just forward a single call

## Product direction

Consumer app, not an internal tool. Aim for fast, polished, low-friction UX.

## Scope rules

- do not implement large features unless explicitly requested
- do not invent backend behavior
- do not add architecture for hypothetical future needs

## Working efficiently in this repo

- prefer `rg` (ripgrep) over reading whole files when locating code, usages, or symbols
- when exploring, list candidate files first, then open only the ones that matter
- for files larger than a few hundred lines, search for the relevant section instead of reading top-to-bottom
- avoid pulling generated sources, build outputs, or `.gradle/` into context

## Batch work and scripts

When a task is repetitive or touches many files (renames, codegen, migrations, find-and-replace across modules):

- prefer writing a script under `scripts/` and asking me to run it, instead of doing the edits one by one in-session
- PowerShell `.ps1` for Windows-side tasks; shell or Kotlin for repo-level tasks
- the script should be idempotent and print what it changed
- after I run it, summarize the diff and stop -- do not chain into more edits

## Quality bar

- code must compile
- names should be explicit
- keep files reasonably focused
- preserve a clean path for future growth

## Gotchas

(Add real ones here as they come up -- this is the highest-signal section over time.)
