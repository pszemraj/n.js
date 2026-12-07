# Agent Guidelines

## Pull Requests
- PR descriptions are strictly a description of the work: summarize what changed, why, and how it was verified.
- Never include post-merge instructions, GitHub settings walkthroughs, reminders, or patronizing notes in PR descriptions. Put any operational/setup notes in chat if needed, not in the PR body.

## Verification & Repo Conventions
- Zero runtime dependencies (`package.json` has devDependencies only).
- `vite.config.ts` uses `base: './'` so `dist-demo/` works on GitHub Pages subpaths.
- Run checks before committing:
  - `npm test`
  - `npm run typecheck`
  - `npm run build`
