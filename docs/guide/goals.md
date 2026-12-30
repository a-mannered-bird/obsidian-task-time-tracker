# Goals

A goal is a target for a task or a tag on a given day: "at least 3h of deep work", "at most 30 minutes of social media", "run 10 km", "stretch after the run", "no snacks". Goals live in the note, as lines under their task, so each day has its own and the history stays readable.

![The Goals tab with rings for time and distance goals, one of them done](../assets/goals-tab.png)

## Kinds of goals

- **Time goals** measure the time tracked on the task that day: `3h` (at least) or `<30m` (at most). Their progress comes from the clocks; there is nothing to fill in.
- **Goals of your own** (a metric) measure anything with a number and a unit: `distance 10 km`, `pages 30`, `5k pace <5 min/km`. You record the result yourself.
- **Yes/no goals** are something to do or to avoid alongside the task: "stretched" after a run, "no snacks" in the evening. You answer them; there is no number.
- **Tag goals** are time goals over every task carrying a tag: `#work 6h`, `#leisure <2h`.

Any of them can be judged over a [week, a month or a year](#weekly-monthly-and-yearly-goals) instead of a day: "30 km a week", "stretch 3 times a week", "#work 30h a week".

A target starting with `<` is a maximum; anything else is a minimum. An "at least" goal is done once reached; an "at most" goal turns red as soon as it is over its limit, and counts as met when the day ends under it.

## The Goals tab

The Goals tab of the daily view shows one card per goal of the day, grouped by task. Each card has a ring filling up in the goal's color, its result and target as fields you can type in, and − / + buttons to step the result. Typing `+2` or `-1` adds to or takes from the value already there. A time goal's target takes `45m`, `1h30m` or just `1h30`. A goal that is done closes its ring and gets a green tint and a badge.

A blue tint means a goal is under way, neither met nor missed yet:

- a goal without a target, once it has a result;
- a weekly, monthly or yearly goal not reached yet, once the day has a result or time for it;
- an "at most" goal or a goal to avoid still within its limit. It turns green when the day ends, or for a longer goal, when the last day of its period does.

- **Add goal**, the first card, adds a goal: pick a task or a tag, then a metric (or time), then the target. A goal of your own can start without one: leave the target empty, or type only the unit for a new metric.
- **New goal…**, the first choice of the metric list, opens a form for a metric you have not used yet: its **Name** (what you typed in the list), its **Type**, **Number** or **Yes/no**, then a number goal's **Target and unit**, **Per** and **Total shows** ([How results combine](#how-results-combine)), or a yes/no goal's direction and how often.
- **Suggestions:** for every task of the day, the goals of the last day it had some are offered as faded cards, along with a weekly, monthly or yearly goal that day lacks if it was set during this period or the one before, each one the note lacks for its period: a daily goal of a task does not hide its weekly one, whose card names its period (`Run · distance · this week`). They come right below Add goal and Add tag goal, in a group of their own whose heading says how many there are; click the heading to fold the group away or open it again. Nothing is written until you accept a card; ✕ dismisses it for the day, and so does deleting the goal. Beside the heading, **Accept all** and **Reject all** act on every suggestion at once; once you have rejected some, **Reset** brings them back.
- **Filter**, beside Group by, keeps the goals and suggestions matching what you type: a task (`run`), a tag (`#sport`, for the goals of every task carrying it and the tag's own), a goal (`distance`, or `time`) or a period (`today`, `weekly`, `this month`). With several words, a goal has to match them all: `run week` shows Run's weekly goals. While you filter, the counts of Group by period are those of the goals shown; Accept all and Reject all still act on every suggestion, shown or not. The field is disabled while the day has neither goals nor suggestions.
- **Group by** shows the cards by task (the default), by first tag, side by side, or by period: Today, This week, This month, This year, each heading saying how many of its goals are reached.
- **Tags**, the last group, holds the tag goals; **Add tag goal** sits beside Add goal, whatever the grouping. Grouped by period, tag goals join their period instead.

### Days without a target

A goal of your own can go without a target on some days: you still record its result, but nothing judges it that day, so a rest day breaks no streak. Its card has no ring, only the icon, and shows the result alone (`8 km`). **Add target** in its ⋯ menu opens the target field filled with the goal's latest target: press Enter to put it back, type another one, or press Esc to stay without. To remove a target, choose **Remove target** in the card's ⋯ menu, or clear the field or type `0`. A limit of `<0` ("no snacks") stays a limit. Time and tag goals always have a target.

Each card's ⋯ menu has two parts: what all the goals of the metric share, then what belongs to this goal alone. On a `distance` goal:

| Entry                            | What it changes                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Color of distance goals…**     | Every distance goal, whatever the task                                                                |
| **Show in goal manager**         | Opens [Manage goals](task-management.md#goals) on that metric                                         |
| **Goal sound…**                  | This task's distance goal, on every day                                                               |
| **Leave out of perfect days**    | This task's distance goal, on every day; not on a weekly, monthly or yearly goal, never part of a day |
| **Hide goal bar in tracker**     | This task's distance goal, on every day; not on a yes/no goal, nor without a target                   |
| **Add target**                   | The goal of this note gets its latest target back, or the one you type                                |
| **Remove target**                | The goal of this note keeps its result, without a target                                              |
| **Delete goal (this note only)** | The goal of this note; other days keep theirs                                                         |

On a time or tag goal, **Goal warnings…** follows **Goal sound…**: [its own warnings](#warnings-before-the-limit), on every day. On a tag goal, the first part holds the tag's color.

The icon inside the ring is a button that changes the [icon](task-management.md#icons) of every goal of that metric; a task's time goals always keep theirs. A warning triangle means the metric has several units or a name close to another's; click it to see it in [Manage goals](task-management.md#warnings).

### Speed

A goal whose results add up (cards, pages, km: its **Total shows** is "Sum of results", see [How results combine](#how-results-combine)) shows its speed beside its values once it has a result and time tracked on its task: `60/h` for 60 cards in an hour. It is always per hour, so one day compares with the next, and it keeps changing while the task's clock runs. Goals that are already a level or a rate (a pace in `min/km`, a weight, a mood), time goals and yes/no goals have none.

Hover or tap the speed to see where it comes from and how it compares with your last 30 days, split by how you spent them:

```
60 cards in 1h 00m of tracked time
Today:
40m alone
20m alongside "Walk dog"
Last 30 days:
100 cards/h on days you focused on this task alone (12 days)
50 cards/h on days you mainly did it alongside "Walk dog" (4 days)
70 cards/h on other days (3 days)
```

A day counts as one you focused on the task alone, or mainly did it alongside another task, when at least 80% of the task's time that day was spent that way; the rest are the other days. Two tasks running alongside at once count as a way of their own: alongside "Podcast" and "Walk dog". The number of days tells you how much to trust each figure.

A [weekly, monthly or yearly goal](#weekly-monthly-and-yearly-goals) shows the speed of its period so far, beside the period's total, from the days with both a result and tracked time.

### Yes/no goals

A yes/no goal's card keeps the ring, but its − and + buttons become a cross and a check, shown like them when you move the mouse over the goal, reach it with the keyboard or tap it. They answer by outcome, so the check always means the goal is met:

| Goal                          | ✓        | ✕            | Not answered yet                                 |
| ----------------------------- | -------- | ------------ | ------------------------------------------------ |
| Something to do: stretched    | **Done** | **Not done** | **Not yet**: missed once the day is over         |
| Something to avoid: no snacks | **Kept** | **Slipped**  | **On track**: kept once the day is over, quietly |

The answer shows under the ring, and its button stays highlighted; click it again to clear the answer. **Done** and **Kept** mark the goal reached and play the chime at once. **Slipped** turns the card red and plays the "over the limit" sound, like a limit going over. Since a goal to avoid counts as kept when the day ends without an answer, you only need to record the slip, and it never holds back **All goals reached** unless it slipped.

To add one, pick **New goal…** in **Add goal** or **Set goal…**, set **Type** to **Yes/no**, then **Goal** to **Do it** or **Avoid it**. Picking a yes/no goal you already have opens a shorter form, without its name and type: **Goal**, with its last direction selected, and **How often**. To turn a goal to do into one to avoid, or back, delete it and add the other. A yes/no goal has no unit, and its ⋯ menu has no **Remove target**.

### Weekly, monthly and yearly goals

A goal can count over a week, a month or a year: "run 30 km a week", "10h of piano a month", "read 20 books a year". You still record a result each day; the goal adds the days up. Weeks start on Monday, or on the day set in **First day of the week** in the settings.

![A weekly distance goal: 10 km recorded today, and the week's total past its target of 30](../assets/period-goal.png)

- **Adding one:** in **Add goal**, **Set goal…** and **Set tag goal…**, choose the period in **Per** under the target: Day, Week, Month or Year (for a new yes/no goal, in **How often**). It starts on the period the goal had last time.
- **The card** shows the period so far, up to the note's day, on two lines. The first, after a calendar icon, is the period's total and its target: `22 / 30 km`; a metric that averages says so, `avg 7.1 / 7`. The second, after a sun, is that day's result, which − / + and typing change. Hover an icon to see what its line counts. On a past note, the card shows the week as it stood that day, never later days.
- **The ring** shows the period in two tones: the earlier days in a muted color, the note's day in the goal's full color. A reached goal's ring is all in the full color. On a limit, the part that day used up shows faintly after what is left.
- **The pace:** an even pace by Wednesday is three sevenths of the week, and a thin gray arc just inside the ring runs that far: a fill shorter than the arc is behind (a limit's ring, which shows what is left, should stay longer than its arc). The arc goes once the goal is reached. When the total falls behind it (or a limit uses more than it), the period's line turns to the warning color. Hover the ring or the calendar icon for `22 km of 30 km · on pace (expected 13 km)` or `behind pace by 4 km`. Averages have no pace.
- **Reached:** the goal shows as reached and chimes the moment the period's total crosses its target, and stays done on the following days. A time or tag goal crossed by its clocks also gets a notice, `Goal reached this week`, as a daily one does. A limit turns red as soon as the period goes over it, and counts as kept once the period ends.
- **A daily and a weekly goal together:** a task can have both, like "at least 5 km a run, 30 km a week". The day's result is recorded once and counts for both.
- **Changing the target** during the week: the latest one counts for the whole week. To change a goal from daily to weekly, add the weekly goal and delete the daily one.
- **Streaks** count weeks (months, years) in a row; the week still running counts once it is met and never breaks a streak.
- **All goals reached** is about the day, so weekly, monthly and yearly goals are left out of it: reaching one has its own sound and notice, and doesn't celebrate the day again.

A **yes/no goal** can count days instead: after **Do it** or **Avoid it**, **How often** offers **Every day**, **Days per week**, **Days per month** and **Days per year**. "Stretch 3 times a week" is done on the third day answered **Done**; its ring has one segment per day and its title counts them, `stretched · 2 of 3 this week`. A goal to avoid takes the slips allowed: "no snacks, 2 slips a week" turns red on the third slip. A day left unanswered counts neither way.

### In the tracker

Each goal also shows as a thin bar under its task in the [Tracker tab](tracking.md#goals-in-the-tracker). Hover it for the numbers and the [speed](#speed); click it to record a result, or click its icon to open the card on the Goals tab. Yes/no goals don't show in the tracker. A number goal whose total is the latest, lowest or highest result starts with its bar hidden: uncheck **Hide goal bar in tracker** in its ⋯ menu to show it. A metric with goals for several periods shows one bar, the shortest period's, whose tooltip adds the others: `distance · 10 / 5 km · 100% · this week 22 / 30 km`; a period's bar marks where an even pace would be. The bar shows the new result, without a notice; the **Record goal result…** command, which works with the daily view closed, confirms it with one, ending with the day's speed. A goal without a target that day shows as a dotted line, which records a result all the same.

### Results asked when you tick

When you tick a task from the plugin (its checkbox, Done, a "tick" command, End day), the plugin asks for the result of each of its goals not reached yet, one after another. A weekly, monthly or yearly goal is asked for the day's result while the day has none, its prompt showing where the period stands: `Run · distance (this week 22 / 30 km)`. Dismiss a prompt to skip that goal. Every yes/no goal not answered yet is asked too, goals to avoid included, in case you forgot a slip: its prompt has the same two buttons as the card. If the task is set to [always ask for its note](tracking.md#notes), the note comes first. End day lists the goals still without a result in its confirmation; a goal to avoid is marked "counts as kept if left".

### Streaks and sounds

A goal reaching its target shows its streak, a flame with the number of days in a row it was reached (weeks, months or years for a longer goal), and plays a short chime. A streak longer than any before it, once your best was at least 3, shows a crown instead of the flame; equalling your best is not enough. Days without the goal are skipped, so a day off does not end its streak (nor does a week without a weekly goal); turn off **Skip days without goal in streaks** in the [settings](settings.md#goals) to have them end it. A goal going over its limit plays two falling notes. A time or tag goal crossed by its clocks also shows a notice naming it, starting with the goal's own icon in its color; a target you change on its card does not, as the ring already shows it.

#### Warnings before the limit

While the clock of a time goal runs, the goal can warn you before it crosses: a notice such as "5m left: **Social media** · 25m of at most 30m." and a sound of its own, **Limit near** (a soft double tick) or **Almost there** (a short rising pip). By default, every "at most" goal warns 5 minutes before its limit and "at least" goals don't warn; tag goals warn like the others. You set the warnings in [Settings](settings.md#goals): the buttons of **Warnings before a limit** and **Warnings before a target** name the warnings of each and open them, as many as you like, in minutes before, or as a share of the goal (at 80% of it, say), with their sound under **Sound**. Nothing changes until you click **Save**.

A goal starting its clock with less time left than a warning tells you at once. When several warnings are passed together (Obsidian was closed, or your computer asleep), you get the nearest one only. A change you make yourself, such as lowering a limit, doesn't warn, as you see the numbers; the next warning still comes as the clock runs. Each warning is given once a day, and again if the time left goes back above it.

A goal can have warnings of its own: **Goal warnings…** in its card's ⋯ menu. **Default (…)** follows the settings, named as they are now; **No warnings** silences that goal alone; **Custom** gives it its own list, which replaces the settings' rather than adding to them. **Sound** there picks the goal's own warning sound, its kind's by default. Nothing changes until you click **Save**.

The notice's figures follow the time. It stays until you dismiss it, its goal crosses, or its clock stops. On a limit, **Stop clock** stops the clocks counting toward it (for a tag goal, every running task with that tag); undo it like any stop.

While Obsidian is in the background, warnings, goals reached and goals over their limit also show as your system's notifications, so you see them from another app; click one to come back to Obsidian. Turn **Show system notifications** off in [Settings](settings.md#goals) if you'd rather not. Your system may ask once whether Obsidian can send notifications.

#### Choosing the sounds

Under **Play sounds** in [Settings](settings.md#goals), each kind of sound has its own button: **Goal reached**, **Over the limit**, and **All goals reached** (shown while the celebration is on). The warnings' sounds are set with the warnings, those of the [Plan tab](plan.md#notices-while-you-work) included. The button opens the list of sounds, grouped into success, celebration and warning sounds, with the group made for that kind first; you can still pick any of them. Click a sound to select it and hear it, or its play button to only listen. **No sound** mutes that kind alone. Nothing changes until you click **Save**.

A goal can have a sound of its own: **Goal sound…** in its card's ⋯ menu opens the same list, with **Default (…)** first, naming the sound its kind has now; the goal keeps following that kind until you pick something else. A goal with its own sound plays it even when its kind is set to **No sound**, and **No sound** in its menu mutes that goal alone.

#### Your own sounds

**Add custom sound…**, at the bottom of the list, adds an audio file of your vault not in the list yet (MP3, WAV, M4A, OGG, FLAC…), or one from your device with **Import from this device…**, which copies it into your attachment folder. It is added to the list at once, for every kind and every goal, and synced with your vault. A file you rename or move inside Obsidian keeps its sound. Files over 10 MB can't be added, longer sounds play their first 10 seconds, and each one is brought to about the loudness of the built-in sounds.

The bin button next to a sound takes it off the list; the file stays in your vault. If the sound is in use, you are told where first: the kinds using it go back to their default sound, the goals to their kind's.

A sound whose file isn't there (deleted, or not synced to this device yet) shows a warning sign; click its name to choose another file, which mends every kind and goal using it. When such a sound should play, another plays instead (the goal's kind's, or the built-in default) and a notice offers **Replace…**.

When several goals cross at once, you hear one sound: a goal over its limit wins over a goal reached, unless it has no sound. Among goals of the same kind, one with a sound of its own wins over those following their kind. When the last goal of the day is celebrated, the celebration's sound plays instead of the goal's; if the celebration has no sound, the goal's plays.

A new sound always cuts off the one still playing, so sounds never pile up.

**Volume** sets the loudness of every sound, and plays the goal reached sound when you change it. Turning **Play sounds** off silences everything and keeps your choices.

#### On several devices

If you sync your vault, each device only tells you what happens on it: a goal its own clock reaches, a result you type there. A note arriving from another device updates the goals without a sound or a notice, since that device already told you, and a warning closes when its clock was stopped elsewhere.

When Obsidian starts, or your device wakes up, the sounds and notices wait until your vault stops changing for a few seconds, so they don't come from notes not synced yet, such as a clock still running here that you stopped on your computer. Anything you do in the meantime ends the wait.

Then a notice tells you about each time limit you went over while the device was off or asleep, with the time it happened: "Over the limit at 14:20: **Social media** · 45m for at most 30m." A limit over a week, a month or a year counts its other days too, and names the day when it wasn't today: "Over this week's limit yesterday at 14:20".

A time goal reached in the meantime is told the same way if the clock that reached it still runs: "Goal reached at 11:05: **Deep work** · 2h." If that clock was stopped since, the goal only shows in the Goals tab, as the device where you stopped it already told you. When it completed your day, you get the celebration instead: see [All goals reached](#all-goals-reached).

These notices make no sound. A device that was off can tell you about a goal or a limit another device already announced.

### All goals reached

Reaching the last goal of the day is celebrated: confetti in your goals' colors, a fanfare, and a notice. The Goals tab scrolls up to a banner with a medal, which stays for as long as it is true. Under the medal are the icons of the goals you reached, each shown once; hover or tap one for the goals it stands for. Below come your last seven days and your streak of perfect days, the days in a row with all goals reached:

- a day with a goal missed or a limit broken ends the streak; its circle is filled by the share of its goals you reached;
- days without goals, a plain green circle, are skipped, so a weekend off does not end it;
- today counts at once, with a dashed outline while a limit can still be broken;
- a streak longer than any before it, once your best was at least 3, gets a crown and "Your longest streak"; the notice of the day you beat it says so.

Hover or tap a day for its result.

![The Goals tab once all the goals of the day are reached](../assets/all-goals-reached.png)

What to know about the celebration:

- Every goal with a target counts, tag goals included. One goal is enough.
- A goal you don't want to hold your days back, such as a stretch target, can stay out of it: choose **Leave out of perfect days** in its card's ⋯ menu. It keeps its ring, sound and own streak, but the celebration, the banner and the streak of perfect days no longer wait for it, on every day, past ones included. Choose it again to count it back in.
- "At most" goals only have to be under their limit so far; the banner reminds you to stay there. On a day with nothing but limits, the celebration comes when you end the day under them. Otherwise ending the day does not celebrate again.
- Add a goal afterwards and reach it, and it is celebrated again.
- With the Goals tab in view, the celebration waits until you stop clicking there, and there is no notice. Anywhere else, the notice's **See it** button opens the banner; the notice closes by itself after a few seconds.
- If a clock still running reached your last goal while Obsidian was closed or your device asleep, the celebration comes when you are back, even past midnight. If you stopped that clock on another device, it doesn't.
- Confetti waits until you are back in Obsidian, and is left out when your system asks for reduced motion.

**Celebrate when all goals are reached**, in [Settings](settings.md#goals), turns it off.

## Goal lines in the note

The Goals tab, the tracker bars and the commands write goals for you. In the note, they are lines under the task line, before its clocks:

```markdown
- [ ] Deep work #work
      goal: 3h
      clock: 09:00 - 11:15
- [x] Run #sport
      goal: distance 10/10 km
- [ ] Social media
      goal: <30m
```

The format is `goal: <metric> <result>/<target> <unit>`:

- the **metric** is the text before the first number; when its name contains a digit, end it with a colon: `goal: 5k pace: 5.2/<5 min/km`;
- the **result** and the **target** are optional numbers, with `.` or `,` as decimal separator; for a **yes/no goal**, they are `yes` or `no`, without a unit: `goal: stretched yes/yes` is done, `goal: snacks /no` is "no snacks", not answered yet, and `goal: snacks yes/no` slipped;
- the **unit** is free text, kept as written and never converted;
- a **time goal** has no metric and a duration with `h` or `m`: `goal: 1h30m`. Its result comes from the clocks and is never written;
- a **period** at the end judges the goal over a week, a month or a year: `goal: distance /30 km @week`, `goal: 10h @month`. A yes/no goal can count days before it: `goal: stretched /yes 3x @week`, `goal: snacks /no 2x @week` for two slips allowed. When a task has a daily and a weekly goal of one metric, the day's result is written on the daily line.

A metric name cannot end with the word `yes` or `no`, which would read as an answer.

Tag goals go in the note's frontmatter:

```yaml
tag_goals:
  - '#work 6h'
  - '#work 30h @week'
  - '#leisure <2h'
```

A task line the plugin adds to a note brings the targets of that task's most recent goals with it. Lines already in a note are never rewritten, and goals from your note template win.

## Tag goals

A tag goal counts the time covered by every task carrying the tag that day; two of those tasks running at once count once. Add one from the Tags group of the Goals tab, or with **Set tag goal…**. Its card uses the tag's icon and color, set in [Manage tags](task-management.md#tags).

## Metric settings

Each metric has settings shared by all its goals: a color, an icon (except time, whose icon is fixed for tasks), and [how its results combine](#how-results-combine). They are edited in **Manage goals** ([Task management](task-management.md#goals); the color, icon and unit also from a goal's card), where a metric can also be renamed, merged with another one or deleted across all notes.

## How results combine

You run 5, 8 and 6 km this week: your distance is the sum, 19 km. But paces of 5.6, 5.4 and 5.2 min/km do not add up to 16.2: there you want the average, 5.4 min/km. **Total shows**, in **Manage goals**, sets this for each metric; a new goal's form asks it too. Its menu in **Manage goals** shows the total each option would give:

| Total shows    | What you get                               | Good for                          |
| -------------- | ------------------------------------------ | --------------------------------- |
| Sum of results | Everything added up                        | Distance, pages, glasses of water |
| Average result | The average, each result counting the same | Pace, speed, a mood score         |
| Latest result  | The most recent one                        | Body weight, the page you are on  |
| Lowest result  | The smallest one                           | Best time, resting heart rate     |
| Highest result | The largest one                            | Heaviest lift, longest run        |

Until you choose, units with a `/` (`min/km`, `pages/day`) show the average and all others the sum. Units such as `kg`, `bpm` or `%` are therefore summed: pick another option for them.

The choice applies to:

- the **Total** column of **Manage goals**;
- the Goals table of your [statistics](#goals-in-statistics), for results and targets alike: 5, 8 and 6 km against 6 km a day show as 19 of 18 km;
- merges and unit changes that leave a task with two goals of the same metric and unit on one day: they become one goal.

You can change it at any time: totals and statistics follow, and your notes stay as they are. Only merges and unit changes write the combined result into your notes, so check the setting before you run one.

Time goals have no such setting: statistics add up their time. Neither have yes/no goals: two answers of one goal on the same day combine as yes if either says yes, so stretching once is enough, and a snack on either line is a slip.

## Goals in statistics

The `goals` metric of a [`task-stats` block](stats.md) adds a Goals table: each goal's result against its target over the range, the share of the target, its [speed](#speed) once a goal has one, the days it was met, and a streak with one dot per day (met, missed, no goal; today's dot stays pending). Rows of the main table with a time goal also show how much of it was reached.

Days without a target count apart: the result against the target and the share only take the days that had one, and a day without one shows as "no goal" in the streak. When those days recorded results, the row adds the total of every day: "19 / 18 km · 27 km in all". Hover it for the part from days without a target.

The **Speed** column counts the days with both a result and tracked time. Hover a speed to see it split by how you spent those days: those you focused on the task alone, those you mainly did it alongside another task, and the other days. A speed with nothing to split, every day spent the same way, has no tooltip.

A yes/no goal's row counts days: "5 of 7 days" met, with "yes on 9 days in all" when days without a target recorded an answer.

A weekly, monthly or yearly goal has a row of its own, beside the daily goal of the same metric. Its row judges every period the range touches whole, even the days outside the range: "This month" on the 10th still judges the week that began in the previous month, and the week still running. Hover **Met** for the periods judged. The row adds up the periods' totals against their targets, "92 / 120 km · 4 weeks" (a yes/no goal counts its days, "5 of 6 days · 2 weeks"), **Met** counts periods ("3 / 4 weeks"), the streak has one dot per period, and the trend compares the periods met. A task's time in the main table shows the time goal of its shortest period.

Once the table has two goals or more, its first row, **All goals**, takes them together: how many were reached of those set, and the days all of them were. The next one, **Perfect days**, counts days rather than goals: the days with all of their goals reached out of the days with goals ("4 of 7 days"), leaving out the goals left out of perfect days, as the Goals tab's streak does. In a block with a `filter` the first row is called **All goals shown** and only judges the goals of that block, and there is no Perfect days row: a day can have all its `#sport` goals reached and still miss another.

## Commands

| Command                         | What it does                                                        |
| ------------------------------- | ------------------------------------------------------------------- |
| Set goal…                       | Pick a task, a metric (or **New goal…**) and a target.              |
| Record goal result…             | Pick a task and one of its goals, and type the result or answer it. |
| Set tag goal…                   | Pick a tag and type its time target.                                |
| Accept all goal suggestions     | Add every suggested goal of the day.                                |
| Reject all goal suggestions     | Dismiss every suggested goal of the day.                            |
| Reset rejected goal suggestions | Bring back the suggestions rejected for the day.                    |
