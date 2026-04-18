# chords-app-v5

Android app for browsing, searching, saving, and managing song chords.

The long-term goal is a polished consumer app for chords, closer in spirit to a music app than to a utility app: fast to open, easy to search, clean to read, and pleasant to use.

## Run on a physical Android phone

Make sure:

- Developer options are enabled
- USB debugging or Wireless debugging is enabled
- the phone is connected through ADB

Verify connection:

```powershell
adb devices
```

Install and launch on Windows:

```powershell
.\scripts\run-debug.ps1
```

## Current status

This repository currently contains the **base Android foundation**, not the full product.

Included so far:

- Kotlin + Jetpack Compose
- MVVM with one ViewModel per screen
- Navigation Compose
- Hilt dependency injection
- Room local storage foundation
- DataStore preferences/session foundation
- Retrofit remote placeholder
- Coroutines + Flow state handling
- Basic screen skeletons:
  - Auth
  - Home
  - Song
  - Library

Not implemented yet:

- Real authentication
- Real backend/API integration
- Full song/chord rendering engine
- Advanced search/discovery
- Playlists / sync / premium-level UI polish

---

## Tech stack

- **Language:** Kotlin
- **UI:** Jetpack Compose
- **Architecture:** MVVM
- **Dependency Injection:** Hilt
- **Local storage:** Room
- **Preferences/session:** DataStore
- **Networking:** Retrofit
- **Async/state:** Coroutines + Flow

---

## Architecture

The project follows a layered structure:

```text
data/
  local/
  remote/
  repository/

domain/
  model/
  repository/
  usecase/

ui/
  screen/
  component/
  viewmodel/
  navigation/
```
