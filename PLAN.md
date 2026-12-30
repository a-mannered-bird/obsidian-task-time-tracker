# Plan

Roadmap and todo lists for the Task Time Tracker plugin: one phase per piece of work, ticked as it lands. Why things are the way they are lives in [the decisions](docs/decisions/README.md), one dated file per decision, linked from the phases they shaped.

## Phase 0: Housekeeping

Decisions: [Foundations](docs/decisions/2026-08-16-foundations.md).

- [x] Strip sample-plugin code from `src/main.ts` (sample commands, modal, status bar, interval, dom event) and `src/settings.ts`.
- [x] Move `MyView.ts` to `src/views/DailyView.ts`; rename `ExampleView` → `DailyItemView`.
- [x] Fix `manifest.json` (`author`, `id`/`name` consistency) and `versions.json`.
- [x] Add Vitest (`npm test`) and wire it into the GitHub workflow.
- [x] Settings: `dailyNotesFolder`, `dateFormat`, `wakeTimeProperty`, `bedTimeProperty`, `unassignedTaskName`, `tagMappings: { tag, emoji, bold, italic, underline }[]`.
- [x] Replace `boldTags` / `italicTags` / `underlineTags` in `tracker.ts` with the tag mapping setting.

## Phase 1: Core (parser + data layer)

Decisions: [Foundations](docs/decisions/2026-08-16-foundations.md).

- [x] `src/core/parser.ts`: line-based parser producing `Task { name, tags, ticked, lineIndex, clocks: Clock[] }` and `Clock { start, end, lineIndex }`; keeps line indexes so the same model can be written back. Replaces the `parseTasks` regex.
- [x] `src/core/note.ts`: `TaskNote` editor (start/stop clock, tick, move last clock line, remove task) rewriting lines and re-parsing, replacing the ad-hoc splices of the script.
- [x] `src/core/dailyNotes.ts` (moment from `obsidian`): `getDailyNotePath`, `getDailyNoteDate`, `isDailyNote`, `getDailyNoteFile`, `addDays`.
- [x] `src/core/dailyLogs.ts`: `DailyLogStore` with `loadByDate` / `loadFile` → `DailyLog { date, file, tasks, wakeTime, bedTime }`, cache keyed by path + mtime, refreshed on `metadataCache.changed`, dropped on delete/rename, `onChange` listeners; `refreshViews()` clears it.
- [x] Interval math in `src/core/intervals.ts`, aggregation in `src/core/aggregate.ts`, time helpers in `src/core/time.ts`, tag styles in `src/core/tags.ts`; `src/utils/` removed.
- [x] Unit tests: parser round-trip, note editor, intervals, aggregation, daily-note paths (`obsidian` aliased to `src/test/obsidian-mock.ts` in Vitest).
- [x] `DailyView.svelte` rewired on `DailyLogStore` (no `Journal` hardcode; live reload on note changes; `now` ticks every minute; running clocks count up to now; missing wake/bed/yesterday show `n/a`).

## Phase 2: Tracking commands

Decisions: [Foundations](docs/decisions/2026-08-16-foundations.md).

- [x] `resolveTargetFile` (`core/dailyNotes.ts`), `getLastEnd` (`core/note.ts`), `addMinutes` (`core/time.ts`) with tests.
- [x] `src/core/toggle.ts`: engine ported from the script with typed `ToggleOptions` (`taskName`, `previous`, `switch`, `tick`, `timeTravel`, `fromLastTask`, `targetState`, `interruption`, `migrate`, `setDuration`), user interaction behind a `Prompts` interface; 13 scripted tests.
- [x] `src/core/taskPicker.ts` (picker order + emoji labels, tested), `src/ui/TaskSuggestModal.ts` (FuzzySuggestModal), `src/ui/MinutesPromptModal.ts`, `src/ui/ConfirmModal.ts`.
- [x] `src/commands/tracking.ts`: 14 commands as `{ id, name, modifiers?, key?, steps }`; "Log interruption from…" = two engine runs. Default hotkeys built from the `defaultToggleHotkey` characters setting (one alternative per character; no default when `modifiers` is omitted).
- [x] `src/commands/frontmatterTime.ts`: Set wake time (default offset -3) / Set bed time via `processFrontMatter`.
- [x] `src/commands/completeJournal.ts` + `src/core/complete.ts` (tested): close running clocks at the bed time (or now), tick clocked tasks, delete unclocked ones after a confirm modal listing them.
- [x] `src/commands/target.ts`: shared target-file resolution + notice.
- [x] Manual check against the QuickAdd macros list; then remove those macros from the vault.

## Phase 3: Flexible statistics views

Decisions: [Foundations](docs/decisions/2026-08-16-foundations.md).

- [x] `src/core/ranges.ts`: resolve range presets (incl. `yesterday`, `last-week`) and `from..to` to `[start, end]` (Monday weeks); tests.
- [x] `DailyLogStore.loadRange(from, to)` + `earliestDate()` (walks only the daily notes folder; resolves the `all` preset), `minutesByTask` in `core/aggregate.ts`.
- [x] `src/core/stats.ts`: `computeRangeStats` — totals by key (zero keys omitted), per-day points (calendar-continuous), averages per day / per logged day, time-of-day (sleep, unlogged, wake/bed as minutes since midnight; always unfiltered); `core/loadRangeStats.ts` glue; tests.
- [x] `task-stats` code block processor (`core/statsOptions.ts` validation with per-key error messages rendered in the note) mounting `StatsView.svelte` via `MarkdownRenderChild`.
- [x] `StackedBarChart.svelte`: per-day stacked SVG bars (theme `--color-*` variables in a fixed order validated for color-vision separation on the default themes: blue, orange, purple, green, red, cyan, yellow, pink; >8 keys cycle the same order through deterministic color-mix variants toward the surface then the ink), hover tooltip with per-key breakdown, legend, HTML axis labels, per-day table kept as fallback under a details element (removed 2026-12-09: the chart and its tooltip already say it).

## Phase 4: User-friendly command access

Decisions: [Foundations](docs/decisions/2026-08-16-foundations.md).

- [x] Daily view split into tabs (Tracker | Stats), last opened tab remembered (`lastDailyViewTab` in data.json), Tracker first by default; Stats = previous content (`DailyStats.svelte`). Removed 2026-11-17: the stats tab is gone for now; the `task-stats` block gets improved first, then the tab is redone on top of it (see Later). A `lastDailyViewTab` still set to `stats` opens the tracker.
- [x] Tab commands (added 2026-11-27): Open tracker tab, Open goals tab, Open timeline tab (`open-<tab>-tab`, from `DAILY_VIEW_TABS` in `core/dailyViewTabs.ts`) open or reveal the daily view on that tab. Each tab button's tooltip shows its command's shortcut once one is set, and nothing otherwise: unlike the other controls, three tooltips inviting to set a shortcut would crowd the tab bar.
- [x] `TrackerTab.svelte`: running tasks with live elapsed time and stop buttons, Switch… and Interruption/End interruption buttons, task list in picker order with click-to-toggle and tick/untick icons (`setTaskTicked`), footer with Set wake/bed time and Complete journal; all through the exported `runTrackingSteps`.
- [x] ~~Quick actions~~ (removed 2026-11-18, settings, commands and tracker chips, with no settings migration): settings list `{ name, taskName, verb: toggle|switch|ensure-on|ensure-off, setWakeTime }` (`commands/quickActions.ts`), each registered as a command (`quick-action-<slug>`, restart to update) and shown as ⚡ buttons in the tracker tab; `setWakeTime` replaces the "Getting up" macro.

## Phase 5: Vault-wide task picker

Decisions: [Vault-wide picker and task management](docs/decisions/2026-08-30-vault-wide-picker-and-task-management.md).

- [x] `src/core/vaultTaskIndex.ts`: lazy full scan over daily notes via `DailyLogStore`, incremental updates from store events, per-name aggregates + occurrence locations; unit tests.
- [x] Picker integration: vault entries in `TaskSuggestModal` (merged ranking, `limit` cap, dedupe, muted styling, loading row), insertion-on-pick via a new `TaskNote` insert helper, `Prompts.pickTask` option wiring (main + migrate pickers only), "include vault tasks" setting.
- [x] Create-from-text row (offer rule, last position, tag parsing; hidden-task resurfacing lands with the hide flags in phase 6).

## Phase 6: Task management panel (read-only + local state)

Decisions: [Vault-wide picker and task management](docs/decisions/2026-08-30-vault-wide-picker-and-task-management.md).

- [x] Management modal (Svelte): table with columns/sort/filter/cap as decided; entry points: command, settings button, tracker-tab button.
- [x] Color map (settings storage, swatch + hex picker, `seriesColor` override in stats views).
- [x] Hide-from-picker flags (settings storage, toggle in row menu, picker exclusion + resurface rule).

## Phase 7: Bulk operations

Decisions: [Vault-wide picker and task management](docs/decisions/2026-08-30-vault-wide-picker-and-task-management.md).

