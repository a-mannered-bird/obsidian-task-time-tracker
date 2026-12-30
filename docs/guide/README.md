# User guide

Task Time Tracker records the time you spend on tasks as plain lines in your notes, one note per day, and turns them into a timeline, goals and statistics. This guide covers every feature; the [README](../../README.md) is the short tour.

## Getting started

1. **Install the plugin.** It is not in Obsidian's community plugin list yet, so install it by hand (see [Installation](#installation)), then enable **Task Time Tracker** under Settings → Community plugins.
2. **Open the daily view** with the timer icon in the left ribbon, or the command **Open daily view**. It opens in the right sidebar.
3. **Choose where tracking goes**, if asked. When you already keep daily notes, the view asks once whether to track in them or in separate notes. Without daily notes, tracking goes to separate notes in a `Time tracking` folder. See [Settings](settings.md#where-tracking-goes).
4. **Start your first task.** Type what you are working on in the field at the top of the Tracker tab and press Start. The plugin adds a `- [ ]` line for the task to today's note and a clock line under it.
5. **Switch when you move on.** Type or pick the next task and press Switch: the first clock stops, the next one starts.

That is all the setup there is. Everything else happens in the daily view and through commands: fixing a time, planning, setting goals. Open today's note if you are curious about what was written; you never need to type those lines yourself.

## Installation

The plugin is in early development and has no published release yet. It runs from the three files Obsidian loads, `main.js`, `manifest.json` and `styles.css`, built from the source with [Node.js](https://nodejs.org) 22 or later:

```bash
cd <your vault>/.obsidian/plugins
git clone https://github.com/a-mannered-bird/obsidian-task-time-tracker.git
cd obsidian-task-time-tracker
npm install
npm run build
```

Then reload Obsidian and enable **Task Time Tracker** under Settings → Community plugins. To update, run `git pull` and `npm run build` again.

The plugin works on desktop and mobile; on mobile, copy the three files into the same folder of the synced vault.

## The daily view

The daily view follows one day at a time: the note you have open when it is a tracking note, otherwise today's. Past midnight, yesterday's stays the day while it holds a clock or a goal and has no end of day, until you create today's note or, if you [planned it ahead](plan.md#planning-the-next-days), until something happens in it, so opening another note does not move you to the next day; commands write there too. Set its end of day to move on to today. The arrows at the top step to the previous or next day; on any other day, a strip offers **Back to today**. The note of a day to come is only planned: the commands that start and stop clocks go on working in today's note. While today's note is missing or empty, a strip offers to start it from your [template](templates.md).

When your notes take a moment to read, an hourglass shows meanwhile, with tips to read.

Its four tabs:

| Tab                     | What it is for                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| [Tracker](tracking.md)  | Start, stop and switch tasks, plan the day, fix times afterwards. |
| [Timeline](timeline.md) | The day as a calendar: drag, resize and draw clocks.              |
| [Goals](goals.md)       | Targets per task or tag, with rings filling up as the day goes.   |
| [Plan](plan.md)         | How long each task should take, and whether it all fits the day.  |

The top row also holds the start and end of day, [Undo and Redo](undo-redo.md), and a gear menu opening the [task, tag and goal managers](task-management.md) and the plugin's [settings](settings.md). A dot on the gear means some of your data has [warnings](task-management.md#warnings), or some past days have no start or end of day: its menu then lists them, and picking a day opens it and asks for what it lacks.

## Pages

- [Templates](templates.md): start each day with your tasks and goals planned, with or without Templater.
- [Note format](note-format.md): what the plugin writes in your notes, for reference.
- [Tracking](tracking.md): the Tracker tab and every tracking command.
- [Timeline](timeline.md): editing clocks on a calendar.
- [Statistics](stats.md): charts, figures and tables in your notes, for reviews and dashboards.
- [Goals](goals.md): goals per task, per tag, and how they show in stats.
- [Plan](plan.md): estimate the day's tasks, see what fits and what your goals need.
- [Task management](task-management.md): rename, merge, retag and delete across every note; warnings.
- [Undo and redo](undo-redo.md): what can be undone and what cannot.
- [Settings](settings.md): where tracking goes, goals, warnings.

## Commands and hotkeys

Every action has a command, so the whole plugin can be driven from the command palette. Commands ship without hotkeys: assign your own under Settings → Hotkeys. Buttons in the daily view show the hotkey of their command in their tooltip, or tell you which command to give one. On a touch screen, tap underlined text or a greyed-out button to see its tooltip. On mobile, each command has an icon for the toolbar.
