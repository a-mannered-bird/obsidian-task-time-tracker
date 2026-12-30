# Fewer notices

Decided on 2026-12-30. No phase of its own.

Finishing one task could raise three notices at once: the stop, how the estimate turned out, and the goal reached. The Tracker tab shows most of what its own buttons do, so a notice there only covers the view.

- **Out of sight, nothing is left out.** With the Tracker tab behind another tab, in a collapsed sidebar (on mobile, most of the time), or on another note than the one written to, every action keeps its notice, whether it came from a command or a button.
- **In view, a start, stop, switch or interruption gets a notice in two cases:**
  - it started a task the note did not have, at a time nobody typed: that task had no **Start at…** button, so the notice's **Change** is how to correct it;
  - it came from a command, and the change raises no other notice (a goal or estimate). The alerts come once Obsidian has read the note again, so the command's notice may show for an instant before it gives way.
- **In view, no notice** for a time just typed (Stop at…, Change clock start time, a session's length, a clock of an earlier day, the notice's own **Change**), nor for a clock moved to another task. **Undo** stays in the header, the shortcut and the command.
- **Kept everywhere:** deleting a clock or a task, **End day**, tags changed in all notes, the one-click stop of an earlier day's clock (its time was not typed), start and end of day, and anything that went wrong.
- **A task listed twice** is told by the tab's banner; the notice only comes while the tab is out of sight.
- **All goals reached** closes by itself after 8 seconds, counted from when Obsidian has the focus.
- **Unchanged for now:** how an estimate turned out, a goal reached, limits, and the warnings before them. Left aside: folding the estimate's result into the stop's notice, and dropping "Goal reached" while the tab is in view.
- **The day getting too short** needed no change: only time passing warns of it, never an action ([Plan warnings](2026-12-23-plan-warnings.md)).