- [x] E2E harness: `wdio-obsidian-service` + fixture vault (a few daily notes covering tags, clocks, collisions), wired into `npm test`/CI as a separate script.
- [x] Consolidation engine in core (rename/merge line rewrite, within-note collision merge, clock union, OR-tick); heavy unit tests.
- [x] `vault.process` runner with progress, summary, failure report; index-derived preview counts.
- [x] Confirm modals (name-typing for delete/merge; light confirm for rename/retag; reference warnings for quick actions and the unassigned task).
- [x] Rename + merge actions (incl. name-keyed settings migration), then delete + retag (add/remove a tag across all occurrences, autocomplete that creates unknown tags).
- [x] E2E tests per operation: run rename/merge/delete/retag through the real UI on the fixture vault and assert the exact markdown of every touched note. (The fixture vault sets `nativeMenus: false`: Obsidian's native macOS menus are invisible to WebDriver.)

## Phase 8: Issue detection

Decisions: [Vault-wide picker and task management](docs/decisions/2026-08-30-vault-wide-picker-and-task-management.md).

- [x] Detectors in core (similarity, duration outlier, tag drift, same-task overlap, stale running clock); unit tests for thresholds.
- [x] Warning column UI: jump-to-line for clock issues, merge shortcut for similarity, one-click overlap consolidation, warnings-only filter.

## Phase 9: Warning dismissals

Decided 2026-09-05: the median-based long-session rule stays despite its false positives on genuine special days (a whole day cooking, a hike with the dog). Instead of tuning it, every warning becomes dismissable, and dismissals are remembered.

- [x] Settings: `ignoredIssueKinds: IssueKind[]` (a whole kind switched off) and `dismissedIssues: string[]` — a store of individual warnings the user dismissed. Keys must survive note edits: clock issues are keyed by kind + task name + note path + the clock's start timestamp (line indexes shift), similar-name by the sorted pair of names, tag-drift by name + the sorted tag-set signature. Rename/merge/delete migrate or drop name-keyed entries (`settingsMigration.ts`), like colors and hide flags.
- [x] Detector output filtered by both stores in core (`issues.ts`: pure, tested), so the panel and the "Issues only" facet only see live warnings.
- [x] Issue menu entries: "Ignore this warning" and "Ignore every <kind> warning"; the row icon disappears on the spot.
- [x] A way back: a settings section listing the switched-off kinds (toggles) and a "Forget dismissed warnings" button (with count); optionally a "Show ignored" toggle in the panel.
- [x] E2E: dismiss a warning through the menu, assert the icon is gone and the flag persisted; re-enable from settings.

## Phase 10: Timeline tab

Decisions: [Timeline tab](docs/decisions/2026-11-11-timeline-tab.md), [Timeline on touch, Duplicate as…](docs/decisions/2026-11-18-timeline-on-touch-duplicate-as.md).

- [x] Core, tested: timeline layout (clusters, columns, expand-right), axis bounds (stretch past midnight, initial scroll target), snapping (zoom step thresholds, magnet targets, Alt bypass, minimum length, running-clock limits), block identity and the one-line clock rewrite.
- [x] Write path: compare-and-swap rewrite by identity, lost-clock acknowledgment, "clock changed elsewhere" notice, Undo notice for the latest edit.
- [x] `TimelineTab.svelte` + third tab and `'timeline'` in `DailyViewTab`: axis, wake/bed lines, blocks with colors and adaptive labels, running block, same-task overlap outline, click to jump.
- [x] Pointer interactions: move and edge resize with ghost, long-press on touch with enlarged handles.
- [x] Try the long-press drag on a real touch device (iPad/phone); only the mouse path is covered by E2E.
- [x] Zoom: gestures anchored on the pointer, −/+/Fit toolbar, `timelineZoom` setting.
- [x] Block menu on click: go to the line, remove the end time, delete the clock line (with Undo); E2E for delete + Undo and remove end.
- [x] Open each note fitted to its day ("Open fitted to the day" setting, on by default); E2E checks the fitted view.
- [x] Keyboard: focusable blocks, arrow-key move/resize, debounced writes.
- [x] E2E: keyboard move, end resize, start resize on a running clock, finishing a running clock, Undo, zoom to a finer step, asserting the exact markdown after each; one real pointer drag (move + resize).
- [x] Pinch to zoom on touch screens, anchored between the fingers; E2E pinch with two WebDriver touch pointers.
- [x] ⋯ button on blocks opening the block menu, for touch screens; E2E.
- [x] Duplicate as… (`duplicateTargets` and the finished-clock rule in core, tested); E2E duplicating to a note task with Undo and to a new task, asserting the exact markdown.
- [x] Alt-drag a block to duplicate it where it is dropped (`dragCopyTimes` in core, tested); E2E to another task with Undo, and to the same task.
- [x] Try pinch zoom and the ⋯ button on a real touch device (E2E runs desktop Chromium with synthetic touch input).
- [x] Draw a block on empty space, pick its task, insert the clock in time order (new task line when needed), Undo; unit-tested in core, E2E for an existing and a new task.
- [x] Migrate to… in the block menu: move a clock, running or not, to another task with its times, Undo (`moveClock` / `moveTargets` in core, tested); E2E to a note task with Undo.

## Phase 11: Tracker tab redesign

Decisions: [Tracker tab redesign](docs/decisions/2026-11-12-tracker-tab-redesign.md), [Tags in the tracker tab](docs/decisions/2026-11-13-tags-in-the-tracker-tab.md).

Day handling ships first: writing into yesterday's note and invisible overnight clocks give wrong data today, whatever the layout.

- [x] Target day in core: today's note created on first write instead of falling back to the latest note; past-note detection for the strip and placeholder; tested.
- [x] Overnight clocks: find a clock still running in the latest earlier note (one cached read through `DailyLogStore`), its card with Stop at bed time / Stop at…, kept out of the bar's switch logic; tested in core, E2E stopping one at bed time.
- [x] Past-day strip with Back to today. No separate setup state: the core plugin's defaults always name today's note, so the tab shows today's empty plan and the first write creates it.
- [x] Bar: in-view combobox with grouped suggestions, Start/Switch, ＋ alongside (Ctrl/Cmd+Enter), Add to list on the create row; empty-state line.
- [x] Switch by default from the bar and the rows; ＋ alongside only while something runs; row order and button set decided in core, tested.
- [x] Now card: elapsed session + day total, Done / Stop, compact cards and Stop all from two running tasks, hidden when nothing runs; Interruption card with paused tasks and End interruption.
- [x] Rows: checkbox left, name reveals the line, note order, Done section (a collapsed group before 2026-11-25).
- [x] Day status line (wake/bed values, wake reminder, muted Set bed time), End day (bed-time prompt + cleanup + confirmation text from core), ⋯ header menu with Manage tasks, quick actions as chips.
- [x] Fixing afterwards: clickable "Started HH:MM" moving the running clock's start; Change in the stop/switch notice moving the hand-off (compare-and-swap); Custom time checkbox removed.
- [x] Past days (2026-11-26): set clocks with start and end instead of starting and stopping; plan-only bar; defaults and validation in core, tested; E2E adding clocks on a past note.
- [x] E2E for every slice, rewriting the tracker-tab specs: switch, alongside, interruption with a parallel task, Done, Add to list, End day, overnight stop, Change after a switch, moving a start (`dailyTarget.e2e.ts`, `tracker.e2e.ts`).
- [x] Give the picker modal (`TaskSuggestModal`) the same grouped look as the bar's suggestions (headers, running label, note counts, Add to list), so both stay consistent. Headings are inserted between the rows, outside them, so they are never highlighted or chosen (`groupBreaks` in core); the note's heading is its day (`Today`, `Monday`…), in the bar too. Add to list is only on the pickers that start a task (`offersPlan`), and closes the picker as dismissed.
- [x] Revised 2026-11-13: no Add to list button inside a row (a button in an already clickable row was confusing). Planning is a mode of its own: a "Plan a task" command (`plan-task`, picker over other notes' tasks and the create row) and a third bar button, "Plan task without starting timer" (list-plus), sticky like Start alongside (`BarMode`/`barAction` in core) with its own placeholder; in that mode the bar lists only other notes' tasks and new ones, as the note's own are already planned.

- [x] Row ⋯ menu on running and idle rows (`rowActions`, `moveTaskLine`, `removeTaskLine` in core, tested); E2E for set stop time, stop from last task end, moves, migrate last clock, delete task.
- [x] Tag slot on every task row (emojis, `+n`, muted `#`; content decided in core, tested).
- [x] Tag popover editing this note's line only (suggestions ordered in core, tested); E2E adding and removing a tag, asserting the exact markdown of the note.

## Phase 12: Overlap in the stats

Decisions: [Overlap in the stats](docs/decisions/2026-11-18-overlap-in-the-stats.md).

- [x] Core, tested: the sweep computing covered, concurrent, per-task exclusive and shared minutes, partners per task; same-task overlaps counted once; Share of covered time in every grouping.
- [x] `task-stats` block: Covered summary with concurrent time, reconciling footer, Overlap % column with the partners tooltip (task mode), header tooltips.
- [x] Chart: hatched shared part per segment (task mode), covered tick on every bar, tooltip with covered and concurrent.
- [x] Restyle `KeyValueTable` (swatches, tabular numbers, muted headers and footer, tooltip cells).
- [x] E2E asserting covered, concurrent and one Overlap % on a fixture day with two concurrent tasks.

## Phase 13: Progression

Decisions: [Progression](docs/decisions/2026-11-18-progression.md).

- [x] Core, tested: previous and usual periods for every range kind (presets, rolling windows, custom spans, `all`), usual over periods with data only, deltas, time-of-day shifts, direction from goals (`deltaTone`; reading the direction from goal lines, latest goal winning, is Phase 14).
- [x] `compare` / `compareWith` options with validation messages.
- [x] Deferred loading of the comparison ranges with the "Comparing…" placeholder.
- [x] Trend column and its tooltip; deltas on the summary and the time-of-day line.
- [x] E2E on a fixture spanning several weeks.

## Phase 14: Goals

Decisions: [Goals](docs/decisions/2026-11-18-goals.md).

Five slices, each usable and reviewed on its own; every slice is checked at mobile width and in the sidebar before it is ticked.

- [x] Syntax and note edits: parser for goal lines and `tag_goals`, `TaskNote` edits keeping and placing goal lines, carry-over on insertion, consolidation rules, End day's "Has goals" group, issue detectors; unit tests with goal lines in every edit's fixtures, E2E for merge and End day.
- [x] Goals tab: cards with rings, steppers and inputs, ⋯ menu, Add goal card, suggested cards, Record goal result… and Set goal… commands, End day's missing-result list.
- [x] Tracker bars with hover and quick edit; per-metric settings (color, emoji, aggregation rule) and the done badge settings.
- [x] Tag goals: `tag_goals` editing from the Goals tab, covered time per tag (carry-over on the first write dropped 2026-11-25).
- [x] Goal stats: `goals` metric and table with streak, `⏱ %` in the main table, goal deltas and direction coloring.

## Phase 15: Tag management

Decisions: [Tag management](docs/decisions/2026-11-26-tag-management.md).

- [x] Core: tag aggregates from the index, filter and sort, exact `#tag` query on the Tasks tab, `tagMappings` without defaults.
- [x] Core: tag consolidation (rename/merge/delete line and `tag_goals` rewrite, goal target sum), mapping and GoalKey settings migration; unit tests.
- [x] Core: similar-tags issue.
- [x] Commands: tag rename, merge and delete flows (preview, confirmation, `runBulkEdit`, notices).
- [x] UI: tabbed modal, tag table, Manage tags command, settings row replacing the mapping list.
- [x] E2E: tag rename, merge and delete through the real UI, asserting the exact markdown.

## Phase 16: Timeline zoom and scroll per note, adding clocks by click

Decisions: [Timeline zoom and scroll per note, adding clocks by click](docs/decisions/2026-11-26-timeline-zoom-and-scroll-per-note.md).

- [x] `rememberView` / `readNoteViews` / `clickedTimes` in core, tested; settings migrated.
- [x] Per-note zoom and scroll, the free strip and click to add in `TimelineTab.svelte`; E2E for the fitted note without a zoom, the zoom and the scroll remembered across notes, a click adding a clock, and a drawing in the free strip.
- [x] Dashed outline of the clock a click would add, on hovering empty space with a mouse; E2E for its span.
- [x] Try the tap to add and the free strip on a real touch device.

## Phase 17: Metric management

Decisions: [Metric management](docs/decisions/2026-11-26-metric-management.md).

- [x] Core: metric aggregates from the index (tasks, notes, last used, units, Total by rule, time row), filter and sort with the time row pinned, exact `goal:<metric>` query on the Tasks tab; unit tests.
- [x] Core: metric rename, merge (through `combineGoals`), delete and unit change rewrites of goal lines, `metricSettings` and GoalKey settings migration; unit tests with collision fixtures.
- [x] Core: similar-metrics and unit drift issues for the Metrics tab.
- [x] Commands: metric rename, merge, delete and unit change flows (preview, confirmation, `runBulkEdit`, notices), emoji and settings changes. A merge combines with the rule the target has once it took in the sources' settings.
- [x] UI: "Manage tracking data" title, Metrics tab and table, Manage metrics command (moved here: it needs the tab), daily view menu item, card ⋯ "Manage metric", settings row replacing the Metrics list.
- [x] E2E: metric rename, merge (asserting a combined `8/15 km`), delete (including a metric only the settings know, replacing the settings-tab spec dropped with the Metrics list) and unit change through the real UI, asserting the exact markdown.

## Phase 18: Tags with goals in the Goals tab

Decisions: [Tags with goals in the Goals tab](docs/decisions/2026-11-27-tags-with-goals-in-the-goals-tab.md).

- [x] Core: tag goal metrics and notes in the tag aggregates, per-metric tag goal counts in the metric aggregates, exact and partial `goal:` query on the Tags tab, time row without a Total; unit tests.
- [x] UI: tag link in the Goals tab's Tasks cell opening the Tags tab filtered to `goal:<metric>`, `—` Total on the Time goals row, `⏱` marker on tags with a goal.
- [x] E2E: the tag link of the Time goals row opens the Tags tab showing exactly the tags with a time goal.

## Phase 19: Where tracking goes

Decisions: [Where tracking goes (onboarding)](docs/decisions/2026-11-30-where-tracking-goes.md).

- [x] Verify against the installed Obsidian how to read the core Daily notes plugin's enabled state and its options while off.
- [x] Core: `noteLocation` + tracking notes settings, config resolution (daily / tracker / unset / blocked), folder + format collision check, move preview (old → new paths, conflicts); unit tests.
- [x] Choice card and blocked card in the daily view, choice modal and blocked notice for the commands, one-line message in `task-stats` blocks, first tracking note notice. (2026-11-30: `DailyItemView` mounts `NoteLocationCard` instead of `DailyView` while the source is not ready; commands get their note through the async `currentTarget` gate; readers see no notes; the plugin remounts the views when the source changes: core plugin toggled (`internalPlugins` `change`), vault files created, deleted or renamed. The E2E settings reset sets `'daily'`.)
- [x] Settings "Notes" section: location dropdown with switch warning, daily notes line, folder / format / template fields with preview, Move them flow. (2026-11-30: `ui/notesSettings.ts`, `commands/moveTrackingNotes.ts`; the old location is remembered while the settings tab stays open, so Move them disappears once it closes. Changed 2026-12-03: the old locations are saved in the settings until their notes are moved.)
- [x] Neutral wording across the UI ("note" instead of "daily note"): confirmations, bulk action tooltips and descriptions, row menu items, empty states, note navigation labels.
- [x] E2E (`noteLocation.e2e.ts`, same fixture vault, core plugin toggled in the spec; the settings reset sets `'daily'` so other specs never see the card): choice card → separate notes (exact markdown with template, notice), daily chosen then core plugin off → blocked card → switch, core plugin off and unset → silent separate notes, and the distinction the detection rests on, as two tests side by side with the core plugin on and nothing chosen: a fresh vault without any daily note (fixture notes removed in the spec) tracks silently into separate notes, while the same vault with one daily note shows the choice card, folder change → Move them (preview, rename, conflict reported). (2026-11-30: Obsidian 1.15 opens Settings in a window of its own, so the move test switches to it and back.)

- [x] Note navigation commands, as the core Daily notes plugin has: Open previous note, Open next note, Open today's note (`commands/noteNavigation.ts`). (2026-11-30: relative to the note commands act on, i.e. the active note or today; a notice says when there is no earlier or later note; today's is created when missing, the first one settling an unchosen location; the view's arrows teach the shortcuts.)

## Phase 20: Undo / redo history

Decisions: [Undo / redo history](docs/decisions/2026-11-30-undo-redo-history.md).

- [x] Core: reverse / forward patch from a before / after pair with context lines, applied to the current text or refused (with what is in the way); unit tests with unrelated edits around the patch, edited patch lines, duplicate lines elsewhere in the note.
- [x] Core: the history (entries per note, transactions, coalescing by key within 2 s, cap of 100, redo cleared by a new action, refused entries dropped, busy kept, notes followed through renames and dropped on delete, labels from notice text); unit tests.
- [x] Record at the write layer: `noteIo` / `targetIo` record each write on the action's `Edit` (a required argument); every action commits it, with its notice or silently.
- [x] Notices: `showUndoNotice` calls the history; the "Undid" and "Redid" notices have no buttons (changed 2026-11-30, they offered Redo and Undo); refusal and busy notices built in core.
- [x] Remove the per-action undo functions (`undoNoteWrite`, the timeline's inverse undos) once their actions record through the history.
- [x] Daily view: undo / redo icon buttons in the top row with tooltips naming the entry, the note when it is not the one shown, and the shortcut; disabled states follow the history. (2026-11-30: the start / end of day labels do not shrink yet when the row runs out of room.)
- [x] Commands "Undo last tracking change" / "Redo tracking change"; ⌘Z / ⌘⇧Z scoped to the daily view outside text fields.
- [x] E2E (`history.e2e.ts`): start, switch, two goal + steps (one entry), then undo ×3 and redo ×2 through the button, ⌘Z, the command, the notice's Redo and ⌘⇧Z, asserting the exact markdown after each step, and a new action clearing redo; a clock line edited by hand, then undo refused with its notice, the next undo applying. (2026-11-30: no timeline drag, the timeline's own spec covers its writes and they share the path; the keys are dispatched in the page, as WebDriver sends the QWERTY Z position, which an AZERTY Mac reads as ⌘W.)
- [x] Update `AGENTS.md` once landed (only the vault-wide operations have no undo).

## Phase 21: Source layout

Decisions: [Source layout](docs/decisions/2026-12-01-source-layout.md).

- [x] Baseline: dependency-cruiser with core purity as errors and cycles as warnings (lists the existing module cycles); `baseUrl` → explicit `paths`; `npm run lint:deps` in CI. (2026-12-01: core may import from `obsidian` only types and the pure helpers `moment` and `normalizePath`, checked by ESLint since dependency-cruiser does not see import names; `DailyLogStore` is the one exception, moved out of core in the prep step. Two cycles found, both through `commands/tracking.ts`: with `goalActions` and with `timelineEdits` (`wrote`). The CI matrix moves to Node 22 / 24, which dependency-cruiser 18 requires. _Changed 2026-12-01:_ one build job on Node 22, the version used locally and by the e2e job; the build only runs tooling, Obsidian runs the plugin in its own Electron.)
- [x] Prep, in the current layout: `wrote` out of `timelineEdits`, `undo.ts` split into plumbing and commands, `INTERRUPTION_TASK` out of `toggle`, `notePicker` extracted, every cycle the baseline listed fixed; cycles become errors. (2026-12-01: `wrote` went to `commands/target.ts`, its notice text to `core/trackingRun.ts` beside `BUSY_NOTICE`. `undo.ts` keeps only the command registration; undo and redo themselves moved with the notice plumbing to `commands/editHistory.ts`, since every notice's Undo button calls them. `INTERRUPTION_TASK` went to `core/note.ts`. `pickNoteTask`, `watchNote` and `loadVaultEntries` went to `commands/notePicker.ts`. `DailyLogStore` moved to `src/app/vault/dailyLogStore.ts` ahead of the move, leaving the `DailyLog` types, a `DailyLogSource` interface for the stats and the now tested `buildDailyLog` in `core/dailyLogs.ts`; core has no ESLint exception left.)
- [x] Move: a script driven by a mapping file (every file placed explicitly) runs `git mv` and rewrites the imports, no logic change; build, lint, svelte-check, unit and E2E green. (2026-12-01: `scripts/move-layout/` (`map.json`, `move.mjs`), with a plain rename so nothing is staged; 201 files moved, 732 imports rewritten. The domain types went to `core/model/types/`, as `types/goals.ts` and the goal grammar `core/goals.ts` would have collided in `core/model/`; only `types/global.d.ts` stays in `src/types/`, so the `types/*` path is gone with the transitional `commands/*`, `ui/*`, `components/*` and `views/*`. Also placed: `core/dailyViewTabs` and `core/shortcuts` in `core/tracking/`, `core/emojiHint` in `core/model/`, `userEdits` in `app/vault/`, `testIds` in `app/kit/`. Both folder orders already hold, checked with a trial config before the enforce step.)
- [x] Enforce: both stacks as errors; `AGENTS.md` (Layout, where new code goes), `ARCHITECTURE.md` with the generated diagram. (2026-12-01: `.dependency-cruiser.cjs` derives the core order rules from one list; app rules: kit imports core only, vault never imports a feature or the shell, features never the shell; `known-folders-only` refuses files outside the listed folders, so a new folder gets its place in the stack first. Each rule was checked against a deliberate violation. `ARCHITECTURE.md` holds two graphs, one per stack, generated by `npm run docs:graph` (`scripts/architecture-graph.mjs`, spaced the way Prettier formats it); CI runs it with `--check`. `scripts/move-layout/` is deleted. ESLint now ignores `.claude/`, where Claude Code keeps its worktrees.)
- [x] Placement review from the import graph. (2026-12-01: `TagEditor` moved from `app/manage/` to `app/tracking/`, its only user, whose `setTaskTags` it calls. `NoteIo` left `core/tracking/trackingRun.ts` for `core/notes/noteRewrite.ts`, which moved there from `core/history/`: how core reads and writes a note, used by history, tracking and vault, now sits in one place. Kit is described as what it is: shared widgets importing only core, some of which know tasks (the task picker, the time prompt), since vault needs them below the features. Left as they are: domain modules whose imports alone would allow a lower folder, kit widgets with one user, `GoalBars` in goals though only the tracker shows it.)
- [x] Second placement review. (2026-12-01: `undoNotice` (a notice with buttons, touching no note) and the tooltip shortcut hints (`shortcuts`, used by the shell, goals and tracking) moved from `app/vault/` and `app/tracking/` to `app/kit/`; `openNoteAtLine` from `app/manage/taskActions.ts` to `app/notes/noteNavigation.ts`, so the tracker and the timeline no longer import manage to open a note; `overlap` from `core/model/` to `core/stats/`, its only user; `goalQuery`, the managers' search filter, from `core/goals/` to `core/manage/`; `frontmatterTime` (start / end of day) from `app/timeline/` to `app/tracking/`, beside its core counterpart `dayBoundaries` and most of its users.)

## Phase 22: Documentation

Decisions: [Documentation](docs/decisions/2026-12-01-documentation.md).

- [x] README rewritten as a front page for users that reads well for someone who does not use Obsidian; the reference material moved to the guide.
- [x] User guide in `docs/guide/`, one page per feature (nine pages).
- [x] `CONTRIBUTING.md` with the developer setup, scripts and tests; license changed to MIT.
- [x] Generated screenshots: demo vault, `npm run docs:screenshots`, images in `docs/assets/`.
- [x] Documentation rules in `AGENTS.md`; `npm run docs:links` in CI; `docs.e2e.ts` checking every command is documented.
- [x] Repository description and topics set on GitHub, empty wiki turned off.
- [x] Decisions moved from `PLAN.md` to `docs/decisions/`, one dated file each, linked from their phases.

Left for later sessions:

- [ ] A first release, then simplify the install sections of `README.md` and `docs/guide/README.md` (download the three files, then BRAT, then the community directory). Depends on the release pipeline below.
- [x] README badges: core coverage (a Shields endpoint badge fed by CI, no Codecov) and "E2E tested in a real Obsidian". Decisions: [Test coverage](docs/decisions/2026-12-08-test-coverage.md).
- [ ] README badges for the version and downloads, once released.
- [ ] A hero GIF (start, switch, the timeline), recorded by hand, replacing the static hero screenshot.
- [ ] GitHub community files: issue templates (bug report with a feature dropdown), a pull request template recalling the documentation rule, `SECURITY.md`.
- [ ] A docs site (VitePress or MkDocs Material) on GitHub Pages over `docs/`, once the plugin is public.
- [ ] A feature registry (tests, last manual test, open bugs per feature), linking each feature to its guide page (point 3 of the health diagnostic).

## Phase 23: Issues in the daily view

Decisions: [Issues in the daily view](docs/decisions/2026-12-02-issues-in-the-daily-view.md).

- [x] Core: the issues of tasks, tags and goals gathered once for the managers and the daily view, those of a row, a card and a clock picked out; unit tests.
- [x] Dot on the gear button, counts in its menu, managers opening on their rows with issues.
- [x] Warning buttons on tracker rows, goal cards and timeline blocks, opening the manager on the task or goal.
- [x] E2E: the dot's tooltip and menu, a warning dismissed from the manager leaving the row, a goal card, a timeline block.

## Phase 24: The screen of vault-wide runs

Decisions: [The screen of vault-wide runs](docs/decisions/2026-12-03-vault-run-screen.md).

- [x] Core: titles, progress and failure texts, how long the screen stays, the hourglass, the tips and their order; unit tests.
- [x] The blocking screen (`runBehindScreen`) replaces the progress notice for every vault-wide operation and for moving the tracking notes; settings migrations run inside it.
- [x] E2E: nothing gets past it, progress note by note, the wait on quit, failed notes, a crash; the commands the tips quote exist.
- [x] Guide and screenshot.
- [x] Tips slide, and are browsed with arrow buttons and keys.
- [x] Views held back during a run and refreshed once (`viewUpdates` in core, tested); the managers group bursts of changes.
- [x] Once shown, the screen waits for the user to close it, so the tips can be read; E2E.

## Phase 25: Tag assignment

Decisions: [Tags in the tracker tab](docs/decisions/2026-11-13-tags-in-the-tracker-tab.md) (changes of 2026-12-03).

- [x] Core: where the popover opens, the slot a dragged chip lands in, retagging in order, the question about the other notes and its warning key; unit tests.
- [x] One chip field for the tracker's popover and Manage tasks' retag: tag colors, drag to reorder.
- [x] The tag popover opens where it shows whole, and follows the panel as it shrinks.
- [x] Saving tags asks: all notes, or this note only, keeping or ignoring the drift warning.
- [x] E2E: both answers with the exact markdown, the dismissed warning, reordering, the popover at the bottom of the list.
- [x] Chips show their tag's emoji.
- [x] A chip's menu: its emoji, its color, and the tag manager filtered to it; the open chips follow renames and deletions.
- [x] Colors, emojis and other settings changed in a manager show at once in the daily view and stats (`liveSettings`).
- [ ] Try the popover above the keyboard and dragging chips on a real phone (E2E runs desktop Chromium).

## Phase 26: Clock warnings open the timeline

Decisions: [Clock warnings open the timeline](docs/decisions/2026-12-04-clock-warnings-open-the-timeline.md).

- [x] Core: finding the block of a warning's clock, and the zoom and scroll that show it; unit tests.
- [x] Long session, clock left running and clock outside the day open the Timeline tab on that day, the block outlined.
- [x] E2E: a long block and a short one, each marked and in view.
- [x] Clocks ending before they start count 0 minutes and have their own warning, which opens the timeline.
- [x] Guide.

## Phase 27: Where colors come from

Decisions: [Where colors come from](docs/decisions/2026-12-04-where-colors-come-from.md).

- [x] Core: a color with its origin, its description and the choices of its menu; unit tests.
- [x] The managers' swatches show inherited and default colors, and name their source.
- [x] The color menu names what shows without an own color.
- [x] The timeline's block menu and the goal cards' menu name what they color.
- [x] E2E, guide and screenshot.

## Phase 28: All goals reached

Decisions: [All goals reached](docs/decisions/2026-12-04-all-goals-reached.md).

Two slices, the celebration first; each is usable and reviewed on its own.

Celebration:

- [x] Core: whether a day's goals are all reached, the crossing that celebrates, the notice and header texts; unit tests.
- [x] Confetti, fanfare and notice from the goal alerts, with reduced motion and a window without focus handled.
- [x] Header of the Goals tab, and the "Celebrate when all goals are reached" setting.
- [x] E2E: the last goal reached, a limit broken afterwards, a day with only limits at End day, the setting off.
- [x] Guide (goals, settings) and screenshot.

Streak:

- [x] Core: the verdict of each day and the days in a row, days without goals skipped; unit tests.
- [x] The count and the last seven days in the banner of the Goals tab, the count in the notice; E2E, guide and screenshot.
- [x] "All goals" row of the stats' Goals table, "All goals shown" in filtered blocks; unit tests.
- [x] E2E and guide (goals, stats) of that row.

## Phase 29: Goal sounds

Decisions: [Goal sounds](docs/decisions/2026-12-05-goal-sounds.md).

Three slices, each usable and reviewed on its own: built-in choices first, then a goal's own sound, then custom files.

Built-in sounds per type:

- [x] Core: the sound of a change (types, muted types skipped, the celebration replacing or falling back); unit tests.
- [x] The built-in list: new synthesized sounds; the 5 CC0 recordings found, approved by ear and embedded within 160 KB, sources listed.
- [x] Settings: the three rows under "Play sounds", the volume slider; the picker modal (click selects and plays, play/stop, Save).
- [x] Guide (goals, settings).

A goal's own sound:

- [x] Core: a goal's own sound in the choice of sound (winning over its type, over goals following theirs).
- [x] "Goal sound…" in the card's ⋯ menu, with "Default (…)"; stored like the goal badges and migrated on rename and merge; unit tests.
- [x] E2E: choosing a goal's sound and the setting it leaves in the plugin data; guide.

Custom sounds:

- [x] Core: custom sound list, what removing one reverts (and its confirmation text), the fallbacks, the leveling gain; unit tests.
- [x] "Add custom sound…": vault audio files, "Import from this device…" into the attachment folder, 10 MB limit, path kept on rename and move.
- [x] Playback of files: 10 s cap with fade, leveling, the missing or unplayable notice with "Replace…", once per sound per session.
- [x] The picker's custom rows: remove (with its confirmation when used), the warning row and its tooltip, Replace.
- [x] E2E: adding, removing a used sound, a missing file shown and replaced; guide.

## Phase 30: Goals without a target

Decisions: [Goals without a target](docs/decisions/2026-12-07-goals-without-a-target.md).

- [x] Core: a `0` target read and typed as no target (`<0` kept), the target stepper stopping above 0, the most recent target of a goal, results asked once for goals without a target (tick, End day's list), the streak skipping days without a target; unit tests. (2026-12-07: `metricTarget` in `core/model/goals.ts` is the one place deciding it, used by the parser, the typed targets and `metricTargetAfter`, which the card's target edit now goes through; an at most target still steps down to `<0`; `latestTarget` in `core/goals/goalStyle.ts`, beside `goalStreak`, waits for the card's "+ Target".)
- [x] Goals tab: card without a ring, values row without `/`, "+ Target" filled with the most recent target, "Remove target" in the ⋯ menu, "no target" on suggested cards. (2026-12-07: "Remove target" shows an Undo notice like Delete goal; the suggested card reads "No target"; the guide's Goals tab section has a "Days without a target" part.)
- [x] Tracker: the dotted line and its tooltip. (2026-12-07: the tooltip reads `🏃 distance · 8 km · no target`.)
- [x] Add goal and Set goal…: "Target (optional)" for a known metric, a unit alone or nothing for a new one. (2026-12-07: both prompts' hints say how to leave the target out; Set goal… with an empty target on a goal the task already has removes its target, as typing it would.)
- [x] Stats: "in all" total on the Goals table's rows and its tooltip; unit tests. (2026-12-07: a goal with no target on any day of the range shows its total alone, "27 km in all"; the Achieved column's help mentions it.)
- [x] E2E: removing a target from the menu and adding it back with "+ Target" (exact markdown after each), a tick asking once, the celebration when removing the last target not reached. (2026-12-07: the celebration spec found that removing a target crossed nothing, so nothing celebrated; the goal watch now reports goals not reached that lose their target (`observeChange`, `cardsReleased`), and `completesAllGoals` counts that change like a goal reached.)
- [x] Guide (goals, stats) and screenshot. (2026-12-07: the guide pages were updated with each step. The README shots keep goals with targets: the demo's Reading goal, until then without a target, gets one (`pages 18/30`, filled in the all-goals-reached shot), so the tracker, hero and all-goals-reached shots changed; the others only moved with the demo's dates and were left as they were.)

## Phase 31: Goal warnings

Decisions: [Goal warnings](docs/decisions/2026-12-08-goal-warnings.md).

Three slices, each usable and reviewed on its own: warnings with the type defaults first, then a goal's own warnings, then system notifications.

Warnings per type:

- [x] Core: the thresholds of a goal (time left or share, the ones skipped, same-minute ones merged), which threshold a change passes (crossed by a running clock, a clock started inside, only the nearest, none for a change made by hand, armed again above), the notice text; unit tests. (2026-12-08: `core/goals/goalWarnings.ts`, `GoalWarningWatch` beside the crossing watch; a change made by hand is told apart by reading the note as it was before the change at the same moment: a threshold that reading had not passed was passed by the change. A goal added by hand inside a threshold stays silent too. Goal cards now say whether a clock counting toward them runs (`running`).)
- [x] The watch: warnings from the goal alerts, beside the crossings; the notice, replaced per goal, closing when the clock stops, "Stop clock" on "at most" warnings. (2026-12-08: a crossing's sound wins over a warning's in the same change; Stop clock reads the note again when clicked and stops what runs then, through the tracker tab's stop, injected from `main.ts` since `app/tracking` already imports `app/goals`.)
- [x] Sounds: the "Limit near" and "Almost there" types and their two synthesized defaults, approved by ear. (2026-12-08: Double tick and Rising pip, approved.)
- [x] Settings: the threshold rows (stepper, unit, remove, "Add warning" up to 3) for "At most goals" and "At least goals"; the two sound rows under "Play sounds". (2026-12-08: the two lists are named "Warnings before a limit" and "Warnings before a target", each with a description; rows save as they change, sorted, and keep their place until the tab is drawn again. Changed 2026-12-08: one row per kind in the settings, its button opening the rows in a modal with Save, and no cap on the number of warnings; the warning sounds moved from "Play sounds" into those modals.)
- [x] E2E: a running clock reaching the default warning of a limit, its notice and "Stop clock" (exact markdown after); guide (goals, settings).

A goal's own warnings:

- [x] Core: a goal's own list replacing its type's, its own warning sound in the choice of sound; stored like the goal sounds and migrated on rename and merge; unit tests. (2026-12-08: `goalWarnings` and `goalWarningSounds` in the plugin data, moved and dropped with the other goal-keyed settings; a custom sound used as a warning sound counts as used, and removing it sends the goal back to its type's. As with crossings, a muted warning never silences another goal's.)
- [x] "Goal warnings…" in the card's ⋯ menu: "Default (…)", "No warnings" or its own rows, and the "Sound" button. (2026-12-08: time and tag goals only; a Warnings dropdown ("Default (5m before)", "No warnings", "Custom", which starts from the kind's list), the settings' rows, the Sound button disabled on No warnings, Save and Cancel.)
- [x] E2E: a goal's own warnings and the setting they leave in the plugin data; guide.

System notifications:

- [x] Verify against Electron's documentation: the permission request, and mobile. (2026-12-08: see the decision; granted without a prompt in Obsidian on macOS, hidden on mobile.)
- [x] A system notification for warnings and crossings while the window has no focus, opening Obsidian on click; "Show system notifications" setting, on by default; guide. (2026-12-08: `app/kit/systemNotice.ts`, called for every kept goal notice; the E2E reset turns it off, the hidden test windows having no focus; a spec checks the notification sent with a stand-in for the API.)
- [x] The figures of a goal's warning following the time. (2026-12-30: `isWarningStanding` in `core/goals/goalWarnings.ts`, `refreshWarningNotices` in `app/goals/goalNotices.ts`; E2E in `planWarnings.e2e.ts`.)

## Phase 32: Goals left out of all goals reached

Decisions: [All goals reached](docs/decisions/2026-12-04-all-goals-reached.md) (changed 2026-12-09).

- [x] Core: the cards taking part in all goals reached (`countedInAllGoals`), used by the celebration (a goal left out crossing or losing its target never completes the day), the banner, the streak of every day and the stats' "All goals" row; the setting migrated on rename and merge like the other goal-keyed ones; unit tests.
- [x] "Leave out of all goals reached" in the card's ⋯ menu, a check mark while on (`allGoalsLeftOut` in the plugin data).
- [x] E2E: the day celebrated without the goal left out, which counts no further once reached; guide (goals).

## Phase 33: Yes/no goals

Decisions: [Yes/no goals](docs/decisions/2026-12-09-yes-no-goals.md).

- [x] Core: the `check` goal kind (parser, formatter, `yes`/`no` reserved as targets), its verdict (pending, met, missed, kept once the day ended), the merge rule (yes if either says yes), carry-over, the card's state and labels, the results asked, the notice text, the mixed-kind warning; unit tests. (2026-12-09: `CheckGoal` in `core/model/types/goals.ts`; `isLimit` and `goalUnit` in `core/model/goals.ts` let the avoidance follow the "at most" paths; `heldByDayEnd` in `goalCards.ts` tells a limit held by the day's end, silent, from a Kept answered, which chimes. The card title reads "Evening · snacks", the metric as written (first "Evening · no snacks", see the decision). A goal to do answered "Not done" turns red without a sound. The mixed-kind warning is a new issue kind, `metric-kinds`.)
- [x] Goals tab: the card (ring, check and cross in place of the steppers, the answer as text, clearing by clicking it again), the ⋯ menu (flip), the celebration and the slip. (2026-12-09: no Remove target, see the decision.)
- [x] Tracker: the badge (first a bar, see the decision), sharing the line of the bars and only beside them, and its two-choice prompt; the tick, Record goal result… and End day asking for every unanswered yes/no goal. (2026-12-09: `promptChoice`, `app/kit/ChoiceModal.ts`, its buttons worded by outcome, the met one focused.)
- [x] Add goal and Set goal…: "New yes/no goal…" and the "Do it" / "Avoid it" step. (2026-12-09: the picker's `create` gives several rows; `yes` or `no` typed as a new metric's target makes a yes/no goal too.)
- [x] Stats: "5 of 7 days" rows, "in all", share and trend; unit tests.
- [x] Manage goals: no Total shows or Change unit for yes/no metrics, merge refused across kinds, the mixed-kind warning. (2026-12-09: the Total reads "3 of 5 yes", yes answers out of the goal lines.)
- [x] E2E: answering on the card and clearing it (exact markdown), the tick prompt, a merge of two yes/no metrics (exact markdown). (2026-12-09: `test/specs/yesNoGoals.e2e.ts`, with adding a goal to avoid from the Add goal card.)
- [x] Guide (goals, note format, task management, stats) and screenshots. (2026-12-09: the demo's Run has `stretching yes/yes` and Cooking `takeaway /no`, Deep work's goal is a suggestion, five goals to reach; the screenshots' sidebar is 400px wide, for cards two by two.)

## Phase 34: Mutation testing

Decisions: [Mutation testing](docs/decisions/2026-12-09-mutation-testing.md).

- [x] StrykerJS on `src/core/`, run locally: `npm run test:mutation` (incremental, type-checked mutants), `stryker.config.json`, the three packages pinned at 9.6.1; CONTRIBUTING.
- [x] First full run: score, run time, survivors sorted into notice wording and real gaps. (2026-12-09: 78.6% of 11,077 mutants killed, 82.0% of those covered, in 9 minutes on 6 workers; 4,326 refused by the type checker. Of 1,443 survivors (281 without coverage), 402 changed a string, about half of them wording; the rest are logic: 397 conditions, 207 comparisons, 105 array or string methods, 82 arithmetic, 55 regexes. Weakest: `history/patch.ts` at 49%, `trackingRun.ts` 55%, `goalsTable.ts` 58%.)
- [ ] ~~UI-wording survivors silenced where they are (`// Stryker disable next-line StringLiteral: UI wording`).~~ Dropped (2026-12-09): done on 257 lines (78.6% to 81.8%), then removed. i18n will take the wording out of core instead (see Later), so wording survivors stay in the report until then.
- [ ] Meanwhile: run it on single modules that are settled and costly to get wrong, and test their gaps: `history/patch.ts` (undo and redo, 49%) first, then the parser and the clock union. Not to raise the score.

After the product settles, and after i18n:

- [ ] A full pass: tests for the real gaps, decisions first.
- [ ] Decide on a weekly CI job (read only, report as an artifact) and a break threshold under the score reached.
- [ ] Stryker 10.x once `svelte-preprocess` accepts Babel 8.

## Phase 35: Goal alerts and sync

Decisions: [Goal alerts and sync](docs/decisions/2026-12-09-goal-alerts-and-sync.md).

- [x] Core: the wait for sync (start, wake after a gap in the ticks, 5 s of quiet, 60 s at most, ended by a local change), the moment a time goal crossed from its clocks, the missed crossings since a moment and their notice text; a note change saying whether it was made on this device; unit tests. (2026-12-09: `core/goals/syncWait.ts` and `core/goals/missedCrossings.ts`; `describeCrossing` takes the time of a crossing told later; `DailyLogChange.local`.)
- [x] Local changes: the plugin's writes recorded by content, matched with the editor log; vault-wide runs left outside. (2026-12-09: `DailyLogStore.expectWrite`, called by the one write of `app/vault/target.ts`; the editor log is the `userEdits` already kept for `saveOpenEditors`.)
- [x] Goal alerts: outside changes move the baseline silently (warnings still close), the wait after a start or a wake, the first look, the missed notices; "last awake" in the vault's local storage. (2026-12-09: the wait starts at load and counts the vault's events from layout ready; `app.loadLocalStorage` needs Obsidian 1.8.7, the `minAppVersion` already.)
- [x] E2E: specs that crossed goals by writing the note from outside now do it on the device; a note written from outside crossing nothing. (2026-12-09: `writeOnDevice` in `test/specs/support/vault.ts` writes as the plugin does; four specs of `goals` and `allGoals` use it for their crossing change.)
- [x] Guide (goals). (2026-12-09: "On several devices" under Done badges and sounds.)
- [x] A perfect day completed while away celebrated on return, yesterday's note looked at after a start; unit tests, E2E, guide. (2026-12-28: `missedPerfectDay` in `core/goals/missedCrossings.ts`, `firstLook` in `app/goals/goalAlerts.ts`; E2E in `allGoals.e2e.ts`.)
- [x] A goal reached while away told when its clock still runs, and the goals over several days timed over all their days; unit tests, E2E, guide. (2026-12-30: `missedCrossings` in `core/goals/missedCrossings.ts`; E2E in `allGoals.e2e.ts`.)

## Phase 36: Period goals

Decisions: [Period goals](docs/decisions/2026-12-10-period-goals.md).

- [x] Core, model: the `@week` / `@month` / `@year` token (full-width `＠` read, ASCII written) and `Nx` on yes/no goals in the parser and formatter; one goal per period in `combineGoals` and the merge rule; the line holding the day's result (the shortest period's) and moving it when that goal is deleted; the new issues (result on two lines, misplaced `Nx`, unit ending with a period token, unknown period); unit tests. (2026-12-10: `period` on every goal and tag goal, `times` on yes/no goals; `GoalKey.period` is optional, absent for a day, so the keys saved in the plugin data keep naming their goal, and `goalKeyId` of a day is unchanged. `updateGoal` shows a period goal the day's result and writes it back to the shortest line, `removeGoal` hands it on, `setGoals` moves it onto a shorter goal added; tag goals are keyed by tag and period (`TagGoalKey`, `removeTagGoals` takes a predicate), merged per period. Issues: `goal-results` ("Goal result written twice"); the period and count problems are goal lines not understood. No issue for a unit ending with a period token, see the decision. Until the Goals tab step, the app creates day goals only and its tag goal cards edit the day's goal of a tag.)
- [x] Core, periods: the "First day of the week" setting replacing the hardcoded Monday of `stats/ranges.ts`; the period of a date; combining a period (metric rule, days without a value, every day's clocks for time and tag goals, the last target wins); yes/no frequency counts; unit tests. (2026-12-10: `core/notes/periods.ts` (`WeekStart`, `startOfWeek`, `periodOf`, `daysThrough`) and `core/notes/periodGoals.ts` (`taskGoalTotal`, `tagGoalTotal`, `taskPeriodTarget`, `tagPeriodTarget`, `checkCountTarget`: a yes/no goal's count as a number of days, so it is judged like any target), in `notes` as the lowest folder they need. `firstDayOfWeek` in the settings, Monday by default, read by the stats' ranges and weekly streak dots; its control in the settings tab is the Settings step.)
- [x] Core, goals: the card's and bar's values (period total through the note's day, the note's target, pace tick), crossings and celebration on the period total (the "at most" kept at the end of the period, End day on its last day), left out of all goals reached, streaks in periods with the period-aware skip, the prompts asked, the notice texts; per-goal settings keyed by period (daily key unchanged), migrated on rename and merge; goal warnings on the period's time left; unit tests. (2026-12-10: `goalCards` and `tagGoalCards` take a `PeriodContext` (the note's day, the week start, the metric rules, the other notes); a period card's `achieved` is the period through the note's day, its `target` the note's own line's, with `dayValue` and `pace` (null for an average, min, max or last); a limit is done only on the period's last day once over. `countedInAllGoals` leaves period goals out. `goalStreak` / `tagGoalStreak` count periods, the running one counting once met; the skip setting is the same key. `unmetMetricGoals` and `missingResults` ask each metric once, on the line holding its result. Notices name the period (`periodPhrase`, `describeCardGoal`). Keys of other periods already carried the period, so migration needed nothing new. In the app, `periodNotes` (`app/kit`) gives the vault index's notes; the goal alerts build the index first for a note with period goals and start it quietly, so a weekly goal judged at first on one note never chimes once the week is read. Until the tab steps: the Goals tab and the tracker bars judge period goals on the index's notes only once it is built, and do not refresh on another note's change; the result prompt's period values are the Goals tab step.)
- [x] Goals tab: the period card (title, today's field beside the period total, pace tick, the segmented ring of frequency goals), the "Per" choice and the "How often?" step in Add goal, Set goal…, Add tag goal and Set tag goal…, the period-aware skip label, Group by: Period with its header summary. (2026-12-10: helpers in `core/goals/periodCards.ts`: `periodName`, `periodTitle`, `cardName`, `periodTotalLabel`, `describePace`, `describeDayAnswer`, `streakSkipLabel`; `describeGroupReached` in `allGoals.ts`. The card's controls are named with the period, `Run · distance (this week)`, so a task's daily and weekly goals of a metric stay apart. The text prompt gained a dropdown (`app/kit/periodPrompt.ts`); a tag goal may be set for any tag, one per period. The Goals tab and the tracker bars refresh on any note's change. Fixed on the way: the result and answer prompts keyed the goal without its period. E2E: `test/specs/periodGoals.e2e.ts`; the demo's Run has a weekly distance goal.)
- [x] Tracker: the shortest period's bar per task and metric, the next one when hidden, longer periods in the tooltip; period bars with the pace tick. (2026-12-10: `trackerGoals` gives a `TrackerGoal` per metric, `{ card, longer }`; `describeGoalBar` takes the longer periods. A yes/no metric's badge follows the same rule. E2E in `periodGoals.e2e.ts`.)
- [x] Settings: "First day of the week" (Monday, Sunday, Saturday). (2026-12-10: first in the Goals section, `WEEK_START_NAMES` in `core/notes/periods.ts`; E2E in `periodGoals.e2e.ts`.)
- [x] Stats: period rows (overlapping periods judged whole, "Weeks met", a dot per period, trend), period time goals in the main table's `⏱ %`; unit tests. (2026-12-10: `core/goals/periodVerdicts.ts` judges a period goal's periods whole (`judgePeriods`, the open one pending), shared by the streaks and the stats. `computeGoalStats` gives a period goal a row of periods (`days` holds one status per period); `loadRangeStats` reads the rest of those periods (`wholePeriodsSpan`), the comparison's earlier ranges too. The Days met column became **Met**, `3 / 4 weeks` on a period row, its tooltip naming the periods judged; a period yes/no row reads `5 of 6 days · 2 weeks`, an avoidance `1 of at most 2 days`. The main table's `⏱ %` takes the shortest period's time goal, as the tracker does.)
- [x] Manage goals: the periods in use on each row, actions across periods. (2026-12-10: `metricInfos` gives each row its `periods`, shown beside the name once one is longer than a day (`describeMetricPeriods`); its total and its yes/no count take each task's day once, from the shortest period's line holding a result. Rename, merge, delete and Change unit already matched a metric on every period; `planGoalMerge`, shared by task and metric merges, now moves a day's results left on longer periods' lines onto the shortest's (`settleDayResults`, a `rewritten` output). E2E in `metrics.e2e.ts`.)
- [x] E2E: adding a weekly goal beside a daily one and recording a result (exact markdown, the result on the daily line), deleting the daily goal (the result moved), a weekly goal crossed from an earlier day's result, a yes/no frequency goal, a rename merging period goals (exact markdown; a metric merge done with Manage goals). (2026-12-10: `periodGoals.e2e.ts` and `metrics.e2e.ts`. The crossing is a weekly time goal reached on today's note by a clock, most of its time on yesterday's: only today's note rings, and only time goals get a notice, a typed result needing no telling. The yes/no goal of 3 times a week is answered on its card, its ring reading `Done. 3 days of 3 days`.)
- [x] Guide (goals, note format, stats, settings, task management), tips if one describes goals, and screenshots (a weekly goal in the demo vault). (2026-12-10: the pages were written with each step; this pass adds the README's period goals, a tip (`period-goals`), the notice only time and tag goals get, and a shot of the demo's weekly card, `period-goal.png`, in goals.md.)

## Phase 37: Icons instead of emojis

Decisions: [Icons instead of emojis](docs/decisions/2026-12-10-icons-instead-of-emojis.md).

- [x] Core: `icon` replaces `emoji` in tag mappings and metric settings (old values dropped on load, unavailable ids kept), defaults `lucide-timer` / `lucide-target`; labels as icon and text (pickers, timeline blocks), tooltips without the icon; the icon picker's model (sections, search on names, grid moves); unit tests. `emoji.ts` and the emoji hint removed.
- [x] Icon picker modal (`app/kit`): search, Current / None, Used, All icons, previewed in the target's color, arrows and Enter, the unavailable icon flagged.
- [x] Every symbol drawn with `setIcon` in its color: tracker row slot, tag chips, task pickers, timeline blocks, goal bars and badges, goal card ring, all goals reached, Tags and Metrics managers; opened from the tag menu, the ring and the managers.
- [x] E2E: picking a tag's icon from its chip (search, arrows, Enter) and seeing it on the tracker row; the specs that typed emojis.
- [x] Guide (tracking, goals, task management, settings), README, screenshots.
- [x] Lucide's tags and categories (changed 2026-12-11): generated data (`npm run icons:metadata`), search ranking name words, then tags and categories, then fuzzy names; the icons grouped by category under sticky titles, a menu jumping to a category; unit tests, E2E (a tag search, browsing a category), guide.
- [x] Icons left out of the picker (2026-12-11): editor and app controls, code syntax, badge variants and duplicates under old names, 779 of 1,504 (rules in `scripts/icon-exclusions.mjs`, written into the generated data); never out of Current or Used; unit tests, guide.

## Phase 38: Timeline grid

Decisions: [Timeline grid](docs/decisions/2026-12-11-timeline-grid.md).

- [x] Core: `gridLines` (lines and labels by zoom) and `anyBlockBetween`, tested.
- [x] Lines by level, sticky labels, the grid as a sheet beside the label column, the empty-view hint in `TimelineTab.svelte`; guide and screenshot.
- [x] Follow-up (2026-12-11): the sheet a shade lighter than the page in dark themes, with grid lines drawn from the text color so they stay visible on it; a clock added, duplicated or retimed before the start of day, or on a day without one, moves the start of day to the earliest clock (`dayStartTakingIn`), said in the edit's notice; unit tests and E2E. (Changed 2026-12-11: removed, see Phase 39; the first clock added on a day without a start asks for it instead.)
- [x] The warning outline on blocks starting before the start of day or ending after its end (changed 2026-12-11 for the warning too: it used to need the whole clock outside the day), from the marks as drawn (`outsideDayBlocks`, sharing `outsideDaySide` with the outside-day warning); unit tests, guide.
- [x] The note's day (`Friday 11th`, `formatTimelineDay`) at the left of the sticky toolbar; unit test, guide, screenshot.

## Phase 38: New goal form

Decisions: [New goal form](docs/decisions/2026-12-11-new-goal-form.md).

- [x] Core: the form's reading (name refused when taken or unwritable, number or yes/no, target and unit with its period, the count of a yes/no period goal, every field's error at once), the "Total shows" choices named after the unit typed; unit tests. (2026-12-11: `core/goals/newGoal.ts`; `TOTAL_SHOWS_HELP` and the How often wording moved there, shared with Manage goals and the yes/no steps.)
- [x] Picker: "New goal…" first, even with nothing typed (`createFirst` on `pickOption`), left out on a known metric's exact name.
- [x] The form (`app/goals/NewGoalModal.ts`): Name, Type, then Target and unit, Per and Total shows (changed 2026-12-11: both with a description, Total shows a menu with examples per rule), or Goal, How often and the count; the rule saved in the metric settings once the goal is written.
- [x] E2E: a number goal with its Total shows (exact markdown and the setting), a yes/no goal to avoid twice a week; specs picking Time type its name. Guide (goals).

## Phase 39: Days without a start or end

Decisions: [Days without a start or end](docs/decisions/2026-12-11-days-without-start-or-end.md).

- [x] Stats: a past day without an end of day gets no unlogged time (today's note still counts up to now), and the `time-of-day` section counts the days left out, in a tooltip on the unlogged figure (changed 2026-12-11: on the start and end of day instead, each counting the days without it); unit tests, guide (stats). (2026-12-11: the past-note rule moved to `core/notes/dailyNotes.ts`, `isPastNote`, shared with the stale-clock warning; the latest note comes from `DailyLogSource.latestDate`.)
- [x] Core: the days warning (past notes with a clock and no start or end of day, the `isPastNote` rule), a kind raised on days rather than tasks, tags or goals; unit tests. (2026-12-11: `DayIssue` and `detectDayIssues` in `core/index/issues.ts`, apart from `TaskIssue` since it names no task; no dismissal key, as a day cannot be dismissed alone. A note with a clock still running is not flagged for its end, left to the stale clock warning whose stop asks for it.)
- [x] Gear menu: the line counting those days, its submenu of dates, each opening the day in the daily view and asking for the missing start, then end; the kind in Settings → Warnings. E2E (exact frontmatter after answering), guide (task management, daily view). (2026-12-11: a second menu at the gear menu's place, Obsidian having no public submenu; `promptMissingDayMarks` in `app/tracking/frontmatterTime.ts`; the kind's switch in Settings comes from `ISSUE_KINDS`.)
- [x] The next day asks: core decides when (the first clock of a note, the latest earlier note with clocks has no end and no running clock), the end prompt first, with its warning accent and the day in its title, then today's start; cancelling skips the end only. Unit tests, E2E, guide (tracking). (2026-12-11: `previousDayToEnd` and `previousDayEndQuestion` in `core/tracking/dayBoundaries.ts`, asked through `applyTrackingSteps`' `endPreviousDay`, once, before the start prompt; only the tracking commands and tab ask it, not a clock added to a past day. The prompt's `warning` option in `app/kit/timePrompt.ts`. The E2E helper `answerStartOfDay` cancels the question, since the fixture notes have no end of day. Follow-up: a first clock added on the timeline asks too (`askPreviousDayEnd` after `addClockLine`), never on a day that is over. Then, on a day without a start of day, it asks when the day started (`promptFirstDayStart`), replacing the rule that moved the start of day to clocks written before it (`dayStartTakingIn`, removed). Follow-up: the gear line starts with "Issues:"; a day picked there opens on the Timeline at its first or last clocks (`TimelineReveal` with an `edge`, `clocksEdge`); both kinds of prompts name the first or last task and its time (`dayMarkReminder`).)
- [x] Timeline: right-click on empty space offers starting the day, ending the day or adding a clock at the snapped time, start and end left out when they would cross each other; core for what the menu offers, unit tests, E2E, guide (timeline). Check that a long press opens it on touch screens. (2026-12-11: `emptySpaceActions` in `core/tracking/timeline.ts`, at the time a click points at, the bounds of dragging the lines, so the end is never offered before the last clock; on touch screens a long press still draws a clock, the menu being for a mouse or trackpad.)

## Phase 40: Task notes

Decisions: [Task notes](docs/decisions/2026-12-14-task-notes.md).

- [x] Syntax: `[note::…]` line kind in the parser, placed after goal lines and before clocks by every `TaskNote` edit, `<br>` to and from line breaks, the field read up to its last `]` (wikilinks); the text rules (empty removes, outer blank lines trimmed); unit tests with note lines in every edit's fixtures. Recheck the Live Preview rendering of a link closing next to the field's `]`. (2026-12-15: `core/model/noteField.ts`; `Task.noteFields`, several hand-written note lines read as one note and become one line on the next save. Rechecked in Obsidian 1.15.1: in Live Preview the link works and is drawn as a link, but Obsidian hides its closing `]]` and keeps its opening `[[`, so the line reads `[note::see [[Race plan]`; cosmetic, left as is.)
- [x] Core edits: merge and rename join notes (target first, identical kept once, idempotent); planning from another note never copies the note; End day and Complete journal keep unclocked tasks with a note; unit tests.
- [x] Settings: the "always ask" task list, migrated on rename, merge and delete; `askGoalResultsOnEndDay` renamed for results and notes, with its migration.
- [x] The note modal (multi-line field, `[[` completion (2026-12-15: a list of the plugin's own, `AbstractInputSuggest` refusing a textarea), Delete, Always ask when completing), from the row ⋯ menu (Add note / Edit note) and a command; undoable, no notice in the Tracker tab.
- [x] Row note icon with the note in its tooltip, click to edit; "Add note" / "Edit note" action on the tick notices.
- [x] Ticks: the note modal as the last step of the goal result round for "always ask" tasks, End day included, its skip checkbox covering both.
- [x] Tip in `core/manage/tips.ts`; guide (note-format, tracking; the command in its table); screenshots.
- [x] E2E: a note added, edited with a link and deleted from the row (exact markdown), a tick asking for it, a merge joining two notes, End day keeping an unclocked task with a note. (2026-12-15: `test/specs/taskNotes.e2e.ts`, plus Add note on a finished task's notice.)
- [x] Lines completed from the same task's notes on other days while typing (2026-12-16): `core/model/noteLineSuggest.ts` with unit tests, the modal's list, E2E, guide and tip.

## Phase 41: Note templates

Decisions: [Note templates](docs/decisions/2026-12-14-note-templates.md).

- [x] Templater: the commands of a new note's template run when the plugin creates it (`overwrite_file_commands`, awaited before the first write), and when the template is applied to an empty note (`parse_template`, written as one undoable write); notices for Templater off and template errors.
- [x] Daily view strip while today's note is missing or blank: Apply template, or a hint pointing to the Daily notes or the plugin's template setting, or a template set but not found; texts and the offer in `core/notes/noteTemplate.ts`, unit tests.
- [x] Guide: `templates.md` (simple template, Templater template planning by weekday), linked from the strip, the guide index, settings and tracking.
- [x] E2E (`templates.e2e.ts`): Apply template on an empty today's note (exact markdown, Undo) and on a missing one, the no-template hint and its Open settings.
- [x] Check the Templater runs by hand in a vault with Templater 2.27 (not in the fixture vault): the weekday template of the guide on creation and on Apply template, its trigger on new files on and off, a prompt answered, a template error. (2026-12-14, a throwaway spec installing Templater: all as designed; the prompt is asked once and the first clock lands after it. With the trigger on, a template that fails on creation shows Templater's error notice twice, its trigger running the still raw note again: harmless, left. The guide's Templater example sits behind `<!-- prettier-ignore -->`: Prettier reformats Markdown code blocks and broke its tags.)
- [x] Templater runs only with its "Trigger Templater on new file creation" setting on; off, the template goes in as written with a warning that stays, Dismiss and Open settings (2026-12-15).
- [x] E2E with Templater (`templater.e2e.ts`, Templater pinned to 2.27.0 and installed disabled for the other specs): creation and Apply template with its trigger on, the template left as written with its trigger off (the warning staying, Open settings highlighting the trigger), a prompt asked once before the first clock, both errors, and the guide's example rendered for a Monday, Tuesday, Saturday and Sunday.
- [x] Strip, second pass (2026-12-14): no icon; the guide link on the words naming the template ("your template", "set a template") instead of a separate link; Open settings flashes the template field (`openSettingAt`, by its name as shown: "Template file location" in the Daily notes tab, the plugin's "Template", or "Where tracking goes" until a location is chosen); shown only once two notes of earlier days exist (`countNotesBefore`). Warning notices (warning and time left) stay 8 s instead of 4 s when they have no buttons (`isWarningNotice`). The hint lost its × the same day, then got it back with rules: hidden a month after the first dismissal, for good after the second, both forgotten once a template is added or removed or the location changes (`templateHint`, `isHintHidden`, `seenHintContext`); Open settings in the accent color.
- [x] Screenshot of the strip in `docs/assets/` once its look settles (`template-strip.png`, taken by `docs.shots.ts`, shown in `templates.md`).

## Phase 42: New note syntax

Decisions: [Note syntax](docs/decisions/2026-12-15-note-syntax.md).

- [x] Migration script, written first, while the old parser is there to check it: tracking notes and note templates, dry run by default, each note compared before and after, safe to run again. Clock dates dropped when they are the note's; a clock that was reversed keeps a dated end, so it stays reversed. Templater expressions in goal and note lines kept as they are, those in clock lines reported. (2026-12-15: `scripts/migrate-note-syntax/`, since deleted, written once the new parser existed, with a copy of the old grammar to compare both readings of each note. Only the lines the old plugin read under a task are converted; the others are listed and left.)
- [x] Parser and formatter: `clock:`, `goal:`, `note:` lines; clocks read against their note's date (every caller of `parseTasks` has to give it), `now`, dated starts and ends, the lenient separators; one `note:` per line of text. Unit tests. (2026-12-15: `core/model/clockLine.ts`; `parseTaskBlocks` reads a note without its day, `parseTasks` and `TaskNote` take it, `NoteIo.day` carries it.)
- [x] The task's block: the user's lines skipped, the end at the first line not indented or the next checkbox. Every `TaskNote` edit leaves those lines in place, their position checked for inserted and sorted lines. Merge moves them to the surviving line; delete, and any other action removing a task line, turns that line into a plain bullet when it has some. Unit tests with user lines in every edit's fixtures, E2E for merge and delete. (2026-12-15: a first line goes right below the task line, above the user's: after a sub-bullet it would read as part of it. The delete preview says when lines stay.)
- [x] Clocks by the minute, seconds written only for an end in its start's minute and for a start in the minute of another clock of the task (the migration script follows the same rule); the workarounds for seconds reviewed, those no longer needed removed. Unit tests. (2026-12-15: `settleSeconds`. A clock stopped keeps its start as written, seconds included, as it is found again by it.)
- [x] Issues: "Clock line not understood" beside the goal one, showing the line; "Clock ending before it starts" kept for ends that can still be reversed (a dated one, or seconds within one minute); the long session warning unchanged. Unit tests, guide (task management). (2026-12-15: kind `clock-syntax`.)
- [x] Metric names: lift the refusal of brackets if nothing else needs it (`metricOperations.ts`: they would end the `[goal::…]` field).
- [x] Fixtures, unit tests, E2E specs, demo vault and screenshots in the new format.
- [x] Guide (note format, goals, templates, task management) and `AGENTS.md`.
- [x] Run the script on the real vault and its templates (by Damien, after a backup), then delete it. (2026-12-15: script deleted, never committed.)

## Phase 43: Light styling of the plugin's lines

Decisions: [Note syntax](docs/decisions/2026-12-15-note-syntax.md).

- [x] Reading view: the words `clock:`, `goal:` and `note:` drawn as their icons in a softer color, repeated `note:` labels hidden, in tracking notes only. (2026-12-15: `app/notes/lineIcons.ts`, over `core/model/lineLabels.ts`. A rendered line does not say which line of the note it comes from, so they are matched by their order, and left as text when the counts differ.)
- [x] Live Preview: the same, the line being edited showing its text.
- [x] E2E for both views (`lineIcons.e2e.ts`), guide (note format), screenshots.

## Phases 44 to 48: Planning the day (dropped)

Decisions: [Planning the day](docs/decisions/2026-12-15-planning-the-day.md).

- [ ] ~~Planned slots, suggested lengths, Plan my day and Replan, plan alerts, Plan tomorrow.~~ Dropped (2026-12-19): built (44 to 46 and 48), then removed before any release. Slots made the Timeline a calendar planner, which the plugin is not meant to be. To rethink as a forecast of the day: how long the tasks will take, whether they fit, whether the goals will be met. Rethought as [Phase 52: The Plan tab](#phase-52-the-plan-tab).

## Phase 49: Goal speed

Decisions: [Goal speed](docs/decisions/2026-12-07-goal-speed.md).

Built on 2026-12-08 as "Goal pace" on the branch `claude/goal-pace`, which was never merged; ported on 2026-12-16 under its new name, "pace" now being a period goal's.

- [x] Core (`core/goals/goalSpeed.ts`): the speed of a goal (summed metrics only, over the task's tracked time), its text per hour, the split of a day by the tasks running alongside, the speed by how days were spent; a period goal's over its period so far. Unit tests.
- [x] Goals tab: the speed beside the values and its tooltip. Tracker: the speed in the goal bar's tooltip. The result notice ends with it.
- [x] Stats: the Goals table's Speed column, shown once a goal has one, period goals over the periods they judge. Unit tests.
- [x] E2E (`goals.e2e.ts`, `periodGoals.e2e.ts`, `stats.e2e.ts`) and guide (goals, stats, tracking).

## Phase 50: Quiet goal cards

Decisions: [Quiet goal cards](docs/decisions/2026-12-16-quiet-goal-cards.md).

- [x] Goals tab: the cards' details (− / +, the speed, a period's day, the fields' boxes) under the mouse, with the keyboard's focus, or once tapped; − / + always on touch screens. E2E (`goals.e2e.ts`), guide and screenshots.
- [x] Reverted on 2026-12-16: the cards show all their details at all times.

## Phase 51: Record streaks

Decisions: [Record streaks](docs/decisions/2026-12-19-record-streaks.md).

- [x] Core: the best streak before the current one, for a goal (days and periods, the skip setting, days without a target) and for perfect days (the goals left out); whether the current one is a record (strictly longer, an old best of at least 3); the labels and the notice's sentence; unit tests.
- [x] Goals tab: the pill with the crown on a record goal's row, its label naming the old best, the stamp on the crossing that makes the record.
- [x] Banner: the crown leading the streak's line and the "Your longest streak" chip; the celebration's notice adding the new best.
- [x] E2E (`goals.e2e.ts`, the banner's spec): a streak beating its best, one equalling it, a first streak; guide (goals) and screenshots. (2026-12-19: `core/goals/streaks.ts` holds `streakOf`, `isRecord`, `isNewRecord` and the labels; `goalStreak`, `tagGoalStreak` and `allGoalsStreak` return a `Streak`, its `previousBest` beside the count. The first streak is unit-tested only. Screenshots unchanged: the demo vault's streaks are too short to hold a record.)

## Phase 52: The Plan tab

Decisions: [The Plan tab](docs/decisions/2026-12-19-plan-tab.md).

- [x] Note syntax: `estimate:` lines in the parser, the formatter and every task edit (sum per task, rename and merge add them up, delete keeps them with the task), light styling icon, templates. Unit tests. (2026-12-19: `core/model/estimate.ts`; `TaskBlock.estimates` keeps unreadable lines with `minutes: null`, written back as they are; `TaskNote.setEstimate` replaces a task line's estimates. Templates copy lines as written, so nothing was needed there. The note format guide describes the line.)
- [x] Core: capacity (start and end of day, the weekday medians, the override), gone, left, spent as wall-clock time, alone shares from the weekday's history, costs. Unit tests. (2026-12-19: a new core folder, `core/plan`, between `index` and `manage`: `capacity.ts` (`dayCapacity`, `usualBound`, `sameWeekdayBefore`), `spent.ts` (`daySpent`, minutes by the exact set of tasks running), `planTasks.ts` (`aloneShare` over `taskContexts`, `planTasks`, `planFit`). `median` moved to `core/model/aggregate.ts`, shared with the issues.)
- [x] Core: suggestions and their order, the suggested estimate (median, goal floors, metric need, the "at most" cap), the six warnings and their actions. Unit tests. (2026-12-19: `usual.ts` (usual time, usual weekdays, weekday speed), `estimates.ts` (`PlanContext`, `periodShare`, `metricNeed`, `estimateFloors`, `suggestEstimate`), `suggestions.ts` (`planSuggestions`), `warnings.ts` (`planWarnings`, `describePlanWarning`). A goal a top-up cannot reach under an "at most" limit gives no warning of its own: the limit's tells of an estimate over it.)
- [x] Settings: the day's ignored suggestions, pruned to today. (2026-12-19: `ignoredPlanSuggestions` (`core/plan/ignored.ts`), read through `isIgnoredSuggestion` on load; rename and merge move them to the target, delete drops them, being name-keyed.)
- [x] Plan tab: the hourglass (sand by estimate and by time spent, now line, overflow, falling powder, slice labels and − / +, drag to resize, zoom), the header with the end of day override, the Warnings and Suggestions sheets, the dot on the tab button, past days as a review; the Open plan tab command. (2026-12-19: `app/plan` (a new feature folder): `PlanTab.svelte`, `Hourglass.svelte`, `planActions.ts`, `planData.ts` (the end of day overrides, in memory); core assembles the day in `core/plan/dayPlan.ts` and lays out the hourglass in `core/plan/hourglass.ts`. The dot needs the vault index, built by the Plan or Goals tab, so it shows once one of them has been opened. `plan.e2e.ts` covers −, a warning's top-up and planning a suggestion; the guide page is `docs/guide/plan.md`.)
- [x] No more overlap handling: alone shares, costs, striped and mixed sand removed. (2026-12-22: what is left of an estimate counts in full; `daySpent` gives each task its own time and, for its layer's height, an even split of the minutes it shared.)
- [x] A search bar planning any task with its usual time (the Tracker's `TaskBar`, given the tasks it can plan and what its rows say), estimates typed in the layers' labels, the label following a drag, names over several lines, and a zoom deep enough for a 5-minute layer to show its name. (2026-12-22: `core/plan/estimateField.ts`, `maxZoom` and `resizedOffset` in `core/plan/hourglass.ts`; E2E in `plan.e2e.ts`.)
- [x] E2E (Accept all, a warning's action, resizing a slice, the exact markdown afterwards), guide (a new page and the note format), screenshots. (2026-12-22: `plan.e2e.ts` also covers ignoring and resetting, a layer's menu, the end of day moved for the tab only and a day under review; `plan-tab.png` is taken on the demo note with estimates of its own, `demoPlannedNote`; a block in the README.)
- [x] The running task's sand above the neck even without an estimate, with its name; a thinner neck, a heap from wall to wall; pinch to zoom on touch screens. (2026-12-22: `inNeck` in `core/plan/hourglass.ts`; the touch pinch shared with the Timeline in `app/kit/pinch.ts`.)
- [x] Usual times from the days a task was done mostly alone, time spent against the estimate with the miss in percent, a zoom down to 1 minute, tag icons, no posts, no seams in the sand, the suggestions' buttons wrapping. (2026-12-22: `isMostlyAlone` in `core/plan/usual.ts`, `describeSpent` in `core/plan/hourglass.ts`.)
- [x] The header on one row with the Timeline's zoom buttons (out, in, Fit the day), without the source of the end of day; the posts back. (2026-12-22)
- [x] The end of day as a time field with the time left beside it, untracked time flowing as gray sand, ended days shown as such (today's too, once its end of day has come), no unused space at the bottom of the Plan and Timeline tabs on phones, whose fade covers the Timeline again. (2026-12-23: `flow` in `core/plan/hourglass.ts`, `hasDayEnded` and `typedEndOfDay` in `core/plan/capacity.ts`.)
- [x] Layers dragged by a finger only after a long press, a middle dot before the time left, the hourglass and tips of vault-wide runs while the notes are read. (2026-12-23: `PlanLoading.svelte`, since 2026-12-28 `app/kit/NotesLoading.svelte`, also shown by the other tabs and the stats blocks; `VaultTaskIndex.ensureBuilt` tells its progress; `startTips` in `app/kit/tipCarousel.svelte.ts` and `app/kit/longPress.ts` are shared.)
- [x] Suggestions easier to scan: the task's icon in its color, an icon each for the reason and the estimate, a plain Add button, a small ignore button, no Ignore all. (2026-12-23: `describeSuggestion` in `core/plan/planText.ts`.)
- [x] Suggested estimates editable before adding, added layers pulsing, sheets closed by a press outside. (2026-12-23: `PlanSheet.svelte`, `PlanSuggestions.svelte` and `pulse.ts` in `app/plan`.)
- [x] Shorter context menus in the Tracker, Timeline, Goals and Plan tabs. (2026-12-23: see the dated changes in [Tracker tab redesign](docs/decisions/2026-11-12-tracker-tab-redesign.md), [Timeline tab](docs/decisions/2026-11-11-timeline-tab.md), [Goals](docs/decisions/2026-11-18-goals.md) and [Plan tab](docs/decisions/2026-12-19-plan-tab.md).)
- [x] The end of day set in the tab kept across restarts, until the day is done. (2026-12-24: `core/plan/plannedEnds.ts`, since 2026-12-30 `plannedBounds.ts`.)
- [x] A command, Estimate a task: any task, added to the note if missing, its estimate filled in as in the tab's search. (2026-12-24: `estimateTask` in `app/plan/planActions.ts`.)
- [x] Time flowing past an estimated end of day; only the end written in the note ends the day. (2026-12-24: `dayCapacity` in `core/plan/capacity.ts`.)
- [x] The layers with an estimate together in the bottom bulb, the estimate line at its edge, moving in only for an exceeded one. (2026-12-25: `estimateLine` in `core/plan/hourglass.ts`.)
- [x] Overlap and accuracy in the bottom bulb: the time a layer is drawn as, the tasks run alongside in its tooltip; the estimate line, the sand lit up to the time spent. (2026-12-24: `partners` in `core/plan/spent.ts`, `lit` and `shared` in `core/plan/hourglass.ts`.)
- [x] Added and changed layers brought in sight above the open sheet; the heap kept on ended days; accuracy visible on dark sand. (2026-12-25: `core/plan/reveal.ts`.)
- [x] An ended day's neck closed on the sand not done, with its total; open when nothing is left. (2026-12-25: `dayEnding` in `core/plan/hourglass.ts`.)
- [x] Warnings ignored for the day, with a Reset; estimates in the example templates of the guide. (2026-12-25: `ignoredPlanWarnings`, `core/plan/ignored.ts`; `PlanWarnings.svelte`.)
- [x] A strand of sand per running task, their layers by the neck marked with a dot. (2026-12-25: `flow` in `core/plan/hourglass.ts` lists the strands; E2E in `plan.e2e.ts`.)
- [x] Enter adding a suggestion on phones, the loader ending on its last facet, the estimate label off its line. (2026-12-26: the index's scan now tells its last note, `LANDING_MS` shared with the vault-wide runs.)
- [x] The gap to the estimate striped on both sides of its line, and told in minutes by a tag. (2026-12-26: `estimateGap` and `describeMiss` in `core/plan/hourglass.ts`.)
- [x] Migrate to…, in a layer's menu: its estimate moved to another task. (2026-12-28: `moveEstimate` in `core/plan/planEdits.ts`, `migrateEstimate` in `app/plan/planActions.ts`; E2E in `plan.e2e.ts`.)
- [x] The gap's tag in minutes or in percent, switched by a button beside the zoom buttons. (2026-12-28: `describeMiss` in `core/plan/hourglass.ts`, the `planMissUnit` setting; E2E in `plan.e2e.ts`.)
- [x] The zoom and scroll of each note remembered, as on the Timeline. (2026-12-28: `core/notes/noteViews.ts` and `app/kit/viewSaver.ts`, shared by both tabs; E2E in `plan.e2e.ts`.)
- [x] Complete task and Show task tracker in a layer's menu, in two groups, without Show in task manager. (2026-12-28: `completeTask` in `app/tracking/trackerActions.ts`, `focusTask` in `TrackerTab.svelte`; E2E in `plan.e2e.ts`.)
- [x] The end of day set in the tab in the undo history, in order with the other changes. (2026-12-28: `applyPlannedEndChange` in `core/plan/plannedEnds.ts`, now `applyPlannedBoundChange` in `plannedBounds.ts`, see the dated change in [Undo / redo history](docs/decisions/2026-11-30-undo-redo-history.md).)
- [x] A golden badge for an estimate met to the minute, once the task is ticked or the day over. (2026-12-29: `estimateVerdict`, formerly `describeMiss`, in `core/plan/hourglass.ts`; E2E in `plan.e2e.ts`.)
- [x] Suggestions and warnings always ignored, from the line that replaces an ignored card, and brought back from a list. (2026-12-29: `day: null` in `core/plan/ignored.ts`; `IgnoredLine.svelte` and `AlwaysIgnored.svelte` in `app/plan`; E2E in `plan.e2e.ts`.)
- [x] A question mark beside the Suggestions and Warnings titles saying what each is for, and empty lists telling why they are empty. (2026-12-29: `describeNoSuggestions` and `describeNoWarnings` in `core/plan/planText.ts`; E2E in `plan.e2e.ts`.)
- [x] The time left told in the bottom bulb, and a button compressing the time gone, free and left to a row each. (2026-12-29: `core/plan/glassShape.ts`, the `planCompressed` setting; E2E in `plan.e2e.ts`.)
- [x] Two hours for a day started after its usual end. (2026-12-29: `expectedEnd` in `core/plan/capacity.ts`; E2E in `planWarnings.e2e.ts`, which can move the clock.)
- [x] Two hours too for a day not begun by its usual end, or found past the default one. (2026-12-30: `core/plan/extendedEnd.ts`, the `extendedDayEnd` setting; E2E in `planWarnings.e2e.ts`.)

## Phase 53: Plan warnings

Decisions: [Plan warnings](docs/decisions/2026-12-23-plan-warnings.md).

- [x] Core: the goal warnings' thresholds and watch usable for anything a clock uses up; estimates running out; the day too short, told once per day; one sound per change, the plan's before a goal warning's. Unit tests. (2026-12-23: `warningThresholds.ts` and `countdownWatch.ts` split from `goalWarnings.ts` in `core/goals`; `estimateWarnings.ts` and `dayShort.ts` in `core/plan`; `changeSound` in `core/goals/goalSounds.ts`.)
- [x] Settings: a Plan section (the day too short and its sound, the warnings before an estimate runs out), a task's own warnings from its layer's menu; rename, merge and delete migrate them.
- [x] Two sand sounds, Falling sand and Pinch of sand. (Levels measured next to the other sounds; still to approve by ear.)
- [x] The notices, E2E and guide. (2026-12-23: `app/plan/planAlerts.ts`, checked by `goalAlerts.ts`; `app/kit/keptNotice.ts`; `planWarnings.e2e.ts`.)
- [x] A notice on completing a task, telling how far its estimate was off. (2026-12-26: `core/plan/estimateAccuracy.ts`, shown by `planAlerts.ts`.)
- [x] Shorten estimates and End day later, in the notice of a day too short and in the Plan tab's warning. (2026-12-26: `core/plan/dayFixes.ts`, `fixDay` in `app/plan/planActions.ts`.)
- [x] The tab's warnings for tag goals, with Edit estimates searching the tag's tasks, and for number and yes/no goals of a period. (2026-12-29: `tagNeeds.ts`, `checkNeeds.ts` and `metricShare` in `core/plan`, `searchFor` in `TaskBar.svelte`; E2E in `plan.e2e.ts`.)
- [x] A warning for a period goal behind pace without an estimate, before its suggestion is ignored. (2026-12-29: `periodOffPace` in `core/plan/warnings.ts`; E2E in `plan.e2e.ts`.)
- [x] The figures of an estimate's notice following the time, and "Estimate reached" once it is used up. (2026-12-30: `describeEstimateWarning` in `core/plan/estimateWarnings.ts`, refreshed by `planAlerts.ts`; E2E in `planWarnings.e2e.ts`.)

## Phase 54: Planning ahead

Decisions: [Planning ahead](docs/decisions/2026-12-29-planning-ahead.md).

- [x] The midnight rule: a note holding only a plan does not end the day before. (2026-12-29: `isOnlyPlanned`, `isPastDay` and `isDayCarriedOver` in `core/notes/dailyLogs.ts`, followed by the views, commands, alerts, warnings and statistics.)
- [x] The next day planned in its note, one after the other: the two buttons, the command, the strip, the hourglass of a day to come. (2026-12-29: `app/plan/planAhead.ts`, day names in `core/notes/dayNames.ts`.)
- [x] What is left of the day before, first among the suggestions. (2026-12-29: `leftSuggestions` in `core/plan/suggestions.ts`.)
- [x] Move to tomorrow, in a layer's menu, with one undo for both notes. (2026-12-29: `takeRemaining` and `raiseEstimate` in `core/plan/planEdits.ts`.)
- [x] Clocks started in the current day's note while a day to come is shown. (2026-12-29: `trackingTarget` in `app/vault/target.ts`.)
- [x] Ignored suggestions and warnings of today and of days to come side by side. (2026-12-29: `core/plan/ignored.ts`.)
- [x] E2E (`planAhead.e2e.ts`), guide, templates based on the note's day, screenshots.
- [x] The start of day of a day to come set in the tab, and its sand held by the closed neck until then. (2026-12-30: `plannedEnds.ts` became `core/plan/plannedBounds.ts`, holding both; `dayOpening` in `core/plan/hourglass.ts`; `DayBoundField.svelte`.)
- [x] The Tracker tab of a day to come reduced to planning. (2026-12-30: `ahead` in `TrackerTab.svelte`; E2E in `planAhead.e2e.ts`.)
- [x] What is left of the estimates of the days in between counted in a day's share of a period goal, and in the warnings of one behind. (2026-12-30: `core/plan/daysBetween.ts`; E2E in `planAhead.e2e.ts`.)

## Phase 55: Statistics blocks, engine and editor

Decisions: [Statistics blocks](docs/decisions/2026-12-30-statistics-blocks.md).

One pull request, so the first try goes through the gallery and the editor, as a new user's would.

- [x] Core: each day worked out once and kept with its note, shared by the charts; measures, `when` and `show`, computed only when asked for. Unit tests. Measured again on five years of notes, goals included. (2026-12-30: `dayFacts.ts`, `goalRecords.ts` and `evaluate.ts` in `core/stats`; under 1 s where the old code took 13 s.)
- [x] Core: the block's grammar (short form and `series`, `by` and its automatic step, `scale`, `compare`, `top`), read and written back in its shortest form, errors naming what is accepted. Unit tests. (2026-12-30: `blockOptions.ts`.)
- [x] Core: the colors of the series: patterns, shades, Other. Unit tests. (2026-12-30: `seriesLooks.ts`, `drawnSeries.ts`.)
- [x] Charts: `column`, `line`, `number` and `table`, with scales per series, small graphs stacked, comparisons, level lines, and sorting kept in the block.
- [x] Loading: charts computed once in view, the hourglass after a third of a second.
- [x] Writing a block back in its note, undoable: Live Preview, Reading view, lists, embedded notes and callouts; read-only in a canvas text card. (2026-12-30: `core/stats/blockLines.ts`, `app/stats/blockNote.ts`; E2E in `stats.e2e.ts`.)
- [x] The editor window with its live preview, the gallery drawn with the user's data, the command **Insert statistics block…**, and Edit, Copy block, Duplicate below and Delete block on the block. (2026-12-30: `StatsEditorModal.ts`, `core/stats/editor.ts` and `gallery.ts`.)
- [x] The old block's code deleted; an old block says so and offers Edit.
- [x] E2E, guide (`stats.md` rewritten, goals), tips, README and screenshots.

## Phase 56: Statistics blocks, goals and totals

Decisions: [Statistics blocks](docs/decisions/2026-12-30-statistics-blocks.md).

- [ ] `bar` and `pie`, with the donut option.
- [ ] `bullet`, for goals against their targets.
- [ ] `calendar`, a heatmap of any measure or of a goal's days.
- [ ] `streaks`, by length or by date.
- [ ] Starting points in the gallery, E2E, guide and screenshots.

## Phase 57: Statistics blocks, layout

Decisions: [Statistics blocks](docs/decisions/2026-12-30-statistics-blocks.md).

- [ ] Rows of charts in a `[!stats]` callout, with Add chart beside, Move left, Move right and Take out of row.
- [ ] The height dragged from the bottom edge and kept in the block.
- [ ] E2E, guide and screenshots.

## Phase 58: Statistics blocks, notes and renames

Decisions: [Statistics blocks](docs/decisions/2026-12-30-statistics-blocks.md).

- [ ] `mentions`: a chosen text, and the ranking of the lines that come back.
- [ ] Renaming or merging a task, tag or metric updates the blocks of every note, counted in the confirmation; "No data for…" and unknown names said in the block.
- [ ] E2E and guide (stats, task management, and the note format page, which says other notes are never read).

## Phase 59: Statistics blocks, radar and word cloud

Decisions: [Statistics blocks](docs/decisions/2026-12-30-statistics-blocks.md).

- [ ] `radar`, with a scale per branch and the comparison as a faded shape.
- [ ] The word cloud, its list of words to ignore with defaults per language, and coloring by a goal's results.
- [ ] E2E, guide and screenshots.

## Later

- [ ] ~~Native task-name completion from past daily notes (replaces `syncTaskDictionary.js` + Various Complements).~~ Superseded by Phase 5.
- [x] Inherit folder/date format from the core Daily Notes plugin. Reworked by Phase 19.
- [ ] ~~Project objective view (from the commented `initProjectTracking`: target time vs. worked, balance).~~ Superseded by Phase 14 (goals).
- [x] Clocks spanning midnight / previous-day time travel.
- [ ] ~~Charts: a donut for tag share, if needed.~~ Superseded by Phase 56. (Tooltips done: the per-day bars and the table cells, Phases 3 and 12.)
- [ ] Release pipeline: build `main.js` in CI, GitHub release, community plugin submission.
- [ ] Dependabot for GitHub Actions: the workflow's actions are pinned to commit hashes (see [Test coverage](docs/decisions/2026-12-08-test-coverage.md)), so updates are manual until Dependabot opens them as pull requests.
- [ ] i18n, once the UI wording settles: the plugin's text in locale files, the language from `getLanguage()` (Obsidian 1.8.7 and later), English as the fallback, typed keys. Before the full Stryker pass of Phase 34: with the wording out of `src/core/` and its keys typed, wording mutants disappear. To check first: whether the `obsidianmd` sentence-case lint can still check text kept in locale files.
- [ ] ~~Improve the daily view's tag legend (currently a plain list of styled tag names; needs a clearer layout/design).~~ Dropped (2026-11-13): tag mappings no longer style text (bold / italic / underline removed), so there is no legend left.
- [x] Add a custom color per tag mapping in the settings, used in the legend (and by extension in table rows / charts). Done with the tag goals (2026-11-24), edited from the Tags tab since 2026-11-26.
- [ ] ~~Redo the daily view's stats tab (removed 2026-11-17), once the `task-stats` block improvements have landed, reusing its components.~~ Dropped (2026-12-30): statistics stay in code blocks (Phase 55).
- [ ] Group the tracker tab's plan by tag (mocked up 2026-11-13): a header per first tag with the day's total for it, a "No tag" group, other tags after the name, dragging across a header retags. Open questions: tasks with several tags, and how it combines with drag to reorder.
- [ ] ~~Performance test on a vault with 5 years of daily notes (year blocks with `compare: both`, overlap on long ranges, open blocks with running clocks); optimize only what it shows.~~ Superseded by Phase 55, whose engine is measured on five years of notes.
- [ ] Metric tag goals (`#sport distance /20 km`, the sum of the tasks' values), now that aggregation rules exist.
- [ ] Stats: split-credit share (`share: split`), best period ever. (Same period last year, the "usual" line, trends and goal charts moved to Phases 55 and 56.)
- [ ] Statistics blocks: `by: weekday` and `by: hour`, the habits of a whole range; words of the notes linked to how the day went ("average mood on days mentioning headache"); widths of the charts of a row; tasks completed and sessions as measures.
- [ ] ~~A calendar of the year for goals: each day colored by its share of goals met, with the current and best streaks of all goals reached (Phase 28).~~ Superseded by the `calendar` and `streaks` charts of Phase 56.
- [x] A goal's color from its card's ⋯ menu (Phase 27). Done on 2026-11-25: hiding a goal from the tracker tab (Hide bar in tracker) and its emoji (the button in the card's ring).
- [x] Rename a metric across the vault (bulk operation, migrating its settings). Done in Phase 17.
- [ ] ~~Reading view and Live Preview rendering of clock and goal lines as chips.~~ Superseded by Phase 43 (light styling).
- [x] Rethink the note syntax for clocks and goals, free of any Dataview compatibility constraint (vault-wide migration). Decided on 2026-12-15, built in Phase 42.
- [ ] A documentation link in the merge preview explaining how goals combine. The page exists since Phase 22: `docs/guide/goals.md`, "How results combine" (the preview already names the rule in one line).
- [ ] Task notes on the Timeline (a task's blocks) and in the statistics on hover ([Task notes](docs/decisions/2026-12-14-task-notes.md)).
- [ ] Split the three large daily view tabs (`TimelineTab`, `TrackerTab`, `GoalsTab`, 1,300 to 1,500 lines each) into subcomponents (left out of Phase 21).
- [ ] "Close to" goals (`goal: ~8h`), neither to exceed nor to stay under; a sketch to decide on first ([Planning the day](docs/decisions/2026-12-15-planning-the-day.md)).
- [x] Planning ahead: a day's share of a weekly, monthly or yearly goal also counting what is left of the estimates of the days in between. Done in Phase 54.
