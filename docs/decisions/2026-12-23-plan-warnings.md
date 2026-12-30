# Plan warnings

Decided on 2026-12-23. Built in [Phase 53: Plan warnings](../../PLAN.md#phase-53-plan-warnings).

The Plan tab only warned whoever looked at it. Two notices now come by themselves: the day getting too short for what is planned, and an estimate running out. This changes "no notifications" of [The Plan tab](2026-12-19-plan-tab.md) and builds on [Goal warnings](2026-12-08-goal-warnings.md).

## The day too short

- **When:** what is left of the estimates is more than the time left in the day, the Plan tab's "Over capacity". Left aside: a margin to set ("warn at 30m of free time left"), one more number to choose before knowing whether it is missed.
- **It stays** until dismissed, with **Open plan**. Its figures follow the time, as a kept "1m too short" would soon be wrong. It closes by itself once the estimates fit, or the day ends. Out of time altogether, it stays for the rest of the calendar day, for whoever was away.
- **Only the time passing warns,** as for goals. A plan made too full by hand, or on another device, or by an end of day set in the tab, is taken as known: the hourglass shows it.
- **Once a day,** and again if the plan fitted in between. The days told are kept on the device (local storage): a phone starts Obsidian anew at each look, and would warn each time.
- **A switch,** "Warn when the day gets too short", on by default, with its sound under it in the settings.
- **The usual start and end of day need the other notes.** They are read once, in the background, only for a day with something left to do whose note lacks one of the two.

## An estimate running out

- **The goals' warnings, for estimates:** same thresholds, dialogs, rules on when to fire, and no second warning for the same threshold.
- **The default is one warning, at 80%,** where a limit's is 5 minutes before. A limit is to stop at, and stopping takes about as long whatever its size. An estimate is a guess to revise, from a few minutes to half a day: the last fifth leaves half an hour to wrap up or replan 2h30m of work, and one minute of a 5-minute errand. Left aside: none by default (nobody would find it); two warnings (every planned task would ring twice).
- **Nothing on reaching the estimate, nor past it:** an estimate is still never judged.
- **The notice offers Raise by 15m,** the step of the layer's menu, rather than a limit's Stop clock. It closes when the clock stops, the task is ticked, or the estimate is raised out of reach of its warnings.
- **One general setting, one per task,** from **Estimate warnings…** in the layer's menu, sound included. Keyed by task name, so rename and merge move them (the target's own win) and delete drops them.

## Together with goals

- **Both notices show** when a goal and an estimate warn at the same time.
- **One sound:** a goal crossed or the celebration, then an estimate's, then the day's, then a goal warning's. The estimate wins over a goal's warning, as asked; a crossing stays first, being an event rather than an announcement. A muted one is left out first, so the next is heard.
- **The goal alerts decide when to look** (which notes, the wait for sync, what comes from another device) and ask the plan's alerts at the same moment, which is what makes one sound possible.

## Sounds

- **Sand, for the hourglass:** "Falling sand" for the day, two seconds of grains thinning out, and "Pinch of sand" for an estimate, half a second. Synthesized like the others, among the warning sounds, and offered for every type. "Play sounds" and the volume cover them.

Changed 2026-12-26: **completing a task tells how its estimate turned out,** "took 33% longer than estimated: 2h of 1h30m".

- **Once the task is done, wherever it is ticked:** the tracker tab, a command, End day (one notice, a line per task) or the note itself. As for the other notices, only for changes made on this device, in the notes still watched.
- **A notice of its own, without a sound,** rather than a part of "Finished …": ticking in the tab or the note shows no such notice.
- **Nothing without tracked time:** a task ticked without a clock would be "100% less". Reaching the estimate while working still says nothing.

Changed 2026-12-26: **a day too short can be fixed from its notice and from the Plan tab's warning,** with **Shorten estimates** and **End day later**.

- **Five minutes stay free,** or the next minute without a clock would make the day short again.
- **Shorten estimates takes the same share off what is left of each,** not the same minutes, which would empty the short tasks first. The time already spent is not touched. To the minute rather than by steps of 5, to leave the 5 minutes asked for. Each task keeps at least a minute; without the time for it, the action is not offered.
- **End day later sets the plan's end of day,** never the note's, as the tab's own field does. An end written in the note still ends the day.
- **The notice's buttons have no figures:** they would go stale while it stays. The change is worked out when one is pressed. The tab's say how much.

Changed 2026-12-29: **the Plan tab's warnings cover every goal with something to reach.** Until then, tag goals had none, and among weekly, monthly and yearly goals only time goals did.

- **Tag goals:** the time tracked on the tag's tasks and what is left of their estimates, against the goal or the day's share of it. The estimates are added up, as nothing tells which tasks will run at once.
- **Edit estimates rather than Top up:** no task of the tag is the obvious one to give the time to. The button puts the tag in the search, whose rows lead to an estimate.
- **Number goals of a period:** the day's share at the usual speed, as a daily goal's target. Only for results that add up, and with a known speed. The suggested estimates follow the same rule, or accepting one would raise the warning.
- **Yes/no goals of a period:** the days to go against the usual days left, today included, or every day for a task never tracked. No action: an estimate does not make a day more. It shows without an estimate too, as such tasks often have none.
- **An ignored suggestion** is warned of for a period's goal when it needs time that day; a yes/no goal, when it can spare no usual day left.
- **"Behind" is about what the plan can still reach,** not the even pace of the Goals tab: someone late who planned enough today has nothing to change.

Changed 2026-12-29, later: **a period goal behind pace warns without waiting for its suggestion to be ignored,** when the task has no estimate, in the note or not. Falling behind is worth telling even with the suggestion still there.

- **The even pace of the Goals tab** (`isOffPace`), so both tabs agree; averages, lowest and latest values have none. With an estimate, the plan is judged on today's share, as before.
- **An always ignored suggestion still raises none.** Daily goals, and period goals on pace, still wait for their suggestion to be ignored.
- **A yes/no goal already warned of** as out of reach of its usual days is not repeated.

Changed 2026-12-30: **the notice of an estimate running out follows the time,** as the day's does: a kept "5m left" was soon wrong.

- **Once the estimate is used up it reads "Estimate reached",** with the time spent still counting, rather than closing: Raise by 15m is most useful then. Neutral words, and no new notice or sound, so an estimate is still not judged.
- **A dismissed notice stays dismissed,** and the system's notification keeps the figures it was sent with.
