# Test coverage

Decided on 2026-12-08. Built in [Phase 22: Documentation](../../PLAN.md#phase-22-documentation) (the README badges).

Unit test coverage is measured, enforced in CI and shown in the README, without an outside service.

- **Only `src/core/` is measured.** `app/` is exercised by the E2E suite, which Vitest cannot measure; counting it would show the unit tests' blind spot by design, not a gap. The type-only modules of `core/model/types/` are left out: they compile to nothing.
- **CI fails under fixed thresholds** (`vitest.config.mts`): 95% of lines and statements, 94% of branches, 93% of functions, a point or two under the totals so a refactor removing covered lines does not fail. Raised by hand as coverage grows. Left aside: Vitest's `autoUpdate`, which rewrites the config file on every run beating them, and per-file thresholds, which would push for tests of notice wording.
- **Tests chase decisions, not the percentage.** Uncovered lines that only word a notice or map one value to another stay uncovered; a branch that cannot be reached is deleted rather than tested.
- **The badge is a Shields endpoint badge** reading `coverage.json` from the `badges` branch, which CI replaces on each push to the default branch (`scripts/coverage-badge.mjs`). Left aside: Codecov or Coveralls (an account, a token and a third party for one number), a badge committed to `master` (a commit per push), a gist (a personal access token stored in the repository's secrets).
- **Write access stays in one job.** The workflow's token is read only; the job pushing the badge alone may write, and it runs no npm code: it receives the JSON as an artifact of the build job, kept a day. The read-only jobs do not leave the token in their checkout's git config.
- **Actions are pinned to commit hashes**, the version in a comment, in every job: a tag can be moved to other code (the tj-actions/changed-files compromise of March 2025 did it), a hash cannot. Updates are manual until Dependabot opens them.
- **"E2E tested in a real Obsidian"** is a static badge linking to the specs: the CI badge already says whether they pass.
