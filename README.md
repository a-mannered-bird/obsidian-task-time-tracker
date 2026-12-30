# Task Time Tracker

[![CI](https://github.com/a-mannered-bird/obsidian-task-time-tracker/actions/workflows/lint.yml/badge.svg)](https://github.com/a-mannered-bird/obsidian-task-time-tracker/actions/workflows/lint.yml)
[![Core coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/a-mannered-bird/obsidian-task-time-tracker/badges/coverage.json)](https://github.com/a-mannered-bird/obsidian-task-time-tracker/actions/workflows/lint.yml)
[![E2E tested in a real Obsidian](https://img.shields.io/badge/E2E-tested_in_a_real_Obsidian-7c3aed?logo=obsidian&logoColor=white)](test/specs)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Time tracking that lives in your notes.** Start a clock on a task, switch when you move on, and see where your day went: a timeline, goals, a plan of the day and weekly statistics. You work from a side panel and commands; the plugin keeps the log for you, as plain text in your notes.

It is a plugin for [Obsidian](https://obsidian.md), a note-taking app that keeps your notes as Markdown files on your own device. The plugin turns one note per day into a time log.

![The plugin's daily view next to today's note: a task running, the day's plan and goal progress bars](docs/assets/hero.png)

> **Status:** early development, not in Obsidian's plugin directory yet. Feedback and bug reports are welcome in the [issues](https://github.com/a-mannered-bird/obsidian-task-time-tracker/issues).

## Why

- **Never write the log yourself.** Start, switch and stop from one field in a side panel, fix a forgotten clock by dragging it on a timeline or typing a time, and bind any action to a hotkey. The plugin writes the lines; you never need to learn their syntax.
- **Your data stays yours.** The log is plain Markdown in your own notes: no database, no account, no server. It syncs, searches and backs up like any other note, and it will still be readable in twenty years.
- **Undo everything.** Every change the plugin makes to a note can be undone, so you can try things out.
- **Desktop and mobile**, with the same panel and commands on both.
- **Statistics your way.** Small blocks of one chart each, for anything you track, put together in any note. More charts are coming: pies, heatmaps, streaks and goals against their targets.

## A tour

### Track as you go

Type what you are working on and press Start. Switching stops the previous task at the same minute, so there are no gaps to fill in later. Run tasks alongside each other, log an interruption, plan the day, and fix times afterwards when you forget.

<img src="docs/assets/tracker-tab.png" alt="The Tracker tab: a running task, today's plan and the done tasks" width="320">

[Tracking guide →](docs/guide/tracking.md)

### See the day as a calendar

The Timeline tab draws each work session as a block. Drag it to move it, pull its edges to change the times, or draw on empty space to log something you forgot. Every edit rewrites one line of the note.

<img src="docs/assets/timeline-tab.png" alt="The Timeline tab: a day of work sessions, two of them side by side" width="320">

[Timeline guide →](docs/guide/timeline.md)

### Set goals

"At least 3 hours of deep work", "at most 30 minutes of email", "run 10 km", "no snacks": goals per task or per tag, for the day or over a week, a month or a year ("run 30 km a week", "stretch 3 times a week"), with rings filling up as you go, streaks and a chime when you reach them.

<img src="docs/assets/goals-tab.png" alt="The Goals tab: a reached distance goal and a yes/no goal done, with their streaks, and a time goal in progress" width="320">

[Goals guide →](docs/guide/goals.md)

### Know what fits in the day

Give each task an estimate and the Plan tab pours your day into an hourglass: what is left to do in the top half, the time you spent in the bottom one, and a line for now that comes down as the hours go. It suggests how long a task should take from your own history and your goals, and warns when the day holds more than it can. When today is done, or before, plan tomorrow in its own note, starting from what is left.

<img src="docs/assets/plan-tab.png" alt="The Plan tab: an hourglass with the estimates left above, the time spent below, and the running task's sand falling" width="256">

[Plan guide →](docs/guide/plan.md)

### Review your weeks

Pick a chart from a gallery drawn with your own notes, and it lands in the note you are writing: time per task or tag, goals against their targets, tracked against estimated, how fast you go alone or doing two things at once, and how it all compares with your usual week.

![A review note with a figure, the time per task and day, and a goal over time](docs/assets/stats-blocks.png)

[Statistics guide →](docs/guide/stats.md)

### Keep your data tidy

Months of tracking bring typos and drifting tags. The task manager renames, merges, retags and deletes tasks, tags and goals across every note at once, after a preview, and flags what looks wrong: near-duplicate names, sessions of 16 hours, clocks left running.

![Manage tracking data: tasks with their notes, total time and two near-duplicate names flagged](docs/assets/task-manager.png)

[Task management guide →](docs/guide/task-management.md)

## Install

The plugin has no published release yet. To try it, build it from the source with [Node.js](https://nodejs.org) 22 or later:

```bash
cd <your vault>/.obsidian/plugins
git clone https://github.com/a-mannered-bird/obsidian-task-time-tracker.git
cd obsidian-task-time-tracker
npm install
npm run build
```

Then reload Obsidian and enable **Task Time Tracker** under Settings → Community plugins.

## Quick start

1. Click the timer icon in the left ribbon to open the daily view.
2. If you already keep daily notes, choose whether tracking goes into them or into separate notes.
3. Type a task in the Tracker tab, for example `Write report #work`, and press Start.
4. Type the next one and press Switch. Open today's note to see what was written.

The [user guide](docs/guide/README.md) covers everything else: the [note format](docs/guide/note-format.md), every command, [settings](docs/guide/settings.md) and [undo](docs/guide/undo-redo.md).

## How it's built

- **TypeScript (strict) and Svelte 5**, bundled with esbuild.
- **A pure core:** every decision (what a button does, how clocks merge, what a statistic counts) lives in `src/core/`, plain TypeScript with no Obsidian dependency, covered by **1,500+ unit tests** (Vitest) that run in seconds.
- **End-to-end tests in a real Obsidian:** WebdriverIO drives the plugin through its UI on a fixture vault and asserts the exact Markdown of the notes afterwards, in CI on every push.
- **Layers enforced in CI:** dependency-cruiser keeps the core free of Obsidian and the folders free of import cycles. See [ARCHITECTURE.md](ARCHITECTURE.md).
- **Safe writes:** every write checks the note still holds what was read (compare-and-swap), and every single-note change goes through an undo history of line patches.
- **Generated documentation screenshots**, taken by the same test tooling on a demo vault, so they never go stale.

Want to contribute? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
