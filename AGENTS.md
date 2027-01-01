# AGENTS

Rules for anyone changing ave, people and AI agents alike.

## Code

- **YAGNI**: build what is needed now, not what might be needed later.
- **KISS**: pick the simplest solution that works and that a person can follow.
- **SRP**: give each module, component and function one responsibility, with one
  reason to change.
- **Style**: no semicolons, 2 spaces. `npm run lint` checks it and `npm run format`
  fixes it.

## Process and agents

- Make every change on a new branch in the main checkout, never directly on
  `main` and not in a separate worktree, unless the user asks otherwise.
- An AI agent may raise a pull request only when the rules in this file pass and
  its commits are meaningful: one logical change each, with a message that says
  what changed and why.
- Where code on a critical flow is too cryptic for a person to follow, an AI
  agent adds a comment that explains it.
