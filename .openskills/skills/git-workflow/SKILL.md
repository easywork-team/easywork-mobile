---
name: git-workflow
description: Manage EasyWork mobile Git changes safely with branch verification, scoped review, exact staging, commits, and pushes.
---

# EasyWork Git workflow

## When to use

Load before staging, committing, pushing, or changing branches.

## Procedure

- Verify the repository root, current branch, working-tree status, remotes, and requested base ancestry. Preserve pre-existing changes.
- Follow the user's branch instructions. Do not switch, merge, rebase, reset, or clean unless explicitly authorized.
- Review the full diff and untracked files, run `git diff --check`, and check for secrets and generated artifacts.
- Stage only explicitly reviewed paths. Inspect the staged diff before committing.
- Run required validation, report failures honestly, and push only the authorized branch.
