# Record streaks

Decided on 2026-12-19. Built in [Phase 51: Record streaks](../../PLAN.md#phase-51-record-streaks).

A streak longer than any before it, for one goal or for perfect days, looks like any other streak: a flame and a number. Beating your own best is worth more than that, and it is the one moment a long streak changes meaning.

- **A crown takes the flame's place.** On a goal's row the pill turns gold, with Lucide's `crown` instead of `flame`; on the banner of perfect days the crown leads the streak's line, and a chip under it reads "Your longest streak · was 12" (the old best). Nothing else changes: same pill, same place, same height.
- **Only a streak strictly longer than every earlier one is a record.** The old best is the longest streak that ended before the current one began, counted the way the current one is: days or periods, the goal's "Skip days without goal in streaks" setting, days without a target skipped, the goals left out of perfect days left out. Equalling the best keeps the flame. Changed 2026-12-23: "Skip days without goal in streaks" is a general setting, on by default, no longer the goal's.
- **An old best under 3 does not count.** Otherwise the second streak of a new goal, a 2 after a 1, would wear the crown. The first streak of a goal never does: there is no best to beat.
- **The crown shows when the streak shows.** Its count is the current one, today included once met; a record still pending on a limit waits like the streak does.
- **The day it is beaten is celebrated once:** the pill's existing stamp plays on the crossing that makes the record, and the notice of a perfect day adds "A new best, beating 12 days". Afterwards the crown stays, without animation, for as long as the record runs.
- **The crown is named, not only drawn:** a record pill's label reads "Met 15 days in a row, your longest streak (was 12)", so screen readers say what the color says. The pill takes no pointer, as before, so it has no tooltip.
- **Gold, from Obsidian's colors** (`--color-yellow` for the fill, mixed like the flame's orange is), so both themes and custom themes follow.
- Left aside: a magenta flame that flickers (the color alone does not say "record", and it moves forever), a shine sweeping the pill (a day with several records would glitter in every row), and "+3" over the old best with a bar marking it (the most informative, but busy beside the week's dots). The best streak in the stats' Goals table and the year's calendar stay in [Later](../../PLAN.md#later).

Changed 2026-12-19, after trying it:

- The banner's chip reads "Your longest streak" alone: the old best is in the notice of the day it is beaten, and the chip says enough without it.
- A goal's pill keeps the flame's colors, only its icon becoming a crown: a gold pill among the rows' own colors drew too much.
