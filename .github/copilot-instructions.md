# Repository instructions for Copilot

This repository contains a native Android app for song chords.

## Tech stack

- Kotlin
- Jetpack Compose
- MVVM
- Hilt
- Room
- DataStore
- Coroutines + Flow

## Architecture rules

Follow this dependency direction:

- `ui` -> `domain` -> `data`

Guidelines:

- composables should not talk to DAOs, Retrofit services, or repository implementations directly
- ViewModels should coordinate UI state and call domain-facing APIs
- repository interfaces should live in `domain`
- repository implementations should live in `data`
- add use cases only when they contain real business logic or help simplify multiple callers

## Code generation rules

When adding or modifying code:

- prefer minimal, focused changes
- reuse existing patterns in the repository
- avoid creating new layers, managers, helpers, or wrappers without a concrete need
- do not over-engineer for multi-platform or backend scenarios that do not exist yet
- do not add placeholder complexity just to look architectural

## UI rules

- keep Compose code readable and modular
- prefer small reusable composables when they improve clarity
- avoid giant screen files
- favor clear state models over scattered local state
- the app should feel polished and consumer-facing, not like a demo or internal tool

## Data rules

- Room is for local persistence and caching
- DataStore is for lightweight preferences/session-like state
- if fake data is needed, keep it simple and easy to replace
- avoid coupling fake implementations too tightly to persistence unless explicitly useful for the current task

## Navigation rules

- define routes in one place
- avoid repeating raw route strings across files
- keep navigation simple and explicit

## Testing and validation

Before finishing substantial code changes:

- ensure the project still builds
- prefer the Gradle wrapper from the repo root
- use the smallest relevant verification command

Common commands:

- `gradlew assembleDebug`
- `gradlew test`

## Avoid

- pointless indirection
- one-line use cases with no value
- unnecessary base classes
- speculative abstractions
- mixing UI logic with data access
- large unrequested refactors

## Default approach

If the correct design is unclear:

- choose the simpler solution
- keep future extension possible
- do not sacrifice clarity for cleverness
