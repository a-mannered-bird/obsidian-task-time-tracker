# Planning ahead

Decided on 2026-12-29. Built in [Phase 54: Planning ahead](../../PLAN.md#phase-54-planning-ahead).

While still tracking today, prepare the next day in the [Plan tab](2026-12-19-plan-tab.md), and from there the day after, and so on. The Plan tab had left future days for later; the rules about midnight come from [Planning the day](2026-12-15-planning-the-day.md), dropped before.

## The next day's note

- **A day is planned in its real note,** created from the template, or opened when it exists. From tomorrow's note the same button plans the day after, with no limit. Left aside: a draft kept in the settings (the notes are the database), a date picker or a week view (the plugin is no calendar planner).
- **Two buttons, never both:** a narrow icon in the bottom bar, after the warnings and the suggestions; once the day has ended, where that bar has nothing to show, a full-width one with its label. Neither on an earlier day under review.
- **The label names the day:** "Plan tomorrow", "Plan Thursday", and from a week on "Plan Tue 5 Jan", the weekday alone being that of this week.
- **The header's next arrow never creates a note.** Left aside: turning it into a create button, which would make notes by accident while paging.
- **A command, Plan the next day,** does the same from any tab: the day after the note shown, or after the current day from an earlier note.

## A note of a day to come

- **The strip under the header** says "Planning tomorrow, Wed 30 Dec", with **Back to today**.
- **The hourglass has the day's whole time:** no now line, nothing falling, an empty bottom half. Compressed, no row for the time gone.
- Changed 2026-12-30: **the neck is closed on the sand of a day to come,** as on a day that has ended with estimates left, and says "Day will start at 09:00". The sand keeps its colors, unlike what was not done. Without an estimate there is nothing to hold, and the neck stays open.
- Added 2026-12-30: **the start of day can be set in the tab,** on days to come only, as the end of day is: a field in the header, kept in the settings and never in the note, with a reset and undo. It replaces the usual start, or the note's until that one has come. Once the day is here it still counts as the expected start, no longer editable: the real one goes in the note. A start not before an end set in the tab or the note is refused with a notice; a usual end moves past it instead, by the rule for late days.
- **Clocks start in the current day's note,** planning edits stay in the note shown: starting, stopping, switching, interruptions and **End day** go to the current day, from the Tracker's buttons as from the commands. The Tracker's rows offer **Switch to** when something runs there, not in the note on screen. Ticking a task, goals, notes, tags and the start and end of day are edits of the note shown.
- Changed 2026-12-30: **the Tracker tab of a day to come only plans.** Its buttons acting on another day than the one shown were confusing. Gone from it: the ways of starting in the bar, the start and stop buttons of the rows and what their menu starts, the interruption and **End day**. Its checkboxes and the header's start and end of day are disabled, as nothing of that day has happened; **Complete task** is gone from the Plan tab's layer menus for the same reason. The commands and their shortcuts still act on the current day, from any note. A clock written there by hand as running shows under **Still running**, stopped at a time of day.
- **Drawing a clock on its Timeline makes a clock,** as on today's past now ([2026-11-27](2026-11-11-timeline-tab.md)). It counts as tracked time at once: what is left of the estimate goes down by it. Left aside: blocking it, or turning it into an estimate; one rule for every clock in the future is easier to learn.
- **Nothing of it alerts:** goals and plan notices only look at days that began.
- **Its usual times come from days gone by only.** Today, still going, and other notes made ahead would count as short days, or days without the task.
- **Goals, the simple version:** the day's share of a weekly, monthly or yearly goal counts the time already tracked. Left for later: what is left of the estimates of the days in between.
- Changed 2026-12-30: **the days in between count too,** with what is left of their estimates, as if done. It lowers the day's share, the suggested estimates with it, and the plan's warnings of a goal falling behind or behind pace, tag goals included.
  - **The days not over yet, before the one planned:** today until its end of day, those planned ahead, and yesterday while it goes on past midnight. What was not done on a day that is over will not be. Days after the one planned do not count: a plan made for Friday is no reason to do less on Wednesday.
  - **A number goal counts the time at the usual speed** of that weekday, or of the day planned without one. **A yes/no goal counts a day** for each with an estimate left and no answer yet.
  - **What is left of the day before still counts there** when its suggestion is added to the next day: its note is not changed, and it may yet be done. **Move to tomorrow** is what takes it off.
  - **The Goals tab keeps to what was done:** its pace and totals tell results, not plans.
- **Ignored suggestions and warnings,** kept per day, no longer drop those of earlier days still going on: ignoring one for tomorrow used to forget today's. The planned ends of day already lived side by side.

## What is left of the day before

- **First among the suggestions:** the tasks of the day before that are unticked with some of their estimate left, at what is left, "Not done today · left of 2h30m". Its note is not changed. Only the day just before is looked at.
- **Not the tasks the day has already planned,** as for every suggestion: a task the template estimates each day would otherwise come back on top of its own estimate. **Move to tomorrow** adds the time instead.
- **"Planned tomorrow" when the day before is itself to come:** two days ahead, nothing there is late yet.
- **Until the day begins, not only on days to come:** past midnight, the day being planned is today, so the group stays until its start of day, the note's or the usual one. Early in the morning it shows on today's plan too, as "Not done yesterday".

## Move to tomorrow

- **In a layer's menu, under Migrate estimate…:** what is left of the estimate goes to the next day's note, created if need be, added to what the task has there. Named after its day, as the button.
- **The time spent stays as the estimate,** so today tells what was done and nothing of it as missing; without time spent, the line goes. The task line stays either way.
- **A task the next day lacks** is added with its tags and the targets of its goals, as from the suggestions.
- **The view stays on today,** with a notice.

## Undo

- **One undo for both notes** of a move.
- **A note an action created is never deleted by an undo,** the existing rule: undoing a move leaves the next day's note as the template made it.
- **Creating a day's note is no entry of the history,** as with today's.

## Past midnight

- **A note only planned does not end the day before** (`isOnlyPlanned` in `core/notes/dailyLogs.ts`): at least one estimate, and nothing that happened, that is no clock, start or end of day whose time has come, no ticked task, no goal result. Yesterday stays the current day while its day goes on. Template tasks, goals and text do not count either way.
- **A note without an estimate still ends it:** nothing tells it from a note created to start the day. A day just created by the button past midnight does so too, until its first estimate.
- **A template with estimates makes such a note as well:** created in the morning when yesterday was left without an end of day, today's note takes over with its first clock, or its start of day, instead of at once. Opened, it is the one tracked in all the same.
- **A day planned but never begun** does not go on past midnight, or a day off would stay the current one the day after.
- **"Tomorrow" is the day after the current one,** as decided before: past midnight, while yesterday is current, it is the day just begun. **Back to today** goes to that current day. Once yesterday has ended, its button says "Plan today".
- **Today's note is never a day to come,** even while yesterday is current: a clock started there goes there and begins the day. Sending it to yesterday's would be wrong for whoever forgot to end the day and starts in the morning.

## Templates

- They must fill in the day of the note, not the day it is created. The guide's examples already did; it now says so of `{{date}}` and `{{time}}` too, and warns about Templater's functions giving the current date.
