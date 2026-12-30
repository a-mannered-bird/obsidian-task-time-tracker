# Statistics

Statistics live in your notes as small blocks of one chart each. Put a few in a weekly review, a project note or a dashboard: they are drawn from your tracking notes, and follow them as they change.

![A review note with a figure, the time per task and day, and a goal over time](../assets/stats-blocks.png)

## Adding a block

Place the cursor where you want the chart, and run the command **Insert statistics block…**. It opens a gallery of charts drawn from your own notes. Pick the one that comes closest to what you want to know, change it if you need to, then click **Insert**.

![The gallery of charts to start from](../assets/stats-gallery.png)

In Reading view, where there is no cursor, the block goes at the end of the note.

## Changing a block

Move the pointer over a block, or tap it, for its buttons:

- the **pencil** opens the editor;
- the **⋯ menu** has **Copy block**, to paste it in another note, **Duplicate below** and **Delete block**.

The editor shows the chart above its options, and redraws it with every change. Nothing is written in your note until you click **Save**. The notice that follows has an **Undo** button, and so does every other change of a block.

![The editor: the chart, and the options below it](../assets/stats-editor.png)

- **Chart type:** switching keeps your data wherever the new chart can show it.
- **Title:** left empty, the block names itself after what it shows.
- **Range:** a named period, the **Last…** days, weeks, months or years, or two dates.
- **Split by:** how long each step of a chart is. **Automatic** follows the range: days up to a month, weeks up to six months, months up to three years.
- **Compare with:** see [Compared with before](#compared-with-before).
- **Data:** what the chart shows. **Add data** puts another set beside the first, such as the time you estimated beside the time you tracked.
- **More options:** the style, how many tasks to show, lines across the chart, and how averages count.

## Charts

- **Columns** show amounts per day, week or month. Several tasks or tags stack on top of each other; different measures stand side by side.
- **Line** shows how something moves. A day without a result leaves a gap, since not recording a mood is not a mood of zero.
- **Number** shows one figure, or a few next to each other.
- **Table** has a row per task, tag or goal and a column per measure. With **Rows** set to **Days, weeks or months**, it becomes a time sheet. Click a header to sort; the block remembers it.

Hover a chart, or tap it, to read a step. The step still running is drawn lighter, so that this week does not look like a collapse. When tasks ran at the same time, their shared part is hatched and a black mark shows the time really covered.

The arrows beside the dates step to earlier periods. They only change what you see: the block is back on its range when you reopen the note.

A chart shows its 7 biggest tasks, tags or goals, the rest together as **Other**. A table shows them all.

## What you can measure

| Measure         | What it is                                                                        | Of                         |
| --------------- | --------------------------------------------------------------------------------- | -------------------------- |
| **Time**        | Time tracked. Tasks running at the same time count once.                          | Tasks, tags, or everything |
| **Estimate**    | Time estimated in the [Plan tab](plan.md).                                        | Tasks, tags, or everything |
| **Accuracy**    | Time tracked as a share of the estimate, over completed tasks that had one.       | Tasks, tags, or everything |
| **Active days** | Days with any time tracked.                                                       | Tasks, tags, or everything |
| **Result**      | What you recorded, combined as [Total shows](goals.md#how-results-combine) says.  | Goals                      |
| **Target**      | What you aimed for.                                                               | Goals                      |
| **Progress**    | The result as a share of the target.                                              | Goals                      |
| **Speed**       | Results per hour tracked. See [Speed](goals.md#speed).                            | Goals that add up          |
| **Met**         | How often the target was reached.                                                 | Goals, perfect days        |
| **Streak**      | Times in a row it was reached, now or at its longest.                             | Goals, perfect days        |
| **Unlogged**    | Time inside your day with no clock running.                                       | The day                    |
| **Off time**    | Time between the end of a day and the start of the next.                          | The day                    |
| **Day length**  | Time between the start and the end of your day.                                   | The day                    |
| **Day start**   | When your day started.                                                            | The day                    |
| **Day end**     | When your day ended.                                                              | The day                    |
| **Share**       | Part of all the time you logged. Tables only.                                     | Tasks, tags, or everything |
| **Overlap**     | Part of its time shared with other tasks. Tables only; hover it to see with whom. | Tasks, tags, or everything |

Each set of data has a few settings of its own:

- **Of** says what it follows: one or several tasks, tags or goals. **each task**, **each tag** and **each goal** draw all those of the period, and **each task in #work** only those of a tag. Left empty, it is everything.
- **When** keeps the time spent **Alone**, **Shared with other tasks**, or shared with one task or tag. For a speed, it keeps the days mostly spent that way (80% of the time or more).
- **Show** picks the total, the average, the median, or the highest or lowest day.
- **Scale** sets the ends of its axis, as in `0..3h`.
- **Its color**, the round button, is its task's, tag's or goal's until you choose another.

Averages count every day of the period. **Count only days with something logged**, in **More options**, leaves out the others. Percentages and speeds are worked out from totals, so a 10-minute day does not weigh as much as a 5-hour one.

A past day without a start or an end is left out of the figures that need it. [Task management](task-management.md#warnings) can list those days.

### Different units on one chart

Hours of sport and a mood out of 10 can share a line chart: each fills its height on its own scale, one axis on the left and one on the right. Set **Scale** on both, `0..3h` and `0..10`, to say what "full" means for each.

What to look for is whether the lines rise and fall together. Where they cross means nothing, as it depends on the scales. **One small graph each, stacked**, in **More options**, avoids the question.

## Compared with before

A block can be compared with one earlier period:

- **Previous period:** the one right before.
- **Usual level:** the average of the last four periods with something logged.
- **Last year:** the same dates a year earlier.

Numbers show the change, tables add a **Trend** column, and charts draw the earlier period faded behind the shown one, or a dashed line for the usual level.

A period still running is compared with the same part of the earlier ones: on the 19th, this month is held against the 1st to the 19th. Changes are neutral, except where a goal says which way is better: those turn green.

## The block in the note

You never need to write a block by hand; this is what the editor writes, for the curious and for small fixes.

````markdown
```task-stats
chart: line
range: last-8-weeks
by: week
of: '#work'
series:
  - measure: time
  - measure: estimate
compare: usual
```
````

A block with a single set of data has no `series`: its `measure`, `of`, `when`, `show`, `scale` and `color` are written directly. With several, what stands above `series` is shared by all of them.

| Option          | Values                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chart`         | `column`, `line`, `number`, `table`                                                                                                                                               |
| `range`         | `today`, `yesterday`, `this-week`, `last-week`, `this-month`, `last-month`, `this-year`, `last-year`, `all`, a window like `last-90-days`, or two dates: `2026-08-01..2026-08-16` |
| `by`            | `day`, `week`, `month`, `year`, a number of them like `2 days`, or `auto`. On a table, it makes a time sheet.                                                                     |
| `measure`       | A measure of the table above, in lower case: `time`, `active days`…                                                                                                               |
| `of`            | A task, a tag in quotes (`'#work'`), a goal (`Run / distance`, `Run / distance @week`, `'#work / time'`), `perfect days`, `each task`, `each goal in Run`… or a list of them      |
| `when`          | `alone`, `shared`, `with Walk dog`                                                                                                                                                |
| `show`          | `total`, `average`, `median`, `highest`, `lowest`                                                                                                                                 |
| `scale`         | `0..3h`, `06:00..10:00`, `0..10`                                                                                                                                                  |
| `color`         | A color in quotes: `'#ff8800'`                                                                                                                                                    |
| `style`         | `stacked` or `grouped` columns, `straight` or `smooth` lines                                                                                                                      |
| `panels`        | `true` for one small graph each                                                                                                                                                   |
| `compare`       | `previous`, `usual`, `last-year`, `none`                                                                                                                                          |
| `lines`         | `target`, `average`, `median`, `highest`, or a list of them                                                                                                                       |
| `top`           | How many to show before **Other**, or `all`                                                                                                                                       |
| `skipEmptyDays` | `true` to average only the days with something logged                                                                                                                             |
| `sort`          | A column of a table: `time, highest first`                                                                                                                                        |
| `title`         | Any text                                                                                                                                                                          |

A block with a mistake says what to fix, and its **Edit** button opens the editor with what could be read. Saving from the editor tidies the block, and removes comments written in it; it warns you first.

A block inside a text card of a canvas is drawn, but can only be changed in the card's text. Put it in a note, and that note on the canvas, to edit it like any other.

## Commands

| Command                  | What it does                                                |
| ------------------------ | ----------------------------------------------------------- |
| Insert statistics block… | Pick a chart in the gallery and add it where the cursor is. |
