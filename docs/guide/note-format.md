# Note format

Your notes are the database. The plugin keeps no copy of your tasks or times: everything it shows is read from the notes, and everything you do in the daily view or through a command is written back to them as plain Markdown, which syncs, searches and backs up like any other note. The only things kept in the plugin's own settings are those that cannot live in a note, such as task colors or hidden tasks.

You never need to write these lines yourself: the [Tracker tab](tracking.md), the [Timeline](timeline.md), the [Goals tab](goals.md) and the commands write them for you. This page is the reference for what they write, for the curious and for the occasional small fix.

## A day of tracking

```markdown
---
day_start: 2026-08-16T07:12:00
day_end: 2026-08-16T23:40:00
tag_goals:
  - '#work 6h'
  - '#leisure <2h'
---

- [ ] Write obsidian plugin #project #selfDev
      [goal::3h]
      [clock::2026-08-16T09:00:00--2026-08-16T10:15:00]
      [clock::2026-08-16T14:00:00]
- [x] Run #sport
      [goal::distance 10/10 km]
      [note::Knee hurt after 8 km<br>see [[Race plan]]]
      [clock::2026-08-16T08:00:00--2026-08-16T08:55:00]
- [ ] Interruption
```

### Tasks

A **task** is a checkbox line, `- [ ]` or `- [x]`, followed by its name and any number of `#tags`, before or after the name.

- A task is identified by its **name**, case-sensitive: `Email` on Monday and `Email` on Tuesday are the same task, `email` is another one.
- Tags belong to the line, not to the task: the same task can carry different tags on different days. [Task management](task-management.md) can bring them back in line.
- Ticking a task does not stop its clock, and stopping a clock does not tick it, unless you use an action that does both (Done, the "tick" commands, End day).

### Clock lines

A **clock line** sits right below its task (the plugin indents it, which keeps it under the task in Obsidian's list):

- `[clock::START]` is a clock still running;
- `[clock::START--END]` is a finished one.

Times are local, `YYYY-MM-DDTHH:mm:ss`. A task can have several clock lines (several sessions in one day), and several tasks can run at the same time: the statistics count overlapping time once and show how much was shared. The plugin keeps each task's clock lines in time order whenever it edits them.

### Goal lines

A **goal line** sits under the task, before its clocks: `[goal::...]`. The [Goals](goals.md#goal-lines-in-the-note) page describes the syntax; in short, `[goal::3h]` is "at least 3 hours on this task", `[goal::<30m]` is "at most 30 minutes", `[goal::distance 8/10 km]` is a goal of your own with a result of 8 for a target of 10, and `[goal::snacks /no]` is a yes/no goal: "no snacks", not answered yet. `@week`, `@month` or `@year` at the end judges a goal over that period: `[goal::distance /30 km @week]`.

### Note lines

A **note line**, `[note::...]`, holds the task's [note](tracking.md#notes) for that day. It sits after the goal lines and before the clocks. It is a single line: each line break of the note is written `<br>`, which Obsidian shows as a break. Links to other notes are ordinary `[[links]]`, so they show in backlinks and follow a renamed note. A `<br>` you type yourself in a note becomes a line break the next time the note is edited.

### Day properties

Three properties in the note's frontmatter describe the day itself:

| Property    | What it holds                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| `day_start` | When your day started (waking up, the start of a work day…). Asked when you start the first task of a note that has none. |
| `day_end`   | When it ended. Set by End day, or asked for when you stop the last clock left running on an earlier day.                  |
| `tag_goals` | A list of time goals per tag, like `"#work 6h"` or `"#leisure <2h"`. See [Goals](goals.md#tag-goals).                     |

The start and end of day bound the "loggable" part of the day, used by the statistics for off time (outside the day) and unlogged time (inside the day, with no clock running). They get Obsidian's "Date & time" property type, unless you chose another one.

## Which notes are read

The plugin reads one folder of notes, one note per day, named after its date. Depending on [where tracking goes](settings.md#where-tracking-goes):

- **daily notes**: the folder, date format and template of Obsidian's core Daily notes plugin;
- **separate notes**: a folder of their own (`Time tracking` by default), with their own date format and template.

Other notes are never read, and anything else in a tracking note (headings, text, other lists, other `[field::value]` lines) is left alone.

## Small fixes by hand

The daily view is the way to change your tracking: it checks what you type, keeps clocks in order and lets you undo. A small fix typed in the note, such as a typo in a task name, also works, since the plugin re-reads a note whenever it changes. A few things to know:

- Keep clock, goal and note lines directly below their task: any other line in between, a blank one included, ends the task, and the lines after it are no longer read as its clocks.
- A goal or note line written after the clocks is read normally, and moved above them the next time the plugin edits that task.
- When you change a note while a picker or prompt is open, the plugin works from the new content: it never writes over a change it did not see.
