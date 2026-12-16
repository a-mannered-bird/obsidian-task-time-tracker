# Goal speed

Decided on 2026-12-07. Built in [Phase 49: Goal speed](../../PLAN.md#phase-49-goal-speed).

Called "pace" until 2026-12-16 (see the end): below, the pace is what the plugin now calls the speed.

A goal of your own shows how fast its result came, per hour of the task's tracked time, and how that pace changes when other tasks run at the same time: "100 cards/h alone, 50 cards/h with Walk dog". The point is to let the user judge whether doing two things at once pays off. Builds on [Goals](2026-11-18-goals.md), [Metric management](2026-11-26-metric-management.md) (how results combine) and [Overlap in the stats](2026-11-18-overlap-in-the-stats.md).

- **What it measures:** the goal's result divided by the time tracked on its task that day, a running clock counting up to now. No pace without a result or without tracked time. Left aside: a time typed in per goal (new syntax for what the clocks already say). A task mixing activities ("Study" for cards and reading) gets a diluted pace; that is the task as tracked, and accepted.
- **Which goals:** only metrics whose "Total shows" is "Sum of results", the default for units without a `/`. A pace means output over time; averaged, latest, lowest and highest metrics are levels or rates already (`5.2 min/km` per hour, `72 kg` per hour mean nothing). Time goals and tag goals have none. Left aside for now: a per-metric "Show pace" toggle, until a real case needs it.
- **How it reads:** always per hour, so one metric reads the same every day; a unit switching between per minute and per hour would make days hard to compare. The label is the goal's unit, or the metric's name as written when it has none (`10 km` gives "10 km/h", `cards 60` gives "60 cards/h"), never singularized. Whole numbers from 10 up, one decimal below.
- **Where it shows:**
  - The Goals tab card: a muted line under the values row, kept fresh by the minute clock while the task's clock runs. Left aside: inside the ring (already a button holding the emoji) and a tooltip alone (not seen, no comparing cards at a glance).
  - The tracker's goal bar: a line in its tooltip, between the description and the click hint; the bar has no room.
  - The notice after recording a result (Record goal result…, the prompts when ticking): ends with "· 60 cards/h". The command works with the daily view closed, so the notice can be the only place the pace shows.
  - The stats Goals table: a Pace column after the result and target, its header help saying which days count. Over a range, the summed results over the task's tracked time of the days with both a result and tracked time: days without a result would dilute it with time that produced nothing recorded. `—` on rows without a pace and on All goals, where a pace across metrics means nothing.
  - Not in Manage goals: its Total mixes every task of a metric, each with its own clocks. A `task-stats` block filtered to the metric gives the pace per task.
- **Pace by overlap.** A day has one result per goal, and nothing says how much of it was made while another task ran: within one day the split cannot be known, only estimated across days.
  - A context is the exact set of other tasks whose clocks run at the same time as the task's, or "alone" when none do. A task hidden from the tracker still counts: its clock still overlaps. Left aside: each overlapping task on its own (double-counted time, effects mixed up).
  - A day counts toward a context only when at least 80% of the task's time that day was in it. Mixed days are left out of the breakdown (still in the plain pace), so a figure is never built mostly from days of something else. Rare combinations never reach 80% and do not show. Left aside: the dominant context of each day (a 55/45 day counted whole) and a regression over all days (opaque, unstable with few days, can give negative rates).
  - Each figure says how many days it stands on: "100 cards/h alone (12 days)", so a thin sample shows.
- **The tooltips:**
  - On the card's pace line: the result and the time it came from, that day's time split by context, then the pace per context over the 30 days before the card's day (that day left out, so it is compared with its past, not with itself). Contexts without a qualifying day are left out; with no history, only the first two lines. The split line names the day when it is not today.

    ```
    60 cards in 1h of tracked time
    Today: 40m alone · 20m with Walk dog
    Last 30 days:
      100 cards/h alone (12 days)
      50 cards/h with Walk dog (4 days)
    ```

  - On the stats Pace cell: the pace per context over the block's range, with the same 80% rule and day counts.

- **Where it lives:** the pace, which metrics have one, its text, the contexts of a day and the per-context paces over a range are core functions with unit tests; the card, the bar, the notice and the table only render them.

Changed 2026-12-07, building it:

- The task's time is the union of the clocks of all its lines that day, its own overlapping clocks counting once, as in the stats' overlap. Contexts are measured to the minute.
- The Pace column sits right after `%`, and only shows when a goal of the table has a pace: a block over goals without one (times, averages) keeps its columns as they were. Its rows show `–`, the table's sign for an empty value.
- Contexts with the same minutes on a day keep the order they first ran in.

Changed 2026-12-08, after trying it:

- The stats cell's tooltip drops the line explaining the 80% rule and says it in each line instead: "100 cards/h on days you focused on this task alone (12 days)", "50 cards/h on days you mainly did it alongside Walk dog (4 days)". The mixed days, left out until then, get a line of their own: "40 cards/h on other days (3 days)".
- A tooltip holding a single figure would only repeat the cell (every day spent the same way), so there is none then.
- The card's tooltip says its last 30 days the same way, the other days included, and its day's split reads "40m alone · 20m alongside Walk dog". A single figure stays there: it is the past days', not the card's own.
- In both, task names are quoted ("Walk dog"), and the card's "Today" and "Last 30 days" are underlined, heading what follows them. Under "Today", each way the time was spent gets a line of its own, as the days under "Last 30 days" do: one line of four or five contexts ran wider than the screen.

Changed 2026-12-16, bringing it to `main`: it was built on 2026-12-08 on a branch, `claude/goal-pace`, left unmerged by mistake while the work went on without it.

- **It is called the speed.** [Period goals](2026-12-10-period-goals.md) came in between and took "pace" for where a total stands against an even one ("behind pace by 4 km"). The two can show on one card.
- **A weekly, monthly or yearly goal has one too:** its period's results through the note's day over the time of the days with both, as the stats column does over a range. In the tracker's tooltip it names its period, `8 km/h · this week`. Its tooltip gives the total, its time and the number of days, then the split by how those days were spent when there is more than one figure. Left aside: the 30 days before, which mean little beside a month or a year.
- **A day's result counts whatever period its line names,** as in the period totals, so a daily and a weekly goal of one metric share their history.
- The result notice always tells the speed of the day whose result was just recorded, for a period's goal too.
- In the stats, a period goal's row takes the whole periods it judges, like its result.
- The tracker's bar tells the speed of its own period only, not of the longer ones its tooltip adds.
- **On a card, the speed sits on the values line,** without the unit that line already shows: `10 / 10 km`, a gauge icon, `9.2/h`; a period's on its total's line, which says what it covers. A line of its own made the card taller, and with it the other card of its row, speed or not. It wraps when the line is full. It looks like the counter's lines, a faint icon and a value at the same size, rather than smaller underlined text after a dot, which stood out; the icon stands for the underline that tells of a tooltip. Left aside: the ring's tooltip alone and a gauge icon alone in the corner (not seen, no comparing cards at a glance). The tracker's tooltip, the notice and the stats keep the full `9.2 km/h`.

Changed 2026-12-16: the speed shows only while the card shows its details, in place of the unit, so a long value no longer makes it wrap ([Quiet goal cards](2026-12-16-quiet-goal-cards.md)). Its gauge icon gives way to the `·` of the titles: `10 / 10 · 9.2/h`, at the size of the values and without an underline, one icon less on the card.

Changed 2026-12-16, later: the quiet cards are reverted, so the speed always shows, after the unit: `10 / 10 km · 9.2/h`. It wraps when the line is full.
