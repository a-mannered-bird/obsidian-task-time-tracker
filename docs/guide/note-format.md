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
      goal: 3h
      clock: 09:00 - 10:15
      clock: 14:00 - now
- [x] Run #sport
      goal: distance 10/10 km
      note: Knee hurt after 8 km
      note: see [[Race plan]]
      clock: 08:00 - 08:55
- [ ] Interruption
```

### Tasks

A **task** is a checkbox line, `- [ ]` or `- [x]`, followed by its name and any number of `#tags`, before or after the name.

- A task is identified by its **name**, case-sensitive: `Email` on Monday and `Email` on Tuesday are the same task, `email` is another one.
- Tags belong to the line, not to the task: the same task can carry different tags on different days. [Task management](task-management.md) can bring them back in line.
- Ticking a task does not stop its clock, and stopping a clock does not tick it, unless you use an action that does both (Done, the "tick" commands, End day).

### Lines under a task

What the plugin records about a task sits below it, on **indented lines starting with `clock:`, `goal:`, `estimate:` or `note:`**, without a bullet.

Everything else under a task is yours: sub-bullets, text, blank lines. The plugin reads past it and leaves it where it is, even when it adds or reorders its own lines. A task ends at the next checkbox, or at the first line that is not indented. A checkbox nested under a task is a task of its own.

In Reading view and Live Preview, the plugin draws these words as small icons: a clock, a target, an hourglass and a feather. A note of several lines shows its feather once. Only the display changes, and only in your tracking notes: put the cursor on a line, or open Source mode, to see its text. A line that still shows its word is one the plugin cannot read.

The tags beside a task's name show the icon and color you gave them in the [Tags manager](task-management.md#tags), in the same two views. Tags anywhere else in the note keep your theme's look.

### Clock lines

- `clock: 09:00 - 10:15` is a finished clock;
- `clock: 09:00 - now` is a clock still running.

Times are local, on a 24-hour clock, and belong to the day of the note:

- an end earlier than its start is on the next day: `clock: 23:30 - 00:15`;
- a time on any other day carries its date: `clock: 2026-08-17 00:30 - 01:15` in the note of August 16, or `clock: 09:00 - 2026-08-18 10:00`;
- seconds only show when two times would look the same: a clock stopped within the minute it started in (`clock: 09:00 - 09:00:40`), or two clocks of a task started in the same minute.

As clocks take their day from the note, renaming a note to another date moves them to that day, and so does pasting one into another note.

A task can have several clock lines (several sessions in one day), and several tasks can run at the same time: the statistics count overlapping time once and show how much was shared. The plugin keeps each task's clock lines in time order whenever it edits them.

### Goal lines

A **goal line** sits under the task, before its clocks. The [Goals](goals.md#goal-lines-in-the-note) page describes the syntax; in short, `goal: 3h` is "at least 3 hours on this task", `goal: <30m` is "at most 30 minutes", `goal: distance 8/10 km` is a goal of your own with a result of 8 for a target of 10, and `goal: snacks /no` is a yes/no goal: "no snacks", not answered yet. `@week`, `@month` or `@year` at the end judges a goal over that period: `goal: distance /30 km @week`.

### Estimate lines

An **estimate line** says how long you expect a task to take that day, tracked time included, written like a time goal: `estimate: 1h30m`, `estimate: 45m`. It sits after the goal lines. Unlike a goal, an estimate is never judged: finishing sooner or taking longer is not a miss. A task on several lines of one note has the total of their estimates, and renaming or merging tasks adds up the estimates of the lines it brings together.

### Note lines

**Note lines** hold the task's [note](tracking.md#notes) for that day, one `note:` per line of text, after the goal and estimate lines and before the clocks. A blank line in the note is an empty `note:`. Links to other notes are ordinary `[[links]]`, so they show in backlinks and follow a renamed note.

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

Other notes are never read, and anything else in a tracking note (headings, text, other lists) is left alone.

## Small fixes by hand

The daily view is the way to change your tracking: it checks what you type, keeps clocks in order and lets you undo. A small fix typed in the note, such as a typo in a task name, also works, since the plugin re-reads a note whenever it changes. A few things to know:

- Keep the plugin's lines indented and below their task. `9:00-10:15` is read too, and written `09:00 - 10:15` the next time the plugin edits that clock.
- A line it cannot read, such as `clock: 9h00 - 10:15` or a clock without its end, counts for nothing and gets a [warning](task-management.md#warnings). The plugin never changes such a line on its own.
- A goal or note line written after the clocks is read normally, and moved above them the next time the plugin edits that task.
- When you change a note while a picker or prompt is open, the plugin works from the new content: it never writes over a change it did not see.
