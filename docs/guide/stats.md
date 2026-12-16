# Statistics

Statistics are written into your notes as a `task-stats` code block. Put one in a weekly or monthly review template, and every review note gets its own charts, computed from your tracking notes and refreshed live as they change.

![A task-stats block: summary, table with trends, and the per-day chart](../assets/stats-block.png)

## A first block

````markdown
```task-stats
range: last-7-days
```
````

That is enough: every other option has a default. In reading view or Live Preview, the block shows the time covered over the range, a table of tasks with their time, share and trend, a bar per day, your usual start and end of day, and your goals.

## Options

````markdown
```task-stats
range: this-month       # which days; default this-week
groupBy: tag            # task (default) | tag | filter
filter: ["#project"]    # only these task names and #tags
metrics: [total, per-day, goals]   # default: all of them
skipEmptyDays: true     # averages count only days with something logged
top: 5                  # keep the 5 biggest rows, fold the rest into "Other"
compare: both           # both (default) | previous | usual | none
compareWith: 4          # how many earlier periods make "usual"
```
````

Options with a wrong value are listed in an error box in the note, with the values accepted.

### Range

| Value                                     | Days                                                  |
| ----------------------------------------- | ----------------------------------------------------- |
| `today`, `yesterday`                      | One day.                                              |
| `this-week`, `last-week`                  | Calendar weeks, starting on Monday.                   |
| `this-month`, `last-month`                | Calendar months.                                      |
| `this-year`, `last-year`                  | Calendar years.                                       |
| `last-N-days` (also weeks, months, years) | A rolling window ending today, any N: `last-90-days`. |
| `2026-08-01..2026-08-16`                  | A custom span, both days included.                    |
| `all`                                     | From your oldest tracking note to today.              |

Arrows next to the dates step to the previous or next period (a month for `this-month`, 7 days for `last-7-days`), never into the future. They only change what you see: the block's `range` is untouched, and the block starts back on it when the note is reopened.

### Grouping and filtering

- `groupBy: task` gives one row per task; `groupBy: tag` one row per tag (a task with two tags counts in both).
- `filter` keeps only the listed task names and tags: `["#project", "Email"]`.
- `groupBy: filter` gives one row per filter item, handy to compare a few areas of your life side by side.

## What the block shows

Each metric can be picked in `metrics`:

- **`total`**: the time covered over the range, and a table with each row's time, share and trend. Time spent on two tasks at once counts once in the covered total; the summary shows how much was concurrent (`Covered 8h · +1h concurrent`), and grouped by task, an **Overlap** column says how much of a task's time was shared, with whom.
- **`average`**: the average per day, or per logged day with `skipEmptyDays`.
- **`per-day`**: a stacked bar per calendar day, colored by task or tag, with the shared part of each segment hatched and a tick marking the covered time. Hover a bar for its breakdown. A plain table of the same numbers sits underneath, collapsed.
- **`time-of-day`**: your average start and end of day, off time (outside the day) and unlogged time (inside it with no clock running). Unlogged time always counts every task, even with a `filter`. A day that is over without an end of day is left out of unlogged time, rather than counted up to now. The average start and end of day leave out the days without one; when a day with clocks is missing one, hover the figure to see how many days were left out. Today's day counts up to now until you end it. A day is over once a later note exists, or a whole day after it ended.
- **`goals`**: one row per goal over the range: achieved against target (days met for a yes/no goal), the [speed](goals.md#speed) of goals whose results add up, days met, and a streak with one dot per day. A weekly, monthly or yearly goal is judged on whole periods, with a dot per period. A first row takes all goals together, or with a `filter` only the goals shown. Results and targets are summed, averaged… as each goal's **Total shows** setting says ([How results combine](goals.md#how-results-combine)). See [Goals](goals.md#goals-in-statistics).

Colors come from the task's color, then its first tag's, then the theme's palette.

## Compared with before

Each range is compared with two baselines:

- **previous**: the period right before (last week for `this-week`, the 7 days before for `last-7-days`);
- **usual**: the average of the last `compareWith` periods in which something was logged. Periods without any clock are skipped.

The table gets a **Trend** column with each row's change against usual (hover it for this period, the previous one and usual), and the summary shows the change of covered time, off time, unlogged time and how far your start and end of day moved.

A period still running is compared fairly: on the 19th, `this-month` is compared with the 1st to the 19th of earlier months. Changes are shown in neutral colors, except where a goal gives a direction: more time is green for an "at least" goal, less time for an "at most" one. `all` has nothing to compare with.

The comparison loads after the main numbers, so a large range shows its stats first.
