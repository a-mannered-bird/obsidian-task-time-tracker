# Architecture

A map of `src/` for people new to the code. The rules an agent must follow live in `AGENTS.md`; the decisions behind this layout, with the options that were turned down, in `PLAN.md` ("Decisions (2026-12-01): source layout").

## The idea in one paragraph

The daily notes are the database. `src/core/` is the plugin without Obsidian: pure TypeScript that parses notes, computes stats and goals, and produces new note text. It is grouped by domain, and unit-tested. `src/app/` is everything that touches Obsidian: commands, modals, Svelte views, and the plumbing that reads and writes notes. It is grouped by feature, and tested end to end in a real Obsidian. `main.ts` wires the two together.

## Two stacks

Each stack is read bottom up: a folder imports only the folders below it, never one above. So a folder can be understood with only what sits under it, and a change can only break what sits above. `npm run lint:deps` (dependency-cruiser, `.dependency-cruiser.cjs`) fails CI on any import that points up, on any cycle, and on any file outside the listed folders.

### `src/core/`, by domain

| Folder     | Owns                                                                                                                                                                                                                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `history`  | Undo / redo: the history of edits and its line patches.                                                                                                                                                                                                                                                                     |
| `tracking` | Clocks: the toggle engine (start, stop, switch, interruption), tracking runs, the tracker tab's layout, the timeline, start / end of day, overnight clocks, hand-off notices, shortcuts.                                                                                                                                    |
| `manage`   | Vault-wide operations: rename / merge (`consolidate`), delete, retag, the task, tag and metric managers, bulk edits, the managers' search filter (`goalQuery`), settings migration, confirmations, and what the screen of a vault-wide run shows (progress, hourglass, tips).                                               |
| `plan`     | The Plan tab: the day's capacity (start and end of day, the weekday's usual ones), the time spent per task, what is left of the estimates, suggestions, warnings and the hourglass's layout.                                                                                                                                |
| `index`    | `VaultTaskIndex` (lazy vault-wide aggregates) and issue detection.                                                                                                                                                                                                                                                          |
| `stats`    | The `task-stats` block and stats views: ranges, tables, overlap, progression, goal stats.                                                                                                                                                                                                                                   |
| `goals`    | Goal cards, goal crossings (alerts), goal edits and goal styles.                                                                                                                                                                                                                                                            |
| `notes`    | Where notes live and how they are read and written: daily notes config, note location, the `DailyLog` built from a note, `NoteIo` and the compare-and-swap `rewriteNote`; the calendar periods (the first day of the week, the week or month holding a date) and a goal's value over a period's notes.                      |
| `model`    | The note format and the data parsed from it: the parser, `TaskNote`, the goal and tag-goal grammars, time and intervals, frontmatter, how tags look (icons, colors), the icon picker's grid and Lucide's tags and categories (`lucideData.ts`, generated), word search, notice text, and the domain types (`model/types/`). |

<!-- graph:core -->

```mermaid
flowchart LR

subgraph src["src"]
  subgraph src_core["core"]
    src_core_goals["goals"]
    src_core_history["history"]
    src_core_index["index"]
    src_core_manage["manage"]
    src_core_model["model"]
    src_core_notes["notes"]
    src_core_plan["plan"]
    src_core_stats["stats"]
    src_core_tracking["tracking"]
  end
end
src_core_goals-->src_core_model
src_core_goals-->src_core_notes
src_core_history-->src_core_model
src_core_history-->src_core_notes
src_core_history-->src_core_plan
src_core_history-->src_core_tracking
src_core_index-->src_core_model
src_core_index-->src_core_notes
src_core_index-->src_core_goals
src_core_manage-->src_core_model
src_core_manage-->src_core_goals
src_core_manage-->src_core_index
src_core_manage-->src_core_plan
src_core_notes-->src_core_model
src_core_plan-->src_core_model
src_core_plan-->src_core_notes
src_core_plan-->src_core_goals
src_core_stats-->src_core_goals
src_core_stats-->src_core_model
src_core_stats-->src_core_notes
src_core_tracking-->src_core_model
src_core_tracking-->src_core_notes
src_core_tracking-->src_core_goals
src_core_tracking-->src_core_index
src_core_tracking-->src_core_stats
src_core_tracking-->src_core_manage
```

<!-- /graph:core -->

### `src/app/`, by feature

