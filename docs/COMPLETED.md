# Completed Work

This file records product requirements that were completed and removed from `docs/BACKLOG.md`.

It exists so the backlog contains only pending work while completed product history remains easy to inspect.

This is **not** technical documentation.

Technical behavior belongs in the source code and its docstrings.

---

## Rules

When a backlog requirement is fully implemented and verified:

1. remove the full requirement from `docs/BACKLOG.md`
2. add an entry here
3. keep the original designator
4. never reuse that designator

Add newest completed work first.

Keep entries concise.

Do not duplicate detailed implementation information that is already clear from the code.

---

## Entry Format

```md
## YYYY-MM-DD — F12 — Requirement Title

Implemented:
- Concise description of the user-visible result.

Verification:
- Important automated tests/checks.
- Development-preview verification where applicable.

Commit:
- `<commit hash>`
```

For a bug:

```md
## YYYY-MM-DD — B2 — Logged-In User Asked to Log In Again

Implemented:
- Existing authenticated sessions are now preserved correctly and no longer trigger unnecessary login prompts.

Verification:
- Added authentication-state regression coverage.
- Frontend tests and build passed.
- Verified behavior in the development preview.

Commit:
- `<commit hash>`
```

---

## What Belongs Here

Include:

* original backlog designator
* original requirement title
* short user-visible description
* meaningful verification performed
* final commit hash when available

Do not include:

* long architectural explanations
* file-by-file implementation details
* debugging history
* discarded approaches
* large code snippets
* source-code documentation

Git already contains implementation history.

---

<!-- Add completed items below this line, newest first. -->

## 2026-09-19 — F33 — Show Tuning Notes

Implemented:
- Added a compact tuning selector to the tuner with string notes shown from low to high.

Verification:
- Frontend test suite (69 tests) and production build passed.

Commit:
- `d5f2b0b`

## 2026-09-19 — F2 — Show Notes in Song Key

Implemented:
- Made the reader key clickable so major or minor scale notes can be shown without leaving the song.

Verification:
- Frontend test suite (69 tests) and production build passed.

Commit:
- `d5f2b0b`

## 2026-09-19 — B1 — Song Opens at Previous Scroll Position

Implemented:
- Newly opened songs now start at the top instead of inheriting the previous list's scroll position.

Verification:
- Added navigation scroll regression coverage.
- Frontend test suite and production build passed.
- Published and verified the development preview.

Commit:
- `9fed831`
