# Plan

The **Plan** tab of the daily view answers one question: how much will you do today, and does it fit? You give each task an **estimate**, the time you expect it to take today, and the tab shows them against the time your day has, the time already gone and the time you spent.

![The Plan tab: an hourglass with the estimates left above, the time spent below, and the running task's sand falling](../assets/plan-tab.png)

It is not a calendar: nothing says when a task happens, only how long.

## The hourglass

The tab is one big hourglass, filling the view.

- **The top half holds what is left of your estimates**, one layer of sand per task, in the task's color. Tasks whose clock runs lie at the bottom, by the neck.
- **The bottom half holds the time you spent today**, by task, against its estimate: `1h 30m of 1h`. A tag at the right of the layer tells how far it missed it: `+30m` or `−15m`. **Show accuracy in percent**, the first button at the top right, turns the tags into a share of the estimate, `+50%` or `−25%`; press it again for minutes. The choice is remembered. Time left counts as a miss only once the task is ticked or the day is over. An estimate met to the minute then earns a golden badge with a tick instead of a tag. Time with no clock running is gray, **Untracked**.
- **The Estimate line** runs along the tasks with an estimate, which lie together, above the ones without. It stands at the right edge of the glass: a layer's sand is bright as far as the time spent goes, dimmed after it (paler, on a dark color), and reaches the edge when the estimate is used up. When a task goes over its estimate, the line moves left, for all tasks alike, and the bright sand of that task passes it. **Stripes** mark the gap between the time spent and the estimate: left of the line, the time missing; right of it, the time over. Their width is a share of the estimate, so 30 minutes over a short estimate make wider stripes than over a long one. It moves no further than the middle, for a task at twice its estimate or more.
- **Tasks run at the same time share the room**, so the sand never rises above the time gone. Each layer still tells its task's full time, with the time its height stands for below it, or beside it in a thin layer: `2h 00m of 2h`, `drawn as 1h 00m`. Hover over **drawn as**, or tap it, to see which tasks ran alongside, and for how long.
- **The dashed line across the top half is now.** It comes down the top half as the day goes: above it, the time already gone, as the empty part of the bottom half is the time left in your day. Between the line and the sand is free time. Sand above the line does not fit in what is left of your day: it is hatched red, with how much is over.
- **While a clock runs, its sand falls** through the neck. A running task without an estimate, or past it, has no layer above: its sand fills only the funnel over the neck, with its name. With several clocks running, each task has its own strand of sand, side by side through a wider neck. While no clock runs, the gray sand of untracked time falls instead. Sand keeps falling past your estimated end of day, until [the day has ended](#when-the-day-has-ended).

The top row shows the day's start and end. They come from your note when it has them, otherwise from your usual start and end on that weekday, or 09:00 and 18:00 while your notes have none. If your day starts after its usual end, or hasn't started by then, the tab gives it two hours. It also gives two more, once, to a day already past 18:00 while your notes have no end of day to go by. Change the end of day in its field to plan with another one today, in the tab only: your note's end of day is not changed. The tab remembers it, even after you restart Obsidian, until the day is over or you set the end of day in your note. A time before the start is the next day's. The round arrow that then appears beside the field brings back the end your day had without it. You can [undo](undo-redo.md) both, like your other changes.

The first time you open the tab, it may take a moment to read your notes: an hourglass fills up meanwhile, with tips to read.

## Planning a task

Type in **Plan a task…** at the top to find any task of your notes, or to create one. Beside each, "usually 45m" is the time you usually spend on it on this weekday, going by the days you did it mostly on its own. Pick one and confirm its estimate, filled in with that usual time (or 30 minutes without any, or the estimate it already has): the task is added to the note if it is not there yet, with its estimate.

## Changing estimates

- **Type a new one** in the layer's label, "1h 05m of 2h30m": click the second time and enter `45m`, `1h30m` (or just `1h30`), or `+15m` to add to it.

- **Drag the top edge of a layer** up or down; its label follows as you drag. On a touch screen, hold the edge for a moment first: a swipe scrolls. With the keyboard, focus the edge and use the arrow keys (Shift for 15 minutes).
- **The ⋯ button** on a layer of the top bulb, or a right-click on it, offers:
  - **Complete task**: tick the task, stopping its clock if it runs (not on a day to come);
  - **Show task tracker**: go to the task's row in the [Tracker tab](tracking.md), which pulses to stand out;
  - **Migrate estimate…**: move the estimate to another task you pick or create, added to what that task already has;
  - **Move to tomorrow**: move what is left of the estimate to the [next day](#planning-the-next-days);
  - **Estimate warnings…**: see [Notices while you work](#notices-while-you-work);
  - **Show estimate line**: open your note at that line;
  - **Delete estimate**.

**Compress empty space**, the button before the zoom buttons, makes room without zooming: the time gone, the free time and the time left each shrink to a thin row, still telling how long they are, and your tasks take the rest of the hourglass, often twice as tall or more. The two halves then differ in height, but an hour of sand is as tall in both. Press it again, now **Show empty space to scale**, to go back. The choice is remembered.

![The same hourglass compressed: thin rows for the time gone, free and left, taller layers for the tasks](../assets/plan-tab-compressed.png)

A thin layer shows its name and amount on one line, without the controls, and a thinner one shows nothing; **zoom** to make room, until even a 1-minute task has its name: the − and + buttons at the top right, Ctrl or ⌘ with the scroll wheel, or a pinch on a trackpad or a touch screen. **Fit the day** shows the whole hourglass again. Each note remembers its own zoom and scroll; one you never zoomed opens on the whole day. Every change can be undone.

## Suggestions

**Suggestions** at the bottom lists tasks to plan, each with an estimate:

1. the tasks of your note without an estimate, those with a daily goal first, then weekly, monthly and yearly ones, time goals before other goals;
2. tasks behind on a weekly, monthly or yearly goal;
3. tasks you usually do on this weekday.

Before its day begins, a note first gets what is left of the [day before](#planning-the-next-days).

The estimate offered is the time you usually spend on the task on that weekday, going only by the days you did it mostly on its own (at least 80% of its time with no other clock running), raised to what its goals need: a daily time goal's target, today's share of a weekly or monthly time goal, or the time a goal of your own needs at your usual speed. A limit (`goal: <45m`) caps it. Without a usual time or a goal, it is 30 minutes.

Beside each name is the estimate. The line below says why it is suggested: a checklist for a task of your note, a falling line for a goal behind, a light bulb for a task usual on this weekday. After it comes what the estimate is based on: your shortest and longest usual times, or a goal; nothing when there is neither. Click the estimate to type another, and press Enter (the done key of a phone's keyboard) to add the task with it; it is forgotten if you close the suggestions without adding the task.

The **+** button plans a task with the estimate shown, adding it to the note if it is not there yet, and its layer pulses in the hourglass (in the bottom half when you already spent that time), which scrolls and zooms to show it above the suggestions; the **×** [ignores it](#ignoring-suggestions-and-warnings). **Accept all** adds every suggestion. Press anywhere outside the suggestions or the warnings to close them. The question mark beside either title says what the list is for.

## Warnings

**Warnings** at the bottom lists where the plan and your day or goals disagree, each with a button that fixes it where it can, the hourglass then moving to the layer it changed:

- the estimates left are more than the time left in the day: **Shorten estimates** or **End day later** (see [below](#when-the-day-is-too-short));
- a [tag goal](goals.md) won't be reached with the time tracked on its tasks and what is left of their estimates; for a weekly, monthly or yearly one, today's share of it: **Edit estimates** puts the tag in **Plan a task…**, which lists its tasks, so you can plan one or change its estimate;
- a daily time goal is above its task's estimate: **Top up**;
- a goal of your own, or today's share of a weekly, monthly or yearly one, would need more time than estimated at your usual speed: **Top up**;
- an estimate is above the task's limit: **Lower**;
- an estimate is below today's share of a weekly, monthly or yearly time goal: **Top up**;
- a weekly, monthly or yearly yes/no goal has more days to go than days left you usually do the task on, or than days left at all;
- a task has no estimate and its weekly, monthly or yearly goal is behind pace, even if the task is not in your note: **Add**;
- a task has no estimate, you ignored its suggestion for today, and it has a daily goal, or a longer one that is on pace but still needs time today: **Add**.

Today's share is what is left of the goal, spread over the days left you usually do the task on (for a tag, one of its tasks). "At most" goals have no share. When you [plan a day ahead](#planning-the-next-days), what you planned on the days before it counts as done.

The **×** at the top right of a warning [ignores it](#ignoring-suggestions-and-warnings), even if its figures change. Ignoring one doesn't turn off the [notices](#notices-while-you-work).

A red dot on the Plan tab tells you there is something to look at.

### Ignoring suggestions and warnings

The **×** of a suggestion or a warning ignores it for today, on all your devices. A line takes its place until you close the list, with two buttons:

- **Undo** brings it back;
- **Always ignore** keeps it away on the following days too.

Always ignoring a warning covers that kind of warning for that task or tag only: its other warnings still show. A day over capacity can only be ignored for today. Always ignoring a suggestion also spares you the warnings about its goal having no estimate or being behind pace.

**Reset** brings back what you ignored today. What you always ignore is listed under **Always ignored** at the bottom of the suggestions or the warnings: **Show again** brings one back. Renaming or merging tasks or tags keeps them ignored.

### When the day is too short

Two buttons make the plan fit again, in the warning and in its [notice](#notices-while-you-work). Both leave 5 minutes free:

- **Shorten estimates** takes the same share off what is left of every estimate, in your note: with half the time missing, each task keeps half of what it had left. You can undo it. It is not offered when too little time is left to keep a minute for each task.
- **End day later** moves the end of day by the time missing, in the plan only, as if you had changed it at the top of the tab. You can undo it too, and the round arrow beside the field brings back the end your day had without it. An end of day written in your note still ends the day when it comes.

## Planning the next days

You can plan tomorrow while today is still going. Press **Plan tomorrow**, the calendar button at the right of the bottom bar, or the wide button that takes its place once the day has ended. It opens tomorrow's note, created from your [template](templates.md) if it does not exist yet, on its Plan tab. From there, the same button plans the day after (**Plan Thursday**), and so on, as far as you like. The arrows at the top only go to notes that exist: they never create one.

![Tomorrow's plan: a strip saying which day is being planned, and the hourglass of a day that has not begun](../assets/plan-tomorrow.png)

A strip says which day you are planning; **Back to today** returns to your current day. Everything works as on today's plan, except that nothing falls yet: the hourglass has the whole day free, without the line for now, and once you have planned a task, its neck is closed on the sand, marked **Day will start at** with the time. The share of a weekly, monthly or yearly goal counts what you have done so far and what is left of the estimates from today to the day before the one you plan: with 6h to read this week, 2h done and 3h planned tomorrow, 1h is left for the days after. The suggestions and the warnings about falling behind follow.

**The start of day has a field too**, beside the end of day in the top row, filled in with your usual start on that weekday. Change it to plan with another one: the time you have and the time on the neck follow. Like the end of day, it stays in the tab, never in your note, the round arrow beside it brings back the usual one, and you can undo both. It cannot be after an end of day you set. When the day comes, the tab counts from it until the day really starts.

**What is left of the day before** comes first in the suggestions: the tasks not ticked there with some of their estimate left, at the time left, marked **Not done today** (or **Planned tomorrow** when you plan further ahead). Adding one does not change the earlier note. A task that already has an estimate on the new day is not suggested. The group is there until the day begins, so you also find yesterday's early in the morning.

**Move to tomorrow**, in a layer's ⋯ menu, takes what is left of the estimate off today and adds it to tomorrow's note, created if needed. Today keeps the time already spent as the estimate. One undo puts both notes back; a note created on the way stays.

**You keep tracking today meanwhile.** While a day ahead is shown, the commands and shortcuts that start, stop or switch tasks act on today's note, and so does the **End day** command; the rest of what you change goes to the day you see. Its [Tracker tab](tracking.md#another-day) only plans: go **Back to today** for the tracking buttons. A clock drawn on that day's [Timeline](timeline.md) stays there, and counts as time tracked.

**Past midnight**, yesterday stays your current day while it goes on, even when today's note is ready with its estimates: "tomorrow" is then the day that has just begun. Today takes over with its first clock, or once you set yesterday's end of day.

## Notices while you work

The plan also tells you when it is running short, whichever tab is open:

- **The day gets too short:** once the time left is less than what is left of your estimates, a notice such as "Your day is 10m too short: 1h 30m left to do, 1h 20m left in the day." stays on screen, its figures following the time, with the sound of sand running through the hourglass. **Open plan** takes you to the tab, **Shorten estimates** and **End day later** [make the plan fit](#when-the-day-is-too-short). It closes by itself when your estimates fit again or the day ends. You get it once a day, and again if the plan fitted in between.
- **An estimate runs out:** while a task's clock runs, a notice such as "30m left of your estimate: **Write report** · 2h of 2h30m." comes with a pinch of sand, by default at 80% of the estimate. Its figures follow the time, and it reads "Estimate reached" once the estimate is used up. **Raise by 15m** gives the task more time. The notice closes when the clock stops or the estimate is raised enough. Past the estimate, no other notice or sound comes: it is a guess, not a limit. For a limit, use an "at most" [goal](goals.md#warnings-before-the-limit).
- **You complete a task that has an estimate:** a notice tells how it turned out, such as "**Write report** took 33% longer than estimated: 2h of 1h30m." You get it wherever you tick the task, in the note too, unless no time was tracked on it.

Only the time passing gives you the first two. A change you make yourself, such as planning one task too many, doesn't, as the hourglass shows it.

Both are set in [Settings](settings.md#plan): turn off **Warn when the day gets too short** or choose its sound under **Day too short**, and open **Warnings before an estimate runs out** for the warnings and sound of every estimate, as many warnings as you like, in minutes before or as a share of the estimate.

A task can have its own: **Estimate warnings…** in its layer's ⋯ menu. **Default (…)** follows the settings, **No warnings** silences that task, and **Custom** gives it its own list in place of the settings'. **Sound** there picks its own sound. They apply to the task on every day.

A task can be near its estimate and near a goal at the same time: you get both notices, and hear the estimate's sound. A goal reached or gone over still plays its own sound first.

## When the day has ended

Once the day is over, the tab shows how it went: the hourglass turns gray and nothing falls any more. The bottom half shows the time spent. If some of your estimates are left, the neck closes, marked **Day ended** with the time, and holds their sand in the top half, paler, with the total above it: `2h 30m not done`. If nothing is left, the neck stays open and the top half is empty, but for **Day ended**. You can still change an estimate there, to compare better later; the search, suggestions and warnings are gone.

An earlier day is always over; without an end of day in its note, it runs until its last clock. Today is once the end of day in your note has come: the one **End day** writes, or one you set in the daily view's top row. Your usual end of day, or one you set in the tab, is only an estimate: past it, time keeps flowing through the hourglass until you end the day.

## Commands

| Command           | What it does                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open plan tab     | Open the daily view on its **Plan** tab.                                                                                                                 |
| Estimate a task   | Pick any task, or create one, and set its estimate, filled in as in [Planning a task](#planning-a-task). The task is added to the note if it is missing. |
| Plan the next day | Open the note of the day after the one shown on its **Plan** tab, created if it is missing. See [Planning the next days](#planning-the-next-days).       |
