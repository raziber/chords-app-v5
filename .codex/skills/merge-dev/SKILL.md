---
name: merge-dev
description: Commit and push the current work, merge it into main, and deploy the development preview when the owner explicitly requests this workflow. Does not deploy production.
---

# Merge and deploy development preview

Invoking this skill authorizes committing the intended task changes, pushing the feature branch, merging it into `main`, pushing `main`, and publishing the development preview. It does not authorize production deployment. Preserve unrelated work and do not commit secrets.

1. Inspect the working tree, current branch, and changes. Commit the intended work in coherent commits; handle unrelated changes without discarding or including them.
2. Follow the repository's `release` skill for validation and the approved fast-forward merge. Fetch current remote state, update `main` safely, and rebase the feature branch onto current `main` when needed; do not rewrite shared history without explicit approval. If a shared feature branch would require rewriting, stop and explain the conflict.
3. Push the feature branch, merge into `main` with `--ff-only`, and push `main`. Leave `main` checked out. If a push or merge fails, stop and report the actual state; do not force push.
4. From clean `main`, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy-preview.ps1 -RepositoryRoot <repository-root>`. Follow repository instructions for backend changes first if applicable. Never deploy production through this skill.
5. Report the merged commit, validation, development preview URL, and any limitations.
