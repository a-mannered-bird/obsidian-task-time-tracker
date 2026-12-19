# Planning the day

Decided on 2026-12-15. **Dropped on 2026-12-19, see the end.** Built in Phases 44 to 46 and 48, then dropped: see [the roadmap](../../PLAN.md#phases-44-to-48-planning-the-day-dropped).

Say in advance when each task of the day will happen, with the plugin's help to estimate how long it takes, then see the plan against the clocks.

```markdown
- [ ] Write report #work
      goal: 3h
      plan: 09:00 - 10:30
      plan: 14:00 - 15:00
      clock: 09:20 - 11:15
```

- **A goal says how much, a plan says when.** A goal is about the time itself: done in less time, an "at least" goal is missed. A plan is a prediction: done in less time is good news, over it is something to learn from. Nothing is judged: no streak, no "failed", neutral wording ("1h 10m of 2h planned").
- **Slots only:** `plan:` takes a start and an end, with the grammar of `clock:` (dates only when needed, an earlier end is the next day) but no `now`. A task's estimate is the total of its slots. Left aside: durations (`plan: 2h`), which next to `goal: <2h` would leave users wondering which one to write. They can be added later without breaking a note; taking them out after a release could not.
- **A plan never creates a goal,** a goal card or a goal bar: a day planned in full would fill the Goals tab with noise.
- **The word "plan" stays for both** the Tracker's Plan button (what to do today) and the line (when). On screen: the **Plan** lane, a **planned slot**, **Not scheduled** for tasks without one. Left aside: renaming the button; `slot:` or `schedule:` for the line.
- **The plan stays as written.** Clocks never change it; only the user, or a replan they accept, edits a slot. The comparison needs the original. Left aside: slots turning into clocks (no comparison left), slots following the delay on their own (the plan never holds, and notes are rewritten unasked). Resizing a slot afterwards rewrites the estimate: the latest version counts.
- **Matched by the task's total of the day,** not by when the work happened. Tracked time fills the slots in order to tell which are done; ticking the task completes them all. Clocks without a slot are unplanned time, not an error. Left aside: by overlap in time (measures punctuality, not the estimate), by a link from clock to slot (more syntax, and clocks started elsewhere have none).
- **Future clocks stay possible:** drawing past now on the tracked side still makes a clock, as decided on 2026-11-27 ([Timeline tab](2026-11-11-timeline-tab.md)). It counts as tracked time at once. Left aside: turning it into a slot, or blocking it.

## The Timeline

- **Two layouts, the user's choice:** **Side by side**, a narrower Plan lane left of the clocks, the default on desktop; **One at a time**, a **Plan | Tracked** switch with the other layer faded behind and out of reach, the default on mobile. Where you draw decides what you get. A third choice, **Tracked only**, hides the plan. The choice is kept on the device (`saveLocalStorage`), not synced. Left aside: slots as outlines behind the clocks, unreadable once the day drifts from the plan.
- **Room for the controls** comes from a smaller date in the toolbar.
- **No fast-switch key.** Holding Alt would clash with copying a block and with free moves; Ctrl or ⌘ with the zoom, and Ctrl+click is a right-click on macOS. The Tracker keeps Alt for its own swap.
- **Not scheduled:** a strip under the toolbar with the day's unticked tasks that have no slot, each with its suggested length. Dragging one onto the plan makes a slot. It shows with the plan only, and goes once every task has a slot.
- **A slot's menu:** Start now, Split slot, Duplicate as…, Migrate to…, Delete slot, Go to line.
- **Overlaps:** two slots of the same task get the warning outline, as its time counts twice, without a vault-wide warning (a plan is no record to clean up). Slots of different tasks may overlap.
- **The Tracker tab shows nothing of the plan for now.** Left aside: the next slot on each row and the planned time on the running card; a list sorted by the plan, which would take over the order set by dragging.

## Help with estimating

- **Suggested length:** what is left of the task's "at least" time goal of the day; otherwise the median of its daily totals over the last 10 days it was tracked (the average would follow one long day), shown with its range from 3 days on, "last time 50m" below that; 30 minutes for a new task. The history shows beside the goal's length too.
- **Plan my day** places the tasks not scheduled in the free gaps, from now on, in the Tracker's order, around the slots already there. Tasks that do not fit stay unscheduled, and the view says so.
- **Replan** is the same view once a slot has slipped (its start has passed and its task has no tracked time for it). It lists every slot not started, the slipped ones selected, then the tasks not scheduled, not selected; a button selects or deselects all. The selected slots go into the free gaps around the others and keep their lengths: moving a slot changes when, never how much. Selecting everything repacks the rest of the day. Slots partly done stay where they are. Left aside: shifting everything by the delay, which moves appointments; a mark for fixed slots in the note.
- **Always a preview:** the list takes the place of the Not scheduled strip, the plan shows the result faded and follows the selection, proposed slots can be moved, resized or removed. Nothing is written before it is accepted, and one Undo takes it all back.
- **Plan until:** a line to drag on the plan, the limit of Plan my day, Replan and the free time left. It starts at the usual end of day (median of the last 10 days with one, else 22:00), then the last time chosen is remembered, one for all days. It never writes `day_end`, which can be a bedtime as well as the end of work and so cannot be the limit. Slots can still be placed after it by hand.
- **Free time left** until then shows against the planned total, with the tasks not scheduled and their usual time.

## Alerts

- **A slot starts:** "Planned now: **Report** · 14:00 to 15:00." with **Start**, in the Tracker's current way of starting. Not when the task already runs or is ticked; a new one replaces the previous one.
- **Planned time used up:** once, when the task's time passes its planned total.
- Both on by default, without a sound (one can be chosen), each with its setting, and shown as system notifications in the background. Left aside: an alert for a slot missed, which would nag about a guess.

## Around it

- **End day** lists the tasks planned and never started in a group of their own, kept unless ticked, like Has goals.
- **Renaming and merging** move the slots with the task; on the same day, overlapping and touching slots become one, as clocks do.
- **Plan tomorrow** creates tomorrow's note from the template and opens its plan. A note holding only a plan must then not end the day before: past midnight, yesterday stays the current day until today's note exists. Left aside: planning any day from a calendar. Added 2026-12-16, when built:
  - "Only a plan" (`isOnlyPlanned` in `core/notes/dailyLogs.ts`) is a note with at least one slot and nothing that happened: no clock, start or end of day whose time has come, no ticked task, no goal result. Template tasks, goals, tag goals and text do not count either way. A note without a slot ends the day before as ever: it cannot be told from a note the user created to start the day. Left aside: the file's creation date, which syncing changes on the other devices; a mark in the note.
  - "Tomorrow" is the day after the current one: past midnight, while yesterday is still current, it is the day just begun.
  - The plan is in front when it opens, whatever the layout: Tracked only gives way to the Plan | Tracked switch. Nothing of it is saved, and the user's layout is back with the next note.
  - Yesterday's note can be planned while it stays the current day past midnight (Not scheduled, Plan my day, Replan), from now on.
- **Past days** keep their slots, visible and editable, without the strip, Plan my day, Replan or alerts.

## Left for later

- How good the estimates were, in the statistics. Tasks planned and never started tell about planning too much, not about estimates.
- Carrying over an unfinished plan to the next day, End day's new group being its natural place.
- The plan in the Tracker tab.
- "Close to" goals (`goal: ~8h`), a separate idea that came up here: a target neither to exceed nor to stay under, for an amount that matters in itself (sleep, working hours). A first sketch, not decided: a tolerance, a gauge with a zone instead of a ring, judged only when the day ends, left out of perfect days by default.

## Changed 2026-12-19: dropped

Phases 44 to 46 and 48 were built, then all of it was removed before any release: `plan:` lines, the Plan lane and its layouts, suggested lengths, the Not scheduled strip, Plan my day, Replan, the Plan until line and Plan tomorrow. Phase 47 was never started.

- **Why:** slots turned the Timeline into a calendar planner. Placing and moving blocks is a lot of work for the user, and a lot to get right in the plugin, which would then call for more calendar features (online calendars, whole weeks). The sidebar was crowded by the strip and the two lanes, and slots filling up with tracked time came close to what goals already measure. The plugin measures time: the time a day has, the goals to fit in it, the time spent.
- **What was worth keeping:** how long the day's tasks should take, from goals and history; whether they all fit in the day; whether the goals will be met; a warning when too much is planned. None of it needs a time of day.
- **Next:** rethink it as a forecast of the day, from the tasks already in the note, without new syntax. Open questions when it was dropped: what to compare the tasks against (time until the end of day, the usual tracked time per day, or the smaller of the two), and where it shows.
- The "Close to" goals idea above is separate and stays in Later.

Changed 2026-12-19, later: rethought as a forecast in its own tab, with an `estimate:` line holding a duration after all (the clash with `goal:` that ruled out `plan: 2h` is settled by its name): see [The Plan tab](2026-12-19-plan-tab.md).