| Layer    | Folders                                                                        | Owns                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell    | `daily-view`, `settings` (+ `main.ts`)                                         | Assembles the features: the daily view and its tabs, the settings tab, plugin startup.                                                                                                                                                                                                                                                                                                                           |
| Features | `tracking`, `timeline`, `goals`, `stats`, `manage`, `notes`, `history`, `plan` | One folder per user-facing feature: its commands, modals and Svelte components, flat. Features may import each other, never in a cycle.                                                                                                                                                                                                                                                                          |
| `vault`  |                                                                                | How commands reach notes: finding and creating the target note, compare-and-swap reads and writes (`noteIo`, `targetIo`), recording each write for undo (`editHistory`), the `DailyLogStore`, the live task picker, the user's unsaved edits.                                                                                                                                                                    |
| `kit`    |                                                                                | Shared building blocks. Widgets: modals, the blocking screen of vault-wide runs, prompts, the task picker, suggesters, notices (with or without buttons), tooltips and their shortcut hints. Small helpers: hotkeys, custom icons, the plugin-wide minute clock, frontmatter property types, test ids. They import only core, never the app, so vault and every feature can use them; some know tasks and times. |

`import type TaskTimeTracker from 'main'` is allowed everywhere: it is erased at build time.

<!-- graph:app -->

```mermaid
flowchart LR

subgraph src["src"]
  subgraph src_app["app"]
    src_app_daily_view["daily-view"]
    src_app_goals["goals"]
    src_app_history["history"]
    src_app_kit["kit"]
    src_app_manage["manage"]
    src_app_notes["notes"]
    src_app_plan["plan"]
    src_app_settings["settings"]
    src_app_stats["stats"]
    src_app_timeline["timeline"]
    src_app_tracking["tracking"]
    src_app_vault["vault"]
  end
end
src_app_daily_view-->src_app_notes
src_app_daily_view-->src_app_vault
src_app_daily_view-->src_app_goals
src_app_daily_view-->src_app_kit
src_app_daily_view-->src_app_manage
src_app_daily_view-->src_app_plan
src_app_daily_view-->src_app_timeline
src_app_daily_view-->src_app_tracking
src_app_goals-->src_app_kit
src_app_goals-->src_app_manage
src_app_goals-->src_app_vault
src_app_history-->src_app_vault
src_app_manage-->src_app_kit
src_app_manage-->src_app_vault
src_app_manage-->src_app_notes
src_app_notes-->src_app_kit
src_app_notes-->src_app_vault
src_app_plan-->src_app_kit
src_app_plan-->src_app_notes
src_app_plan-->src_app_tracking
src_app_plan-->src_app_goals
src_app_plan-->src_app_vault
src_app_settings-->src_app_goals
src_app_settings-->src_app_kit
src_app_settings-->src_app_manage
src_app_settings-->src_app_notes
src_app_stats-->src_app_kit
src_app_timeline-->src_app_vault
src_app_timeline-->src_app_kit
src_app_timeline-->src_app_manage
src_app_timeline-->src_app_notes
src_app_timeline-->src_app_tracking
src_app_tracking-->src_app_kit
src_app_tracking-->src_app_vault
src_app_tracking-->src_app_timeline
src_app_tracking-->src_app_goals
src_app_tracking-->src_app_manage
src_app_tracking-->src_app_notes
src_app_vault-->src_app_kit
```

<!-- /graph:app -->

Both graphs are generated from the imports by `npm run docs:graph`; CI fails when they are stale.

## How data flows

Reading: a note's markdown → `core/model` parser → `DailyLog` (`core/notes`, cached by `DailyLogStore` in `app/vault`) → `VaultTaskIndex` (`core/index`) and the stats and goals of `core/stats` / `core/goals` → the Svelte views of `app/<feature>`.

Writing: a command in `app/<feature>` → `app/vault` reads the note (saving the user's unsaved editor changes first) → a pure function of `core/tracking` or `core/manage` returns the new text → `app/vault` writes it only if the note is unchanged since the read, and records the edit → the action commits the edit to the history (`core/history`), which can undo it later. Vault-wide operations go through `runBulkEdit` instead and have no undo.

## Where new code goes

1. Logic that needs no Obsidian goes in `core/`, in the **lowest** folder whose imports it needs (not next to whoever calls it).
2. Code that reads, writes or watches a note goes in `app/vault/`.
3. A widget or small helper shared by several features, or needed by `app/vault/`, goes in `app/kit/` as long as it imports only core.
4. Everything else goes in the feature's folder in `app/`.
5. When `npm run lint:deps` refuses an import, move the module down or split it; do not add an exception.

Imports: same folder relative (`./parser`), anything else from the root of `src` (`core/model/parser`, `app/vault/target`, `main`).
