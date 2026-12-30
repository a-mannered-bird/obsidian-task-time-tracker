# Tracking

Tracking means starting and stopping clocks on tasks. You can do it from the **Tracker tab** of the daily view, which is the easiest place to start, or from **commands**, which you can bind to hotkeys and never leave the keyboard.

![The Tracker tab with a running task, the plan and the done tasks](../assets/tracker-tab.png)

## The Tracker tab

From top to bottom:

- **The day:** the arrows to the previous and next note, the start and end of day (click either to change it), Undo and Redo, and the ⋯ menu.
- **The bar:** a text field to type what you are working on, with suggestions from today's note, then from your other notes, then a row to create a new task.
- **I got interrupted** and **End day** buttons, next to the bar.
- **Now:** the tasks running at the moment, with the time of the current session.
- **Plan:** today's tasks not done yet, in the note's order.
- **Done:** the ticked tasks.

When the note has no task yet, a line under the bar explains where to start.

### Starting, switching, running alongside

Type in the bar, pick a suggestion or keep your own text, and press Enter. Typing a tag, with or without `#` (`sport` or `#sport`), also suggests every task carrying it, below the tasks whose name matches, with the tag shown on their row; typed with `#`, it keeps to those tasks (`#sport run`). The buttons next to the field choose what Enter does:

- **From last end** (shown while nothing runs, once a clock ended today): the task starts when the last task ended, not now, for when you forgot to start it.
- **Start**, or **Switch** while something runs: the running tasks stop and the new one starts, at the same second, so no time is lost between them.
- **Alongside** (＋, shown while something runs): the running tasks keep going and the new one starts too, for background work such as a call while you cook.
- **Plan**: the task is added to today's plan without starting any clock.

The bar remembers the button you pressed, even after you switch tabs or restart Obsidian, and the start buttons of the plan and Done rows follow it. Ctrl+Enter (⌘+Enter on macOS) starts alongside once (from the last end while nothing runs), and holding Alt swaps the two ways of starting while you pick: switching and running alongside, or starting now and from the last end. A new task typed with tags (`Write report #work`) is created with them. Each row also has a second button that starts the task at a time you type.

### Running tasks

Each running task shows the time of its current session; its tooltip gives the start and the task's total for the day.

- **Tick the checkbox** to stop the task and mark it done.
- **Stop** stops it now; **Stop at…** stops it at a time you type.
- **Click the session time** to set how long the session lasted.
- With two tasks or more running, **Stop all** sits in the section header.

### Times typed afterwards

Every prompt asking for a time takes either a **time of day** or **minutes ago**, side by side: type `14:30` in Time, or `15` in Minutes ago (a negative number is in the future). The line under the fields shows the full date and time you are about to set when it is not today, and always in a note whose day is over. A stop time earlier than the clock's start means the next day, for work past midnight.

After a start, a stop or a switch, a notice says what happened (`Stopped "Chores" (25m of 1h 10m today) at 10:42`, or `Finished …` when the stop also ticked the task) with two buttons: **Change** moves that start or stop to another time, **Undo** reverts it. While the Tracker tab is on screen, its rows already show what changed, so the notice only comes when you:

- start a task that wasn't in the note yet, unless you typed the time;
- use a command, as long as nothing else needs telling, such as a goal reached.

