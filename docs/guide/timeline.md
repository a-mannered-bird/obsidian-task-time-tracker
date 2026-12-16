# Timeline

The Timeline tab shows the day as a calendar: one block per clock line, from midnight to midnight. Blocks move and resize like events in a calendar app, and each change rewrites that one clock line in the note. It is the quickest way to fix a day you forgot to track as it happened. Beside the clocks, you can [plan the day](#planning-the-day): say when each task will happen, then see how it went.

![The Timeline tab showing the planned slots of a day beside its clocks](../assets/timeline-tab.png)

## Reading the timeline

- The day's **date** heads the timeline, beside the layout and zoom buttons, and stays there as you scroll.
- Each **block** is one clock: the task's tag icon and name, then its times and duration, shortened as the block gets smaller. Hover a block for the full text. A clock too short to draw is a thin line in its color.
- Blocks take the **task's color** (set in [Manage tasks](task-management.md)), or the color of its first tag that has one, or the theme's accent color.
- Clocks of **different tasks** running at the same time sit side by side. Two clocks of the **same task** overlapping get a warning outline, since the time would count twice.
- A clock **starting before the start of day** or **ending after the end of day** gets the same outline, as soon as you drag the line past it. Times are compared to the minute, so seconds never count.
- A clock **ending before it starts** counts no time. It is a thin line at its start, with a warning outline: drag the line down to give it an end, or delete it from its menu.
- A **warning triangle** marks a clock that overlaps an earlier one of its task or falls outside the start and end of day. Click it to see the fix in [Task management](task-management.md#warnings). On a block too small for it, hover the block to read the warning.
- Picking a long session, a clock ending before it starts, a clock left running or a clock outside the day in [Manage tasks](task-management.md#warnings) brings you here, with that clock outlined and in view.
- A **running clock** grows with the time and has a dashed bottom edge.
- The **start and end of day** are drawn as lines, with the day between them shaded. Drag them, click them to type a time, or right-click empty space to set one there.
- The axis stretches past midnight when a clock or the end of day goes there.
- The **grid** gets finer as you zoom in: hours, then half hours, quarters and 5 minutes. The time of the line above the view stays pinned at the top, so a zoomed-in view always shows where it is in the day.
- A view with no clock in it says how to add one.

## Editing clocks

| To…                     | Do this                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| Move a clock            | Drag the block. It keeps its duration.                                                            |
| Copy a clock            | Hold **Alt** (⌥ on macOS) and drag the block: the copy keeps its task.                            |
| Change its start or end | Drag the top or bottom edge.                                                                      |
| Add a clock             | Drag over empty space to draw it, or click empty space for a 30-minute clock, then pick the task. |
| Open its menu           | Click the block, right-click it, or use its ⋯ button.                                             |
| Start or end the day    | Right-click empty space: **Start the day at** or **End the day at** the time pointed at.          |

The block menu offers:

- **Go to clock line**: open the note at that line.
- **Remove end time**: make the task's latest clock run again.
- **Duplicate as…**: copy a clock, with the same start and end, to another task or to its own, then resize the copy. Its own task comes first in the list: press **Enter** to pick it. To copy it to another time under its own task, drag the block with **Alt** held, no picker. A copy that overlaps a clock of its own task gets the warning outline until you resize it.
- **Migrate to…**: move the clock, with its start and end, to another task, when you clocked the wrong one. A running clock keeps running on the task you pick, so tasks already running are not offered.
- **Delete clock line**: remove the clock and keep the task.
- **Manage task**: open the task in [Manage tasks](task-management.md), where its warnings show too.
- **Color of** the task: give it a color of its own, or go back to its tag's (**Use #work's color**).
- **Color of** its main tag (the first one with a color, else its first one), on a tagged task: set or remove it for all the tag's tasks. A task with a color of its own keeps it, and the menu says so.

Every edit is saved when you let go. Only deleting a clock shows a notice with an **Undo** button: what you draw, move, resize, copy, migrate or split is on screen already. **Undo last tracking change** takes any edit back (see [Undo and redo](undo-redo.md)).

Moving or adding a clock never moves the start or end of day: a clock left before the start or after the end gets the warning outline. The first clock added to a note works as the first task started from the [Tracker tab](tracking.md#start-and-end-of-day): on today's note, when your last day with clocks has no end of day, you are asked when it ended; then, on a day without a start of day, when the day started.

### Snapping

Dragged edges snap to a step that follows the zoom: 15, 5 or 1 minute. Within a few pixels they also stick to the edge of another block, to now, and to the start and end of day, so tasks follow each other without gaps. Hold **Alt** to move freely, minute by minute; for a whole block, press it once the drag has started, since Alt held from the start copies the block. A block is never shorter than one step.

### Running clocks

Dragging the start of a running clock keeps it running. Moving the block or dragging its end finishes it where you drop it, which also lets you plan time ahead past now. Drop the end right on now (where it snaps) to keep it running.

### Adding a clock

A drawn or clicked clock opens the task picker: today's tasks, then the tasks of your other notes, then a row to create the task you type. The clock goes among that task's clocks in time order, and the task line is added to the note when it is missing. A dashed outline shows where a click would add a clock before you click. Blocks leave a free strip on the right, so you can always draw beside a busy hour.

## Planning the day

A **planned slot** says when you mean to work on a task. A [goal](goals.md) says how much, a plan says when: planning a task never gives it a goal.

Draw slots under **Plan** the way you draw clocks under **Tracked**: drag over empty space, or click it for a 30-minute slot, then pick the task. Slots move, resize, copy with **Alt** and snap like clocks do, with the pointer, the keyboard or a finger, and every change can be undone. Where you draw decides what you get: past now, the Tracked side still adds a clock, which counts as tracked time at once.

When you pick the task of a slot you drew, the list shows how long each one usually takes, such as `usually 45m`.

### Tasks not scheduled

On today's note and later ones, and on yesterday's while it is still the current day past midnight, **Not scheduled** lists the day's unticked tasks that have no slot yet, in the order of the Tracker tab, each with a suggested length, and their total. It shows with the plan and goes once every task has a slot.

- **Drag a task onto the plan** to give it a slot of that length. On a touch screen, press and hold it first.
- **Click or tap it**, or press Enter on it, to type when it starts instead.

The suggested length comes from your own days:

| Your task                               | What it says                  | Length of the slot       |
| --------------------------------------- | ----------------------------- | ------------------------ |
| Tracked on 3 days or more               | `usually 45m (30m to 1h 10m)` | The usual time           |
| Tracked on 1 or 2 days                  | `last time 50m`               | The last time            |
| Never tracked                           | `new`                         | 30 minutes               |
| Has an "at least" time goal for the day | `1h 15m left of its goal · …` | What is left of the goal |

The usual time is the middle one of the task's daily totals, over the last 10 days you tracked it, so one very long day does not change it much. The day you are planning does not count, nor does a day where the task's clock still runs. Once a goal is reached, the usual time is suggested again.

### The time you have left

A dotted line on the plan, **Until 22:00**, says until when you mean to work. Drag it, or click it to type a time. It starts at your usual end of day, the middle one of the last 10 days with an end of day (22:00 without any), and then keeps the last time you chose, for every day.

Above the timeline, `2h 30m free until 22:00 · 4h 00m planned` compares the time without a slot, from now until that line, with the total of the day's slots. The line never ends your day, and you can still draw slots after it.

### Plan my day

**Plan my day** proposes a slot for each task not scheduled, so you do not have to drag them one by one.

![Plan my day proposing slots for the tasks not scheduled](../assets/plan-my-day.png)

1. Click **Plan my day**. The tasks go into the free time from now until the line, in the order of the Tracker tab, around the slots already there. On a later day, they start at its start of day, or 09:00.
2. The plan shows the proposed slots faded. Untick a task to leave it out, or use **Select all** and **Deselect all**: the others move to fill the room.
3. Drag a proposed slot to move or resize it, or choose **Remove from the plan** in its menu. The others go around it.
4. Click **Accept** to write the slots to your note, or **Cancel**. Nothing is written before, and one **Undo** takes them all back.

A slot is never cut in two: a task too long for every gap **does not fit** and stays not scheduled. Drag the line later, or make room.

### Replan

Once the start of a slot has passed and you have tracked no time for it, the button becomes **Replan**. It works the same way, with your slots in the list:

- The slots you have **not started** come first. Those you missed are ticked; tick the others to move them too.
- The tasks **not scheduled** follow. Tick them to plan them at the same time.
- **Select all** repacks the rest of your day from now on.

Slots keep their length, and those left unticked or already started stay where they are. So does a slot that does not fit. To leave one out from the plan itself, choose **Keep where it was** in its menu.

### Plan tomorrow

Run **Plan tomorrow**, or click the calendar button next to the layout button, to plan the next day the evening before. It opens tomorrow's note on its plan, where you can drag the tasks not scheduled or use **Plan my day**.

- When tomorrow's note does not exist yet, it is created from your [template](templates.md), with the template's tasks to plan. A note already there opens as it is.
- The plan shows even if your [layout](#layouts) is **Tracked only**, or **One at a time** on **Tracked**. Your own layout is back as soon as you go to another note.
- Planning ahead does not cut your evening short. Past midnight, the day before [stays the current day](README.md#the-daily-view) while the new note holds only planned slots, so a running clock keeps running there. The new day takes over at its first clock, ticked task, goal result, or start of day.
- Past midnight, while the day before is still the current one, **Plan tomorrow** opens the day that has just begun.

| Command       | What it does                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Plan tomorrow | Open the plan of tomorrow's note, creating the note from your template when it does not exist. |

### The plan against your clocks

- A slot **fills up** as you track its task, and gets a check mark once it is done. What counts is the task's total for the day, not when you worked: time tracked in the afternoon fills a slot of the morning. A task with several slots fills them in order.
- **Ticking a task** completes all its slots, however long it took.
- Hover a slot to compare: `1h 10m of 2h 00m planned`. Hover **Plan** or **Tracked** for the day's totals, with the time spent on tasks you had not planned.
- Your clocks **never change the plan**. It stays as you wrote it, so you can compare.
- Two slots of the **same task** overlapping get a warning outline, since the time would count twice. Slots of different tasks may overlap.

### The menu of a slot

- **Start now**: start the task, switching from what is running. Offered on the day being tracked, unless the task already runs.
- **Split slot**: cut the slot in two, to move one half elsewhere.
- **Duplicate as…**: copy the slot to another task or to its own.
- **Migrate to…**: move the slot to another task.
- **Delete slot**: remove the slot and keep the task.
- **Go to line**: open the note at the slot's line.

### Layouts

The layout button, next to the zoom buttons, offers:

| Layout            | What it shows                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Side by side**  | The plan in a narrower column, left of your clocks. The default on a computer.                                          |
| **One at a time** | A **Plan** / **Tracked** switch. The other one is faded behind and cannot be touched. The default on a phone or tablet. |
| **Tracked only**  | Your clocks alone.                                                                                                      |

Each device keeps its own choice.

[End day](tracking.md#start-and-end-of-day) lists the tasks you planned and never started, and keeps them unless you tick them. Past days keep their plan, which you can still edit, without **Plan my day** or **Replan**.

## Zoom and scroll

- **Zoom** with the − and + buttons, Ctrl or ⌘ with the mouse wheel, or a pinch on a trackpad or a touch screen. **Fit the day** zooms to the start and end of day, or to the clocks when they are not set. When the plan shows, its slots are fitted too.
- Each note remembers its own zoom and scroll. A note you never zoomed opens fitted to its day.

## Keyboard and touch

- **Keyboard:** Tab through the blocks in time order. Enter opens the block menu. ↑ / ↓ moves a block by one step, Shift+↑ / ↓ moves its end, Alt+↑ / ↓ its start. Repeated keys are saved as one edit.
- **Tasks not scheduled:** Tab to one and press Enter to type when it starts. The next one is then selected.
- **Plan my day and Replan:** Tab through the list and press Space to tick, and move the proposed slots with the arrow keys like any block. Escape in the list cancels. On the **Until** line, Enter types a time.
- **Touch:** a swipe scrolls. Press and hold a block to select it (its handles grow to finger size), then move or resize it. Press and hold on empty space to draw a clock, or tap it to add one. Each block has a ⋯ button for its menu. Press and hold a task under **Not scheduled** to drag it onto the plan, or tap it to type when it starts.
