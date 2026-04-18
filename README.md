# chords-app-v5

Android app for browsing, searching, and managing song chords with a fast, minimal-friction user experience.

## Starter foundation

This repository now includes a minimal, production-ready Android foundation with:

- Kotlin + Jetpack Compose
- MVVM with one ViewModel per screen
- Navigation Compose (`Auth`, `Home`, `Song`, `Library`)
- Hilt dependency injection
- Room local storage for songs
- DataStore session/preferences support
- Retrofit network interface placeholder
- Coroutines + Flow state handling

Architecture is organized by `data/`, `domain/`, and `ui/` layers to keep extension points clear for future feature work.
