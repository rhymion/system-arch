---
description: Update documentation only in proj_c — docs-only scope check gate.
argument-hint: <change description>
---

This is an **update-docs** task for consumer side.

Refer to `@app-generator/.claude/commands/update-docs.md` for the full procedure.

Task: $ARGUMENTS

## Consumer constraints

- Edit only documentation paths (see the canonical file); do **not** touch `app-generator/`.
- A change to anything else (`prj/**`, `.claude/**`, `.codex/**`, `.github/**`, the `app-generator`
  submodule pointer, `package.json`) is an `update-code` task.

## Completion gate

See `app-generator/docs/consumer-commands/update-docs.md` for the full gate procedure and rationale.
