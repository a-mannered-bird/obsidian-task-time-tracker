# Task Time Tracker — Obsidian plugin

Tracks time on the tasks of daily notes (`- [ ] Task #tag` lines with indented `clock: 09:00 - 10:15` lines below them) and builds statistics from them. The daily notes are the database: the plugin keeps no copy of task data, only settings that cannot live in markdown (colors, hide flags).

## Tooling

- TypeScript (strict) + Svelte 5 (runes) bundled by esbuild into `main.js`; npm is the package manager.
- `src/styles.css` is imported by `main.ts` and bundled with the Svelte component CSS into the generated `styles.css` at the root (gitignored, like `main.js`). Never edit the root `styles.css`.
- Scripts: `npm run dev` (watch), `npm run build` (tsc + esbuild), `npm run lint` (eslint incl. the `obsidianmd` rules: sentence-case UI text, no `TFile` casts…), `npm run lint:deps` (dependency-cruiser, `.dependency-cruiser.cjs`: the folder stacks of Layout, no import cycles), `npm run docs:graph` (regenerates the folder graphs of `ARCHITECTURE.md`; CI fails when they are stale), `npm run docs:links` (relative links and images of the Markdown docs), `npm run docs:screenshots` (regenerates `docs/assets/` from the demo vault), `npm run icons:metadata` (regenerates the generated `src/core/model/lucideData.ts`, Lucide's icon tags and categories and the icons the picker leaves out by the rules of `scripts/icon-exclusions.mjs`, never edited by hand), `npm run svelte-check`, `npm test` / `npm run test:watch` (Vitest), `npm run test:coverage` (coverage of `src/core/`, HTML in `coverage/`; fails under the thresholds of `vitest.config.mts`), `npm run test:e2e`, `npm run typecheck:e2e`, `npm run test:e2e:debug` / `test:e2e:trace` / `test:e2e:trace:open`, `npm run deploy` (copies the release files to the vault named by `OBSIDIAN_VAULT` in `.env`).
- CI (`.github/workflows/lint.yml`) runs build, lint, `lint:deps`, the graph check, the link check, unit tests with their coverage thresholds and the E2E suite, and on `master` publishes the coverage badge to the `badges` branch (Linux needs Xvfb + a window manager, already set up there).
- Release artifacts: `main.js`, `manifest.json`, `styles.css`. Bump with `npm version` (runs `version-bump.mjs`); the release tag equals `manifest.json`'s version, without a leading `v`. Never change the plugin `id` or a command id once released.

### Before handing work back

CI runs every check below; run the ones your change touches, and **always** the two easy to forget:

- **`npm run docs:graph`** after any change to an import in `src/` (added, removed or moved), even inside one feature: the graphs draw the edges between folders, so removing the last import from one folder to another changes them as much as adding one. Commit the regenerated `ARCHITECTURE.md`. `npm run docs:graph -- --check` is what CI runs.
- **`npm run docs:links`** after editing any Markdown file.
- Then `npm run lint`, `npm run lint:deps`, `npm run svelte-check`, `npm test`, `npm run build`, and `npm run test:e2e` when the UI or a bulk operation changed.
- **In a cloud session** (Claude Code on the web), end each task by opening a pull request, without being asked, then watch it and fix what fails until its CI checks are green. Merging stays with the maintainer.

## Layout

`ARCHITECTURE.md` is the map (what each folder owns, how data flows, the graphs). The rules:

```
src/
  main.ts            plugin entry: wires core and app together
  core/              pure TypeScript, grouped by domain; a strict stack, bottom up:
    model/           note format, parser, TaskNote, grammars, time, icons / tag colors, notice text, types/
    notes/           daily notes config, note location, DailyLog, calendar periods
    goals/  stats/  index/  plan/  manage/  tracking/  history/
  app/               Obsidian side, grouped by feature; bottom up:
    kit/             shared building blocks: widgets (modals, prompts, pickers, notices) and small helpers (hotkeys, icons, minute clock); import core only
    vault/           how commands reach notes: target, noteIo / targetIo, editHistory, DailyLogStore, notePicker
    tracking/  timeline/  goals/  stats/  manage/  notes/  history/  plan/   features: commands, modals, Svelte, flat
    daily-view/  settings/                                            shell: assembles the features
  test/              test doubles shared by several test files
  types/global.d.ts  ambient declarations
```

- **A folder imports only the folders below it in its stack** (core: model → notes → goals → stats → index → plan → manage → tracking → history; app: kit → vault → features → shell). Features may import each other, never in a cycle. Core never imports `app/`, `main` or Svelte. `npm run lint:deps` enforces all of it, and any file outside these folders; `import type TaskTimeTracker from 'main'` is the one exception, allowed everywhere.
- **Core runs without Obsidian:** from `obsidian` only type imports and the pure helpers `moment` and `normalizePath` (ESLint enforces it). Core modules have their unit tests next to them.
- **Where new code goes:** logic without Obsidian in `core/`, in the lowest folder whose imports it needs (not next to its callers); code that reads, writes or watches a note in `app/vault/`; a widget or small helper shared by several features or by `app/vault/` in `app/kit/`, as long as it imports only core (it may know tasks: the task picker, the time prompt); the rest in its feature's folder. When `lint:deps` refuses an import, move the module down or split it; never add an exception.
- **Imports:** same folder relative (`./parser`), anything else from the root of `src` through the tsconfig `paths` (`core/model/parser`, `app/vault/target`, `main`).
- `src/test/`: `obsidian-mock.ts` aliases the `obsidian` package in Vitest; `fakeVault.ts` is an in-memory vault serving both the index and the bulk runner.
- `test/specs/` + `test/vaults/daily/`: E2E specs and their fixture vault; `test/tsconfig.json` types them (the root tsconfig excludes `test/`).
- `PLAN.md`: the roadmap, one phase per piece of work. Read it before starting a phase and tick its checkboxes as work lands.
- `docs/decisions/`: the design decisions, one file per decision named `<date>-<slug>.md`, linked from the phases they shaped. Read the ones a phase links to before working on it. A new decision gets a file of its own and a line in `docs/decisions/README.md`; a later change to a decision goes into its file, dated ("Changed 2026-12-03: …"), never as a silent rewrite.

## Architecture rules

- **Task identity is the name, case-sensitive.** Tags are per-line decoration and may drift between notes; there is no canonical task registry. Only name-keyed settings (`taskColors`, `hiddenTasks`, dismissed warnings) exist, and rename/merge must migrate them (`settingsMigration.ts`).
- **Decision logic lives in core, UI stays dumb.** Sorting, filtering, previews, confirmation gating, text of confirmations: pure functions with tests. Components and modals only render and call them.
- **Bulk rewrites go through `runBulkEdit`** (`vault.process` per file, unchanged files skipped, failures reported and skipped — every transform is idempotent, so re-running is the recovery) behind `runBehindScreen` (`app/kit/VaultRunModal.ts`), whose job holds every write of the operation, the settings migration included (Obsidian is asked to wait for it on quit), and are previewed from the index alone (no file reads) before confirmation. Destructive ones (delete, merge) require the type-the-name ritual and mention File recovery; they have no undo.
- **Rename and merge are one engine** (`consolidateTasks`): the line already bearing the target name survives with its position and tags, other lines fold into it, clocks are unioned (overlapping and touching merge, zero-length dropped, a running clock only ever extends).
- **A note's text means nothing without its day.** Clocks do not repeat the date of their note, so `TaskNote`, `parseTasks` and every edit take it (`NoteIo.day` in a `rewriteNote`, `trackingDay` elsewhere in app). An edit that only needs names, tags or goals reads `parseTaskBlocks`, which needs none. Times are written by the minute: read them back from the note rather than keeping those you gave.
- **Lines of the user's under a task are theirs.** Only indented lines starting with `clock:`, `goal:`, `estimate:` or `note:` are the plugin's. Every edit leaves the others in place; a merge moves them, a delete keeps them under a plain bullet (`linesWithoutTask`).
- **Every single-note write is undoable.** `noteIo` / `targetIo` (`noteTextIo` for a note that is not a tracking note, as a statistics block's) take the action's history `Edit` (`plugin.history.begin()`); the action then commits it with `showUndoNotice(plugin, edit, message)` or, without a notice of its own, `commitSilently` (`app/vault/editHistory.ts`). Undo and redo apply the recorded line patches to the notes as they are now (`core/history/patch.ts`, `core/history/history.ts`), refusing an entry whose lines were edited since. The start and end of day set in the Plan tab, kept in the settings, go through it too (`Edit.recordPlannedBound`). The history is in memory only.
- **Never write a note from a stale read.** Core reaches notes only through `NoteIo`, whose `replace` writes only if the note still holds what was read (`core/notes/noteRewrite.ts`, `rewriteNote`); tracking writes go through `applyTrackingSteps` (compare-and-swap, redo with the recorded answers); commands read through `readTaskNote`, which first saves the user's unsaved editor changes.
- **Views listen to `plugin.dailyLogs.viewUpdates`**, held back during vault-wide runs; `dailyLogs.onChange`, called for every note, is for cheap work that needs each change (the vault index, goal alerts).
- **Components read what they show of the settings through `plugin.liveSettings`** (`app/kit/liveSettings.ts`), one `$derived` per field: `plugin.settings` is a plain object, so a component reading it directly misses later changes. Replace a changed field, never mutate it, then call `saveSettings`.
- Keep startup light: the vault index is built lazily on first use, never in `onload`. Register every listener with the `register*` helpers. No network calls.

## Conventions

- Prefer type guards over `as` casts; narrow, do not assert.
- Comments explain a non-obvious why or a workaround, never what well-named code already says.
- Shared test doubles go to `src/test/` once a second test file needs them; fixtures (note contents, expected outputs) stay inside their test file, written as literal note lines — never hidden behind helpers.
- Tests assert behavior; no tests for constants or mock functions; select elements by role/label, not by class, where a11y attributes exist.
- UI text in sentence case; no emoji in UI strings: what a symbol would say is an Obsidian (Lucide) icon, drawn with `setIcon` or the `icon` action. Tags and metrics have icons of their own (`core/model/icons.ts`); the only emojis left are the ones system notifications show for a notice's icon.
- Tooltips: help on anything that is not a control (a header, a total, a marker) uses `instantTooltip` (`app/kit/tooltip.ts`), never `title`, which shows late and never on touch screens; plain text also gets the `task-time-tracker-has-tooltip` class, its dotted underline. On touch, a tap that triggers no action shows the tooltip, disabled buttons included; a tap on a working control only acts, so its tooltip must not hold anything needed to use it.
- Notices: the text is built in core and starts with the icon of its kind, `NOTICE_ICON` (a mark in the text, one per line, drawn as an icon in the notice and as its emoji in a system notification); task names go through `noticeTask()` so they show bold and quoted; show it with `showNotice` (`app/kit/notice.ts`) or `showUndoNotice` (`app/vault/editHistory.ts`), never `new Notice` on a raw string. A notice about a stopped clock says how long it ran out of its task's time that day (`describeStops`, `describeRetime`). Tests compare `plainNoticeText(...)`, which reads each icon as its emoji; E2E specs find notices with `noticeWith` (the `*=` selector cannot take the quotes).

## Testing

Three layers, each with its own job:

- **Unit tests** (`npm test`, Vitest): every module in `src/core/` is pure TypeScript and is tested there. Decision logic belongs in core, not in Svelte components or modals, so it can be unit-tested; components stay thin and are not component-tested.
- **End-to-end tests** (`npm run test:e2e`, WebdriverIO + `wdio-obsidian-service`): run a real Obsidian against the fixture vault in `test/vaults/daily/` and drive the plugin through its real UI. Every bulk operation that rewrites notes has one, asserting the exact markdown afterwards. `npm run typecheck:e2e` type-checks the specs (they have their own `test/tsconfig.json`; the root one excludes `test/`).
- **Trace recording** (`npm run test:e2e:trace`, then `npm run test:e2e:trace:open`): replays a run step by step in the WebdriverIO DevTools player. `npm run test:e2e:debug` opens the live dashboard instead. The debug config (`wdio.debug.conf.mts`) inlines Obsidian's `app://` stylesheets so the replay is styled; the normal run does not. Open traces through the npm script (`open-trace.mjs`), not `show-trace` directly: the player's DOM replay goes blank once a test edits a note in the editor (CodeMirror strips the recorder's `data-wdio-ref` from its lines), so the script falls back to per-step screenshots for those runs.

### Writing end-to-end tests

- **Assert every UI transition, not just the outcome.** Each time an action changes what is on screen — a modal opens, a menu appears, an input gets its value, a button enables, a chip is added, the table refreshes — add an assertion for that state before moving on. A recorded trace only gets a step (and a screenshot) per command or assertion, so an interaction without an assertion is invisible when someone replays the test. `test/specs/operations.e2e.ts` shows the pattern: `expectModal(title)` after every dialog opens, `toBeDisabled`/`toBeEnabled` around the type-to-confirm ritual, chip counts after each edit, and the exact list of table rows after the run.
- **Positive matchers only.** The trace recorder renders a negated matcher (`.not.toHaveText(...)`) as a failed step even when it passed (verified: a `.not` assertion mid-test, far from any reset, is labelled `ERROR`). Say what the UI _is_ instead: the exact ordered list of rows, the exact value, the enabled state.
- **Single-element matchers only.** Assertions on element arrays (`expect($$(...)).toHaveText([...])`) run fine but the recorder does not capture them at all. To assert a list, assert `toHaveChildren(n)` on the container and one `toHaveText` per row by position (see `expectTaskNames` / `expectRow` in the operations spec).
- **Value checks are invisible unless they go through `node:assert`.** `expect(string).toBe(...)` on data read from the vault produces no trace step; the recorder captures `node:assert` and element matchers only.
- **Assert the numbers that prove the rule.** When an operation has a non-obvious effect (clock union making a merge total 1h 45m instead of 2h), assert that value through the UI and explain the arithmetic in a comment.
- **Plugin settings are reset before every spec** (`beforeSuite` in `wdio.conf.mts`): the launcher copies this folder's `data.json` — the developer's live settings, since the repo is a vault's plugin folder — into the sandbox, so without the reset a task hidden or a warning dismissed at home breaks the tests. Tests that change settings restore them at the end.
- **Templater is pinned to 2.27.0** in `wdio.conf.mts` and installed disabled; `templater.e2e.ts` turns it on and off again. Raise the pin only after checking the methods `app/vault/templater.ts` calls in the new version's source. That spec also renders the Templater example of `docs/guide/templates.md`, so a broken guide example fails it.
- **The fixture vault must keep `nativeMenus: false`** (`test/vaults/daily/.obsidian/app.json`): Obsidian's native macOS menus do not exist in the DOM, so WebDriver cannot open the issue and color menus without it.
- **Reset in `beforeEach`, expect the last frame to lie.** `obsidianPage.resetVault()` runs before each test and is not a recorded command, so the screenshot of a test's final step may already show the restored vault. That is snapshot latency, not a failing assertion.
- Real Obsidian windows open during a local run. On macOS, `prepareWindow` (`test/specs/support/window.ts`) hides each one as soon as it starts, relaunches included (`app.hide()`, with background throttling off so a hidden window keeps its timers and animation frames), handing the focus back to the app you were using; each launch can still flash it for a moment. A test that opens a window of Obsidian's own (Settings) calls `hideObsidian()` once it is open: while Obsidian is in front, what you type elsewhere lands in the test's next prompt. `E2E_FOREGROUND=1 npm run test:e2e` keeps them visible to watch; the debug and trace configs never hide them.
- **Clicks wait for the page to stand still.** A `beforeCommand` hook in `wdio.conf.mts` holds every WebDriver click until finite animations end: a click lands where its target was a moment before, so a row still flying between tracker lists hands it to its neighbour. Do not add per-test animation waits before clicks.
- **Each test starts from a fresh view when it aims at pixels.** `resetVault()` restores the notes, not the workspace: the daily view stays open, and a timeline opened again on the same note keeps the previous test's scroll. Close the view in `beforeEach` (as `timeline.e2e.ts` does) rather than trusting where the last test left it.
- **Aim at targets well inside the window.** WebDriver aims a pointer (or a click) at the middle of the part of an element that is inside the window, and scrolls a click target only to the window's bottom edge, under Obsidian's status bar. A block half off-screen moves the pointer by a few pixels, enough to cross a snap step on CI only (2026-12-11). Scroll the target to the middle through the DOM first (`scrollIntoView({ block: 'center' })`), and assert where it is when a test aims at an offset from it.

### Hunting flaky tests

- **A test that passes on your machine proves little.** CI runs two Obsidians at once on a slower Linux runner, with other fonts and no title bar: timings and pixel positions differ. Something that is a few pixels or milliseconds short of failing at home fails there. Before calling a fix done, run the suite as CI does, several times: Xvfb and herbstluftwm as in `.github/workflows/lint.yml`, then `WDIO_MAX_INSTANCES=2 npm run test:e2e`. `npx wdio run ./wdio.conf.mts --spec <spec> --repeat 8` repeats one spec; a race between instances may only show in the full suite.
- **Start from the history.** List the failing tests of the recent CI runs (`gh api repos/{owner}/{repo}/actions/runs?status=failure`, then each e2e job's logs): a test failing on every run since one commit is broken, not flaky; one failing now and then across weeks is a race.
- **Record what happens before fixing anything.** Watch the page from the test (a `requestAnimationFrame` or `MutationObserver` log of what is shown, plugin methods wrapped through `executeObsidian` to log their calls), print it, and read it next to a failing run. A guessed cause fixed blind leaves the flake in place; drop a change the recording does not support.
- **A flaky test may be a real bug.** Fix the plugin, not the test, when the race is in the plugin: a user on a slow device meets it too. Example: the plugin recognized only its last write of a note as its own, so two writes in a row made the first pass for a sync, and a goal went uncelebrated (`core/notes/ownWrites.ts`). Never hide a race behind a pause or a longer timeout.
- **Leave a dated note where the fix is** (the comment above it, the commit message): what failed, where, and why, so the next agent does not undo it.

## Documentation

- **Where things go:** `README.md` is the front page (pitch, feature tour, install, how it's built): no reference tables, nothing a guide page already says. `docs/guide/` is the user guide, one page per feature. `CONTRIBUTING.md` (setup, scripts, tests) and `ARCHITECTURE.md` are for developers. `PLAN.md` holds the roadmap, `docs/decisions/` the decisions.
- **A change users can see updates its guide page in the same change.** Feature folder to page: `app/tracking` → `tracking.md`, `app/timeline` → `timeline.md`, `app/stats` → `stats.md`, `app/goals` → `goals.md`, `app/manage` → `task-management.md`, `app/history` → `undo-redo.md`, `app/plan` → `plan.md`, `app/settings` and `app/notes` → `settings.md`, the note syntax (`core/model`, `core/notes`) → `note-format.md`, the daily view shell → `docs/guide/README.md`.
- **Commands:** a command added or renamed appears by its exact name in its page's command table. The `docs.e2e.ts` spec fails otherwise.
- **Tips:** the screen of vault-wide runs shows tips about features hard to find (`core/manage/tips.ts`). A change to a feature one of them describes updates its text, never its id.
- **README:** a new headline feature gets a block in its feature tour; keep it short and link to the guide.
- **Screenshots** are generated, never taken by hand: after a visible UI change, run `npm run docs:screenshots` and commit the changed images of `docs/assets/`. A new view gets a shot in `test/screenshots/docs.shots.ts`, and the demo data it needs in `test/screenshots/demoVault.ts`.
- **Developer docs:** a script or tooling change updates `CONTRIBUTING.md`; a folder change updates `ARCHITECTURE.md` (see Layout).
- **Guide style:** the daily view and the commands are how users work; the note syntax is reference for the curious and for small fixes, never a way the docs ask users to track. Second person, plain words, UI labels exactly as on screen, no internal names (`DailyLogStore`, `consolidateTasks`), sentence-case headings. Links between pages are relative; `npm run docs:links` checks them.

## References

- Obsidian API: https://docs.obsidian.md
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Developer policies: https://docs.obsidian.md/Developer+policies
- wdio-obsidian-service: https://github.com/jesse-r-s-hines/wdio-obsidian-service
