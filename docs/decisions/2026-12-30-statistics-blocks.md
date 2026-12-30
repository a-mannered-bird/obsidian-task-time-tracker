# Statistics blocks

Decided on 2026-12-30. To build in [Phase 55](../../PLAN.md#phase-55-statistics-blocks-engine-and-editor) to [Phase 59](../../PLAN.md#phase-59-statistics-blocks-radar-and-word-cloud).

The `task-stats` block shows five fixed things at once and is set up by hand. It is replaced by small blocks of one chart each, made and changed in a window, over one engine able to put any data on any chart that suits it. The existing stats code may be thrown away. Statistics stay in code blocks: the daily view gets no Stats tab.

## The block

- **One block is one chart.** A simple block is a short form; `series` is added only to mix data. What sits above `series` is shared, and each series adds or replaces what differs. A series is one set of data inside the chart, never a chart of its own.

  ```yaml
  chart: line
  range: last-8-weeks
  by: week
  of: '#work'
  series:
    - measure: time
    - measure: estimate
  ```

  Left aside: one measure per block (no tracked against estimated), flat lists drawing every combination (no time on `#sport` against mood), fixed reports (each new idea needs code; they become the editor's starting points). A block without `series` is a block with one: there is one grammar, and the editor always writes the shortest form.

- **`of`** names a task, a tag, a goal (`Study / cards`), a list of them, or `each task` / `each tag`. Left out, it is everything.
- **`range`** keeps its values. The arrows still step to earlier periods without changing the note.
- **`by`** is the step of a chart over time: any number of days, weeks, months or years (`2 days`, `3 weeks`). Left out, it follows the length of the range: days up to 31 days, weeks up to 6 months, months up to 3 years, then 3 months, then years. An unfinished last step is drawn faded.

## Charts

The chart's type decides whether it shows a progression or totals; `by` on a chart of totals is an error.

| Chart        | Family      | Shows                                                                                                                                                 |
| ------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `column`     | Progression | Amounts per step, stacked or grouped. Stacked keeps the hatching of shared time and the mark of covered time.                                         |
| `line`       | Progression | Trends. Smooth as an option, the curve never passing above or below the real values between two points.                                               |
| `calendar`   | Progression | A heatmap, one square per step. A goal with a target is colored by how close it got, in full once met; the rest from zero to the highest, or `scale`. |
| `bar`        | Totals      | A ranking, lying flat, the biggest first.                                                                                                             |
| `pie`        | Totals      | Shares, with a donut option.                                                                                                                          |
| `bullet`     | Totals      | Goals against their targets.                                                                                                                          |
| `number`     | Totals      | One figure and its trend.                                                                                                                             |
| `streaks`    | Totals      | One bar per streak with its dates, by length or by date, the current one highlighted.                                                                 |
| `radar`      | Totals      | A shape, for fun more than for precision.                                                                                                             |
| `word cloud` | Totals      | The words of the notes, built last.                                                                                                                   |
| `table`      | Both        | See below.                                                                                                                                            |

Left aside: gauges and donuts for goals (the Goals tab has rings, and `bullet` compares many goals in less room); an icon array (it is `calendar` on a goal); splines as a chart of their own.

## Measures

| Measure                                       | Of                                              |
| --------------------------------------------- | ----------------------------------------------- |
| `time`, `estimate`, `accuracy`, `active days` | A task, a tag or everything                     |
| `result`, `target`, `progress`                | A goal                                          |
| `speed`                                       | A goal whose results add up                     |
| `met`, `streak`                               | A goal, or perfect days                         |
| `day start`, `day end`, `day length`          | The day                                         |
| `unlogged`, `off time`                        | The day                                         |
| `mentions`                                    | The [notes](2026-12-14-task-notes.md) of a task |

- **`accuracy`** is the tracked time as a share of the estimate, over completed tasks that had one: an unfinished task would always look fast.
- **`day length`** goes from the start to the end of day. Not "available", which could read as the Plan tab's free time.
- **`mentions`** counts the days whose note holds a word, a phrase or a whole line (`text: knee`), whole words, whatever the case. `text: each line` ranks the lines that come back, which are often exact repeats as the note field suggests earlier lines.
- **`when`** limits `time` and `speed`: `alone`, `shared`, `with Walk dog`.
- **`show`** says how the days become one figure: total, average, median, highest. Without it, each measure uses its natural one (a goal, its metric's **Total shows**).
- **Averages** count every day of the range, with an option for only the days with something logged.
- **Percentages and speeds** come from the totals, never from averaging each day's figure: a 10-minute day must not weigh as much as a 5-hour one.
- **Days without data:** no tracked time is zero; a missing goal result is a gap.
- Left aside: tasks completed, number and length of sessions, formulas in tables.

## Several units on one chart

- **Each series fills the chart's height on its own scale,** from zero to its highest value, or `scale: 0..3h`. Setting both scales is the conversion between two units, said in values rather than a formula, so there is no conversion option.
- **Series of the same unit always share one scale.** Two units get an axis on each side, three or more only the values on hover or tap.
- **Small graphs stacked on one time axis** are an option, since where two lines of different units cross means nothing.
- **Stacked columns, pies and ranked bars take one unit only.**

## Comparing

- **One comparison per block,** `compare`: `previous`, `usual` (the average of the last 4 periods with logged time) or `last-year`. By default `usual` on `number` and `table`, none elsewhere. Several at once crowd a chart. The number of periods behind `usual` is no longer an option.
- **Drawn as suits the chart:** a change beside a `number`, a Trend column, a mark on `bar` and `bullet`, a faded copy (a dashed line for `usual`) on `column` and `line`, a faded shape on `radar`. Not on `pie`, `calendar`, `streaks` or the word cloud.
- **Level lines** on `column` and `line`: target, average, median, highest.
- A running period is still compared with the same part of the earlier ones.

## Tables

- **Rows are what is followed, columns the measures picked.** With `by`, one row per step and one column per series, so a long range scrolls down rather than sideways.
- **`share` and `overlap`** are columns of tables only.
- **A click on a header sorts,** and the block remembers it (`sort`).

## The editor

- **A window, never a panel in the block:** each write of the note makes Obsidian draw the block again, which would close the panel at every change.
- **Insert statistics block…** opens a gallery of starting points drawn with the user's own data. **Edit** on a block opens the same window filled in, with a live preview. Nothing is written until **Save**, so one undo takes it all back.
- **It offers only what works,** saying why an option is off, and keeps the data when the chart changes. It warns before a save that would lose YAML comments.
- **On the block,** on hover or tap: Edit, then a ⋯ menu with Copy block, Duplicate below and Delete block.
- **What one wants to find again goes in the block** (sorting, order, height); what one does while looking does not (earlier periods, zoom, tooltips). Not in `data.json`: a block has no identity there once copied or moved.

Checked on 2026-12-30 in Obsidian 1.16.2 with a throwaway plugin, not kept:

- `getSectionInfo` gives a block its lines in Live Preview, Reading view, a list and an embedded note, two identical blocks included.
- In a callout, Reading view gives the callout's lines and Live Preview nothing. There, `EditorView.findFromDOM` and `posAtDOM`, both public in CodeMirror, find the callout's line, and the block is the nth of its kind in it. Rewriting the last of four identical blocks in two callouts worked in both views.
- A text card of a canvas has no file: its blocks are read-only.

## Side by side

- **Blocks in a `[!stats]` callout make a row,** drawn without the callout's box, sharing its width and wrapping when narrow. The ⋯ menu makes and changes rows (Add chart beside, Move left, Move right, Take out of row). Live Preview gives each separate block the full width, so blocks cannot sit side by side by themselves.
- **The bottom edge drags** to set the height, kept in the block. Widths stay equal for now.

## Colors

- A series takes the color of its goal, task or tag ([Where colors come from](2026-12-04-where-colors-come-from.md)), or its own `color`.
- **The same task or tag twice** keeps its color and changes pattern: solid for the main series, an outline or dashes for what was expected (estimate, target), hatching or dots for the other variants.
- **Different tasks of one color** get shades of it, the biggest keeping the exact color. Shades are set from the block's written range, so stepping to an earlier period does not change them.
- **Seven series, the rest as Other,** in gray; `top` changes it. Tables show every row.

## Word cloud

Kept for what it evokes rather than what it measures, and built last.

- **One list of words to ignore** for all clouds, in the settings, starting from the common words of the languages chosen (Obsidian's by default). A right click or long press on a word adds it.
- **Coloring by a goal's results** is an option. A word found on fewer than three days stays gray.

## Renames

- **Renaming or merging a task, tag or metric updates the blocks naming it,** in every note, within the same run and counted in its confirmation. Deleting leaves them, showing "No data for Study".
- This reads notes other than the tracking notes, which the plugin never did: only during a rename or merge, only notes Obsidian knows to hold code blocks, and only the names inside `task-stats` blocks change. The guide says so.
- A name found nowhere is said in the block, for typos and changes made outside the plugin.

## Speed

Measured on 2026-12-30 with the existing code on made-up notes (5 years, 12 tasks a day, each with a goal, 60 tasks in all), disk reads left out: parsing 0.2 s, time per task over 5 years without goals 0.1 s, with goals 2 s over a year and 13 s over 5 years.

- Each day is worked out once, kept with its note, and shared by every chart.
- A chart computes only what it shows, once scrolled into view.
- The hourglass shows after about a third of a second.

## Old blocks

The plugin is not released and there are few blocks: no conversion. An old block says it uses the old format and offers Edit.

## Still to settle while building

- How the blocks to update are counted in a rename's confirmation, which reads no file so far.

## Settled while building Phase 55

Added 2026-12-30:

- **No name is ambiguous in `of`:** the measure says how it is read. Measures of time read a task or a tag as written, whatever it holds; only measures of goals split a goal at its last `/` and know `perfect days`.
- **`each task in #work`,** `each goal in #sport`, `each tag in Run` keep an `each` within a tag or a task, which the old block's `filter` allowed.
- **A goal without a period** means its shortest one, as in the tracker; `Run / distance @week` names another.
- **`title`** names a block; without it, the block is named after what its series share.
- **Columns stack** only when all series have the same measure, `when` and `show`, being parts of one whole. Tracked and estimated time stand side by side unless asked otherwise.
- **Natural figures:** time, estimates and unlogged time are totals; off time, the day's length, start and end are averages.
- **`accuracy`, `progress` and `speed` have no average,** only a median, highest and lowest: averaging ratios is what the rule on totals avoids.
- **`speed` with `when`** counts the days at least 80% spent that way, the rule of [Goal speed](2026-12-07-goal-speed.md).
- **A week's goal belongs to the step it ends in,** or to the last step while it runs.
- **More than two variants of one task** also get shades: hatching tells only two apart. A color chosen for an entry drawing several tasks is shared out in shades too.
- **The preview is above the options, not over them:** stuck to the top of a scrolling window, it hid the fields scrolled under it, from a keyboard too.
- **Measured on the same made-up notes:** the days worked out in 0.2 s, once; then 60 tasks over five years in 0.06 s, and five figures of each of 181 goals in 0.5 s.