With the tab hidden (another tab open, or the sidebar closed, as it mostly is on a phone), you always get it. A notice about a finished task also offers **Add note** (or **Edit note**), see [Notes](#notes).

### Interruptions

**I got interrupted** asks when the interruption started (now, unless you type another time), stops whatever runs at that time and starts a task named `Interruption`. Press it again (now **End interruption**) when you are back: the paused tasks start again, and the plugin asks which task the interruption time belonged to (a new one, or one you already had). The Interruption row only shows while it runs.

### The row menu

Every row ends with a ⋯ button for the actions that do not need a button of their own:

- **Running tasks:** stop when the last task ended (**Stop task at last task end**, offered once a task ended after this one started), change the clock's start time, move the clock to another task (you clocked the wrong one), add or edit its note, show it in the note, show it in the task manager, delete the clock, delete the task.
- **Other tasks:** switch to it or start it alongside, start it from when the last task ended (or now, while the bar starts from the last end), move it up, down, to the top or the bottom, add or edit its note, show it in the note, show it in the task manager, delete the task.

To stop a running task at a time you type, use the **Stop at…** button of its row. To move or delete a clock that ended, open its menu in the [Timeline tab](timeline.md).

A warning triangle on a row means something about the task looks wrong, such as a name close to another task's or overlapping clocks. Click it to see the task and the fix in [Task management](task-management.md#warnings).

Deleting a task here removes it from this note only. When it has clocks, goals, an estimate or a note, you are shown the lines to be removed and asked to confirm. The notice has an **Undo** button either way. [Task management](task-management.md) deletes a task everywhere. You can also drag a task's name to reorder the plan or the Done list (a long press first on touch screens).

### Tags

Before each name, a small slot shows the icon of the task's first tag that has one, with `+n` for the other tags, or `#` when none has an icon. Either takes the color of the first tag that has one. Click it to add or remove the task's tags, shown with their icon and color. Drag them to reorder them: the first tag with an icon gives the slot its icon, and the first with a color gives the slot its color, and the task too, unless the task has one of its own. Click one for its menu: **Change icon…** (see [Icons](task-management.md#icons)), **Change color…**, or **Show in tag manager** to rename or merge it in [Manage tags](task-management.md#tags). The tags you were editing are still there when you come back, and follow what you renamed or deleted.

When other notes hold the task with other tags, saving asks where the change goes:

- **All notes** gives the task exactly these tags, in this order, in every note. This cannot be undone.
- **This note only** leaves the other notes as they are. A task whose tags differ from one note to another has drifted: statistics by tag count its time under different tags depending on the day. **Keep a warning as a reminder** marks the task until its tags match again; turn it off when the difference is what you want. The warning only comes back if the task's tags change again.

[Manage tasks](task-management.md) also changes a task's tags everywhere.

### Notes

A task can have a note for the day: how it went, what got in the way, a link to a note with more. Choose **Add note** in its row menu, or **Add note** on the notice of a task you just finished, when there is one. Type `[[` to link one of your notes: the notes whose name matches show under the field; pick one with the arrow keys and Enter, or a click. Escape hides the list until you type again. **Save** (or Ctrl+Enter, ⌘+Enter on macOS) keeps it, **Delete** removes it, and saving an empty note removes it too.

As you type a line, matching lines from the same task's notes on other days show under the field, the most recent first. Press Tab to take the first one, or choose with the arrow keys and Enter, or click one: it replaces the line you are typing. Enter without choosing starts a new line as usual, and Escape hides the list until you type again.

A task with a note shows a feather icon after its name: hover it to read the note, click it to edit. Each day has its own note, so planning the task on another day starts without one.

**Always ask when completing this task**, in the note's window, opens the note every time you tick that task, before any goal results to fill in. Untick it there to stop. **End day** asks the same for the tasks it ticks, unless you turned that off (see [Settings](settings.md#goals)).

Merging two tasks that both have a note on the same day keeps both texts in one note. **End day** never removes a task that has a note, even if it was never clocked.

### Goals in the tracker

A task with [goals](goals.md) shows one thin bar per goal under its row, one above the other, filling up as you go. Hover it for the numbers and, for results that add up, the [speed](goals.md#speed) per hour; click it to record a result. A goal without a target that day shows as a dotted line instead. Yes/no goals don't show in the tracker: ticking the task asks for their answers.

A number goal whose total is the latest, lowest or highest result (see [How results combine](goals.md#how-results-combine)) has its bar hidden to begin with. Uncheck **Hide goal bar in tracker** in its card's ⋯ menu to show it.

A metric with a goal for the day and one for the week shows a single bar, the day's; hover it for the week too. A weekly, monthly or yearly goal's bar fills with the period so far, and a thin mark shows where an even pace would be by that day. Hiding the day's bar shows the week's instead.

## The day

### Start and end of day

The start and end of day frame your day for the statistics (see [Note format](note-format.md#day-properties)). Starting the first task of a note without a start of day asks when your day started. If your last day with clocks was left without an end of day (you forgot **End day**), you are first asked when that day ended, in a prompt framed in the warning color (orange in the default theme), naming that day and its last task with the time it ended, which the prompt opens on; **Cancel** leaves it for later, and the task starts either way. Days still missing a start or end are listed in the gear menu (see [Warnings](task-management.md#warnings)). **End day**:

1. asks when the day ended;
2. stops the clocks still running at that time;
3. ticks every task that has a clock;
4. removes the tasks never clocked, after a confirmation listing them. Tasks with goals are listed apart and kept unless you tick them; tasks with a [note](#notes) are always kept;
5. asks for the results of goals you have not filled in yet, and for the notes of tasks set to always ask for one (this can be turned off in [Settings](settings.md#goals)).

### Another day

Use the arrows to go to another day; a strip shows which day you are on, with **Back to today**.

- **Yesterday's note while it is still the latest** works like today, for work past midnight. A note [planned ahead](plan.md#planning-the-next-days) for today does not count until something happens in it.
- **Days to come** are only planned: the bar adds tasks to that day, and the buttons that start, stop or interrupt a task, or end the day, are not there. Tasks cannot be ticked, nor the start and end of day set, before the day comes. The commands and their shortcuts still work meanwhile, on today's note.
- **Days that are over** cannot start or stop clocks: each row has an **Add a clock** button instead, asking for its start and end, and the bar only adds tasks (each new task asks for its clock right away). Their start and end of day are asked as a time of day; the end opens where the last clock ended, and never on the start of day (an hour after it instead).
- **A clock still running from an earlier day** shows on today's Tracker tab as a card, with buttons to stop it at that day's end or at a time of day. In a note whose day is over, it is listed under **Still running**, where its stop button asks for a time of day only, opening on that note's end of day, or 30 minutes after the clock started. Its checkbox asks the same, then ticks the task as it stops it. Once the note's last running clock is stopped and the note has no end of day, you are asked for it.

When today's note does not exist yet, the first action creates it, from your [template](templates.md) when you have one, its Templater commands run. Until then, or while the note is empty, a strip above the tabs offers to apply the template.

## Commands

All commands act on the note you are in when it is a tracking note, otherwise on today's note. Task pickers sort running tasks first, then the tasks not ticked, then the most recently worked on; below the note's tasks they list the tasks of your other notes (picking one adds it to the note), and last they offer to create the task you typed. Like the bar, they also find tasks by their tags.

| Command                    | What it does                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| Toggle task                | Pick a task; start a clock on it if it is off, stop it if it is on.                                      |
| Toggle task from…          | Same, at a time you type: a time of day or minutes ago.                                                  |
| Toggle task from last      | Same, at the moment the last finished task ended (no gap between tasks).                                 |
| Toggle and tick task       | Toggle, and mark the task as done.                                                                       |
| Toggle and tick task from… | Toggle and tick, at a time you type.                                                                     |
| Switch task                | Stop every running clock and start the picked task.                                                      |
| Switch task from…          | Switch, at a time you type.                                                                              |
| Switch and tick task       | Stop and tick every running task, then start the picked one.                                             |
| Switch and tick task from… | Same, at a time you type.                                                                                |
| Switch to previous task(s) | Stop every running clock and restart the task or tasks that ended last.                                  |
| Log interruption from…     | "I was interrupted at 14:30 by X": switch to X at that time, then back to what was running.              |
| Toggle interruption        | Start the `Interruption` task now; run it again to stop it and pick which task the time belongs to.      |
| Migrate current task       | Move the running clock to another task (you clocked the wrong one), asking which clock when several run. |
| Set task duration          | Stop a running task so that its session lasted the number of minutes you type.                           |
| Plan a task                | Add a task to the note without starting it.                                                              |
| Edit task note…            | Pick a task of the note, then add, edit or delete its [note](#notes).                                    |
| Set start of day           | Set when the day started.                                                                                |
| Set end of day             | Set when the day ended.                                                                                  |
| End day                    | The end-of-day cleanup described [above](#start-and-end-of-day).                                         |

To move around without the mouse:

| Command            | What it does                                               |
| ------------------ | ---------------------------------------------------------- |
| Open daily view    | Open the daily view, or show it when it is already open.   |
| Open tracker tab   | Open the daily view on the Tracker tab.                    |
| Open goals tab     | Open the daily view on the Goals tab.                      |
| Open timeline tab  | Open the daily view on the Timeline tab.                   |
| Open previous note | Open the tracking note before the current one.             |
| Open next note     | Open the tracking note after the current one.              |
| Open today's note  | Open today's note, creating it when it does not exist yet. |
