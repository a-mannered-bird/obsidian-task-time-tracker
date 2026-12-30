# Contributing

Thanks for looking under the hood. This page gets you from a clone to a running plugin and a green test run. The rules the code follows are in [AGENTS.md](AGENTS.md) (written for coding agents, and just as binding for humans), and the map of the source tree is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup

The repository is an Obsidian plugin folder, so the simplest setup is to clone it straight into a vault:

```bash
git clone https://github.com/a-mannered-bird/obsidian-task-time-tracker.git <vault>/.obsidian/plugins/obsidian-task-time-tracker
cd <vault>/.obsidian/plugins/obsidian-task-time-tracker
npm install
npm run dev
```

Enable **Task Time Tracker** in Obsidian's Community plugins settings, and reload the plugin after each change (or use the Hot Reload plugin). Node 22 is the version used locally and in CI.

To work in a clone outside the vault instead, set `OBSIDIAN_VAULT` in a `.env` file to the vault's path and run `npm run deploy`, which builds and copies the release files there.

## Scripts

| Script                            | What it does                                                                                                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                     | Watch build to `main.js` and `styles.css`.                                                                                                                                                                                                     |
| `npm run build`                   | Type-check and production build.                                                                                                                                                                                                               |
| `npm run lint`                    | ESLint, including the `obsidianmd` rules (sentence-case UI text, no `TFile` casts…).                                                                                                                                                           |
| `npm run lint:deps`               | dependency-cruiser: the folder layers of `src/`, no import cycles.                                                                                                                                                                             |
| `npm run svelte-check`            | Type-check the Svelte components.                                                                                                                                                                                                              |
| `npm test` / `npm run test:watch` | Unit tests (Vitest).                                                                                                                                                                                                                           |
| `npm run test:coverage`           | Coverage of `src/core/` (HTML in `coverage/`), failing under its thresholds.                                                                                                                                                                   |
| `npm run test:mutation`           | Mutation testing of `src/core/` with StrykerJS (see below). Local only, not run in CI.                                                                                                                                                         |
| `npm run test:e2e`                | End-to-end tests in a real Obsidian.                                                                                                                                                                                                           |
| `npm run docs:graph`              | Regenerate the folder graphs of `ARCHITECTURE.md` (CI fails when they are stale).                                                                                                                                                              |
| `npm run docs:screenshots`        | Regenerate the screenshots of the README and the guide from the demo vault (see below).                                                                                                                                                        |
| `npm run docs:links`              | Check every relative link and image of the Markdown docs.                                                                                                                                                                                      |
| `npm run icons:metadata`          | Regenerate the icon picker's Lucide tags and categories and the icons it leaves out (rules in `scripts/icon-exclusions.mjs`) into `src/core/model/lucideData.ts` for the newest Obsidian in `.obsidian-cache`; rerun after an Obsidian update. |

CI runs the build, lint, `lint:deps`, the graph check, the link check, the unit tests with their coverage thresholds and the E2E suite on every push and pull request. On each push to `master` it also publishes the README's coverage badge to the `badges` branch (`scripts/coverage-badge.mjs`).

## Tests

Three layers, each with its own job:

- **Unit tests** cover `src/core/`, which is pure TypeScript with no Obsidian at runtime. Every decision (sorting, previews, what a button does, the text of a notice) lives there, so it can be tested in milliseconds.
- **End-to-end tests** (`test/specs/`, WebdriverIO and [`wdio-obsidian-service`](https://github.com/jesse-r-s-hines/wdio-obsidian-service)) launch a real Obsidian on the fixture vault in `test/vaults/daily/`, drive the plugin through its UI and assert the exact Markdown of the notes afterwards.
- **Trace recordings** replay an E2E run step by step.

The E2E run also installs the [Templater](https://github.com/SilentVoid13/Templater) community plugin, pinned to 2.27.0 in `wdio.conf.mts` and downloaded into `.obsidian-cache/` on the first run. It starts disabled; only `templater.e2e.ts` turns it on. The plugin reaches into Templater's internals (`src/app/vault/templater.ts`), so moving to a newer Templater means checking those methods in its source, then raising the pin.

Mutation testing checks the unit tests themselves: `npm run test:mutation` makes small changes to `src/core/` one at a time (`>` to `>=`, a condition to `true`) and reports every change no test noticed, in `reports/mutation/mutation.html`. Runs are incremental: only code and tests changed since the last run are tested again. Stryker does not see changes to dependencies, `vitest.config.mts` or `src/test/`; after one, run it in full with `npm run test:mutation -- --force`. Survivors that only change text the user reads (a notice, a label, a help text) are expected and left alone; any other is a missing test. While the plugin is still changing fast, run it on one settled module rather than chasing the score: `npx stryker run --mutate src/core/history/patch.ts`. Why and how it is set up: [Mutation testing](docs/decisions/2026-12-09-mutation-testing.md).

Obsidian windows open during an E2E run. On macOS they are hidden as soon as they start; `E2E_FOREGROUND=1 npm run test:e2e` keeps them visible.

CI runs two Obsidians at once on a slower Linux machine, so a test can pass at home and fail there. To get closer to it, run the suite with two instances, several times in a row:

```bash
WDIO_MAX_INSTANCES=2 npm run test:e2e
```

[AGENTS.md](AGENTS.md#hunting-flaky-tests) describes how to track down a flaky test.

```bash
npm run test:e2e              # run the whole suite
npm run test:e2e:trace        # run it and record a trace
npm run test:e2e:trace:open   # replay the latest trace step by step
npm run test:e2e:debug        # run it with the live DevTools dashboard open
```

Every script accepts a spec filter after `--`, which keeps a trace short:

```bash
npm run test:e2e:trace -- --spec test/specs/tracking.e2e.ts
```

Traces are written to `test-results/trace-<session>.zip` (gitignored). The player cannot rebuild the page once a test edits a note in the editor, so for those runs `test:e2e:trace:open` shows the screenshot taken at each step instead. [AGENTS.md](AGENTS.md#writing-end-to-end-tests) lists the rules for writing specs whose every step shows up in a trace.

## Documentation

- User documentation lives in [`docs/guide/`](docs/guide/README.md), one page per feature. The README is the front page: a pitch and a tour, no reference material.
- Screenshots are generated, never taken by hand. `npm run docs:screenshots` writes a demo vault (two weeks of tracking ending today, six more for the statistics, `test/screenshots/demoVault.ts`), opens Obsidian on it, runs `test/screenshots/docs.shots.ts` and writes the images to `docs/assets/`. Rerun it after a visible UI change and commit the images. It runs on macOS (the stats shot is cropped with `sips`), in a time zone where it is mid-afternoon, so the demo day always looks like one.
- [AGENTS.md](AGENTS.md#documentation) says which page a change updates.

## Pull requests

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `ci:`).
- A pull request that changes what users see updates its guide page, and its screenshots when the UI changed.
- Never change the plugin `id` or a command id once released: users' hotkeys and settings point at them.
