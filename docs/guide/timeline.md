# Timeline

The Timeline tab shows the day as a calendar: one block per clock line, from midnight to midnight. Blocks move and resize like events in a calendar app, and each change rewrites that one clock line in the note. It is the quickest way to fix a day you forgot to track as it happened.

![The Timeline tab showing a day of clocks, two of them side by side](../assets/timeline-tab.png)

## Reading the timeline

- The day's **date** heads the timeline, beside the zoom buttons, and stays there as you scroll.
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
- You can draw clocks later than now, on a day to come too: they stay in that day's note and count as time tracked at once.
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

- **Migrate to…**: move the clock, with its start and end, to another task, when you clocked the wrong one. A running clock keeps running on the task you pick, so tasks already running are not offered.
- **Duplicate as…**: copy a clock, with the same start and end, to another task or to its own, then resize the copy. Its own task comes first in the list: press **Enter** to pick it. To copy it to another time under its own task, drag the block with **Alt** held, no picker. A copy that overlaps a clock of its own task gets the warning outline until you resize it.
- **Remove end time**: make the task's latest clock run again.
- **Go to clock line**: open the note at that line.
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

## Zoom and scroll

- **Zoom** with the − and + buttons, Ctrl or ⌘ with the mouse wheel, or a pinch on a trackpad or a touch screen. **Fit the day** zooms to the start and end of day, or to the clocks when they are not set.
- Each note remembers its own zoom and scroll. A note you never zoomed opens fitted to its day.

## Keyboard and touch

- **Keyboard:** Tab through the blocks in time order. Enter opens the block menu. ↑ / ↓ moves a block by one step, Shift+↑ / ↓ moves its end, Alt+↑ / ↓ its start. Repeated keys are saved as one edit.
- **Touch:** a swipe scrolls. Press and hold a block to select it (its handles grow to finger size), then move or resize it. Press and hold on empty space to draw a clock, or tap it to add one. Each block has a ⋯ button for its menu.
