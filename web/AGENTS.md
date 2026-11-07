# Frontend organization

Follow the repository's root `AGENTS.md` as well as these frontend guidelines.

* Build screens from focused React function components. A screen should primarily coordinate its sections and shared state.
* Give substantial, distinct UI components their own clearly named files. Keep small helpers and components used only by one component in the same file when that is easier to follow; do not create a file for every function.
* Split code by responsibility rather than a strict line count. Extract self-contained sections, dialogs, or complex behavior when a file becomes difficult to navigate. Reuse existing components and conventions before introducing abstractions.
* Keep state near the components that use it; lift it to a common parent when multiple components need to share it. Use custom hooks for reusable or substantial stateful behavior and ordinary functions for non-UI logic.
* Make JSX, props, and statements easy to scan. Break up long lines and deeply nested expressions. Use descriptive names and keep related styles close to their components where practical.
* Preserve existing behavior and accessibility when reorganizing UI. Avoid unrelated refactors; add focused tests when behavior changes or a regression risk warrants them.

* Group a screen or feature and its closely related components, styles, and tests in a clearly named directory when that makes navigation easier. Keep shared code in a shared location; avoid creating directories for individual tiny components.
