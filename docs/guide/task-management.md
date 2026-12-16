# Task management

Over months of tracking, the same task ends up written three ways, tags drift apart, and a clock gets left running. **Manage tracking data** is the place to tidy that up across every note at once: rename, merge, retag and delete tasks, tags and goals, and review the warnings the plugin found.

![Manage tracking data: the Tasks tab with its columns, a selection and a warning](../assets/task-manager.png)

Open it with the commands **Manage tasks**, **Manage tags** and **Manage goals**, from the daily view's gear menu, from a task row's ⋯ menu (Show in task manager), or from the plugin's settings. It has three tabs, **Tasks**, **Tags** and **Goals**, each with its own filter, sort and selection. While your notes have no tasks, no tags, or no goals other than time goals, a button there opens today's Tracker or Goals tab to add the first one.

## Tasks

One row per task name found in your notes, with its color, tags, number of notes, total time, last use and warnings. Click a column header to sort.

- **Filter** by text. `"Email"` in double quotes matches that exact name only (not `Emails`); `#work` matches the tasks carrying that tag on any line; `goal:distance` the tasks with a goal of that metric.
- **Select** rows with their checkboxes; the header checkbox selects every task matching the filter, and Shift-click selects a range.
- **Actions** on the selection:
  - **Rename…** one task in every note. Renaming onto an existing name merges the two.
  - **Merge** several tasks into one, picking the name that stays. On a day where both appear, their lines become one: their clocks are joined (overlapping time counts once) and their goals combined, each period apart, the day's result on the shortest period's line.
  - **Change tags…** to give every line of the tasks exactly the tags you choose, in the order you drag them into, which settles tags drifting between notes.
  - **Color**, used in the timeline and the statistics (see [Colors](#colors)).
  - **Hide** from the task pickers, for tasks you no longer use. Typing a hidden task's exact name brings it back.
  - **Delete** the tasks and all their clocks from every note.

## Tags

One row per tag used on a task line or given an icon or a color: its color, icon, the tasks carrying it, notes, last use and total time. The goal icons after a tag mean it has tag goals.

- **Filter** by text. `"#work"` in double quotes matches that exact tag only (not `#workout`).
- **Icon and color:** click them to set them. The icon shows in the task pickers, the Tracker tab and the timeline, the color on tag goals and on tasks without a color of their own. Both show on the tag itself beside the tasks of your tracking notes, in Reading view and Live Preview. A tag's icon and color can also be changed from its menu in the [Tracker tab](tracking.md#tags).
- **Rename** a tag on every task line and in the `tag_goals` of every note; renaming onto an existing tag merges them. Nested tags are tags of their own: renaming `#work` leaves `#work/meeting` alone.
- **Merge** several tags into one, **Color** several at once, or **Delete** tags from every line, with their tag goals.

## Goals

One row per goal metric (`distance`, `pages`…), plus a row for all time goals (whose icon cannot be changed for tasks): its color, icon, unit, what its total shows (the sum, the average, the latest…; see [How results combine](goals.md#how-results-combine)), the tasks using it and the total of every recorded result.

- **Rename** a metric in every goal line, or **Merge** several into one (goals that meet on a task [combine](goals.md#how-results-combine) as the surviving metric's **Total shows** says).
- **Change unit…** rewrites the unit of its goal lines. Values are never converted.
- A **yes/no goal** shows `yes/no` as its unit and its yes answers out of the days it was asked as its total (`3 of 5 yes`); it has no unit to change and no **Total shows**. Two yes/no goals merge, an answer of yes on either line winning; a yes/no goal and a number goal cannot be merged.
- **Delete** removes every goal line of the metric from every note.
- A metric with [weekly, monthly or yearly goals](goals.md#weekly-monthly-and-yearly-goals) lists the periods in use beside its name (`day, week`). Every action above applies to all of them. When goals of the same period meet on a task, they combine. Goals of different periods stay apart, and the day's result moves onto the line of the shortest period. The total counts each day's result once.

## Icons

Tags and goal metrics take their icon from Obsidian's icon set, without the icons that only make sense as controls of an app (text alignment, tables, cursors, arrows) or that only add a small mark to another icon (a bell with a slash). An icon you set before stays yours. Clicking an icon in a manager, **Change icon…** in a tag's menu, or the icon inside a goal's ring opens the icon picker:

- **Current** shows the icon in use and **No icon** (for a tag) or **Default** (for a goal metric) to clear it. **Used** lists the icons your other tags and metrics already have, in their colors; Below them, every icon by category, such as **Sports** or **Weather**, each by name; the category's name stays at the top as you scroll. An icon in several categories shows in each, and **Other** holds those without one.
- The menu beside the search field jumps to a category, and shows the number of icons in each. As you scroll, it names the category you're in. While you search, the results are one list, so the menu waits until the search field is empty.
- Type to search the icons by name or by the words Lucide gives them: `walk` finds the footprints and `gym` the dumbbell. Icons whose name has words starting with what you type come first, then those found through their words, a category name included, then looser matches on the name. Use the arrow keys to move through the grid, Enter to pick, Esc to leave it as it was. The name of the icon you're on shows under the grid.
- The icons are drawn in the color of the tag or metric you're editing, so you see what you get. Several tags or metrics can share an icon.
- An icon picked on a device with a newer Obsidian may be missing on another one. The tag then shows no icon and the metric its default, and the picker says the icon is not available on this device. The choice is kept for the devices that have it.

## Colors

Tags color tasks, and metrics color task goals:

- A **task** shows its own color, else the color of its first tag that has one. The Tasks tab goes by the tags of its most recent note.
- A **task goal** shows its metric's color, whatever its task's, so that several goals of one task stay apart. A metric without a color gets one picked from its name.
- A **tag goal** shows its tag's color, else the color of time goals.

The swatch at the start of each row tells where the color comes from: filled for a color of its own, a ring for one from a tag or by default, dashed for none. Hover it for the details, such as "Blue, from #work". Click it to pick a color; the first entry of the menu goes back to what shows without one, such as **Use #work's color**. Tags and metrics offer no red, which on a goal's progress reads as over the limit; you can still choose it with **Custom color…**.

## Safety

These operations rewrite many notes at once, so they work differently from the rest of the plugin:

- **A preview first.** Every operation says how many notes and lines it will touch before anything is written.
- **Type the name to confirm** a merge or a delete (the number of items when several are selected).
- **No undo.** Vault-wide changes are not in the [undo history](undo-redo.md). Obsidian's core **File recovery** plugin keeps snapshots of your notes if you need to go back.
- **Obsidian waits while notes are rewritten.** When it takes more than a moment, a screen counts the notes done and blocks the window until the last one, with tips to read meanwhile (browse them with the arrows or the ← and → keys). It cannot be stopped halfway, which would leave some notes changed and others not. Keep Obsidian open until it says it is done; if you quit anyway, the plugin asks Obsidian to finish first. Once done, the screen stays until you close it, so you can finish reading a tip.
- **What you wrote stays.** Your own bullets and text under a task follow it when it is merged into another one. When the task is deleted, they stay in the note, under its name turned into a plain bullet.
- **Each note is written on its own.** A note that fails is skipped and listed at the end, and running the operation again finishes the job without doing anything twice.

![The screen of a rename under way: an hourglass building up, 5 of 8 notes done, and a tip](../assets/vault-run.png)

## Warnings

The Issues column flags what looks wrong, and **Issues only** keeps the rows that have some:

| Warning                                | What it means and the fix offered                                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Name close to another task             | Probably a typo of another task (`Emial`, `Email`): merge them.                                                             |
| Unusually long session                 | A clock of 16 hours or more, or of 6 hours or more and far longer than the task's usual sessions: show it.                  |
| Tags differ between notes              | The task carries different tags on different days: change its tags.                                                         |
| Overlapping clocks                     | Two clocks of the same task overlap, so the time counts twice: preview and join them.                                       |
| Clock ending before it starts          | Its times are wrong, so it counts no time: show it.                                                                         |
| Clock line not understood              | A `clock:` line the plugin cannot read, so it counts no time: open the line.                                                |
| Clock still running in a past note     | A clock was never stopped: show it. A note counts as past once a later note exists, or a whole day after its own day ended. |
| Clock outside the start and end of day | The clock belongs to another day, or its times are wrong: show it.                                                          |
| Plan line not understood               | A `plan:` line the plugin cannot read, so it plans nothing: open the line.                                                  |
| Goal line not understood               | A `goal:` line the plugin cannot read: open the line.                                                                       |
| Goal written with several units        | The same goal written in `km` one day, `mi` another.                                                                        |
| Tag close to another tag               | Probably a typo of another tag: merge them.                                                                                 |
| Goal close to another goal             | Probably a typo of another metric: merge them.                                                                              |
| Goal with several units                | A metric written in several units, so its total only counts the latest: use one unit.                                       |
| Goal both yes/no and number            | Some lines of the metric are yes/no goals and others numbers: fix the lines of one kind in their notes, or rename them.     |

**Show it**: picking such a warning from its menu opens the [Timeline tab](timeline.md) on that day, scrolled and zoomed to the clock, which stays outlined until you next press on the timeline. Fix it there by dragging its edges or from its menu. The day's note is opened too, with the clock's line highlighted. Opening a note from a warning also closes Settings, if you came from there. A clock dated too far from its note to fit on the timeline opens at its line in the note instead.

You do not have to come here to look for them. The [daily view](README.md#the-daily-view) shows:

- **A dot on the gear button** when something in your notes has a warning. Its menu says how many tasks, tags and goals are concerned, and opens the list on those.
- **Days without a start or end of day**, in the same menu: a past day with clocks but no start of day, no end of day, or neither, which leaves it out of the [statistics](stats.md)' unlogged time. The entry, starting with **Issues:**, opens a list of those days, most recent first, each saying what it lacks. Pick one to open it on the [Timeline tab](timeline.md) and answer when the day started, then when it ended: the timeline shows the day's first clocks, then its last ones, and each question names the first task and when it started, or the last one and when it ended, which is the time it opens on. A day with a clock still running is listed for its start only: stopping that clock asks for the end. Days are not in the managers' tabs, so this warning can only be ignored as a whole, in [Settings](settings.md#warnings).
- **A warning triangle** on the tasks of the day, on goal cards, and on the timeline's clocks that overlap, end before they start or fall outside the day. Point at it to read what is wrong, click it to open that task or goal here.

A warning that is not a problem (you really did cook all day) can be ignored from its menu, one at a time or the whole kind. Renaming or merging tasks, tags or goals keeps their ignored warnings ignored. Ignored kinds and dismissed warnings are managed in [Settings](settings.md#warnings).
