# Templates

A template is the note each new day starts from. With your usual tasks and their goals in it, every morning opens on a plan: the Tracker tab lists the tasks ready to start, and the Goals tab shows the rings to fill.

## Setting your template

Write the template as an ordinary note (a `Templates` folder is a common place), then choose it where your tracking goes:

- **Daily notes:** in Settings → Daily notes → **Template file location**.
- **Separate notes:** in Settings → Task Time Tracker → Notes → **Template**.

The plugin uses it whenever it creates a day's note: when you start the first task of the day, open today's note from the daily view, plan a task, or [plan the next days](plan.md#planning-the-next-days). Such a note is created before its day: a template should fill in the note's day, not the current date, as the examples below do.

## From the daily view

Once you have tracked two days, the daily view shows a strip above its tabs while today's note does not exist yet or is still empty. Its link opens this page.

![The strip above the daily view's tabs, offering to start today's empty note from your template](../assets/template-strip.png)

- With a template set, **Apply template** creates the note from it, or fills the empty note. Filling an empty note can be undone.
- Without one, the strip suggests setting one. **Open settings** opens the settings where it is set, the template field flashing. Its × hides the strip for a month; closed a second time, it does not come back. Adding or removing a template, or changing [where tracking goes](settings.md#where-tracking-goes), starts this over.
- When the template you set cannot be found (moved or renamed), the strip says so, with **Open settings** as well.

## What goes in a template

Anything you like: headings, a journal section, links. The plugin reads only the task lines, the goal and estimate lines under them and the `tag_goals` property, and leaves the rest alone. The [note format](note-format.md) describes these lines, and [goals](goals.md#goal-lines-in-the-note) their syntax. In a template:

- write each task as an unticked `- [ ]` line with its tags, and its goal lines below it, indented;
- give goals a **target but no result**: `goal: distance /5 km`, not `goal: distance 0/5 km`. You record the result during the day, and a time goal (`goal: 2h`) takes its result from the clocks;
- add an **estimate** below the goals, `estimate: 45m`, to a task whose usual length you know: the [Plan tab](plan.md) then opens on a day already planned. The tasks without one are offered in its suggestions;
- add `@week`, `@month` or `@year` for a goal counted over a period: repeat the line in every day's note, and each day adds to the period's total;
- put **tag goals** in the frontmatter, under `tag_goals`. They count the time of every task carrying the tag;
- leave out clock lines and the `day_start` and `day_end` properties: they record what happened.

A task line in the template wins over the plugin's own suggestions: when you add a task that is not in the template, the plugin brings the targets of its most recent goals; a task from the template keeps the goals written there.

## A simple template

<!-- prettier-ignore -->
```markdown
---
tag_goals:
  - '#work 6h'
  - '#work 30h @week'
  - '#screen <2h'
---

# {{date:dddd D MMMM}}

- [ ] Deep work #work
      goal: 3h
      estimate: 3h30m
- [ ] Email #work
      goal: <30m
      estimate: 20m
- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
- [ ] Reading #leisure
      goal: pages /20
      goal: pages /500 @month
      estimate: 45m
- [ ] Stretching #health
      goal: stretched /yes 4x @week
      estimate: 10m
- [ ] Cooking #home
      estimate: 1h
- [ ] Social media #screen
      goal: <30m
```

This plans six hours of work a day and thirty a week, keeps screens under two hours, and sets:

- a time goal, at least 3 hours of deep work, and a limit, at most 30 minutes of email;
- number goals with a target and no result: 5 km a run and 20 km a week, 20 pages a day and 500 a month;
- a yes/no goal counted in days: stretching on 4 days a week.

It also estimates how long each task should take, six hours and twenty minutes in all:

- a goal is what you aim for, an estimate what you expect: 3 hours of deep work at least, but probably three and a half. An estimate below a daily time goal, or above a limit, gives a [warning](plan.md#warnings) in the Plan tab;
- an estimate gives a time to goals that have none, such as 35 minutes for the 5 km run;
- a task needs no goal to have one: cooking takes an hour, and nothing judges it;
- social media has a limit but no estimate, as you don't plan to spend time on it.

`{{date:dddd D MMMM}}` becomes the note's day, `Monday 14 December`, even when the note is created ahead of time. Templates can use `{{title}}`, `{{date}}` and `{{time}}`, with an optional [Moment format](https://momentjs.com/docs/#/displaying/format/), as with Obsidian's core Templates plugin. `{{title}}` and `{{date}}` follow the note's day; `{{time}}` is the time the note is created.

## With Templater

The [Templater](https://github.com/SilentVoid13/Templater) community plugin lets a template run JavaScript: the same template can then plan a weekday and a weekend differently, or add a class on the days it takes place. Task Time Tracker runs its commands in your template each time it creates a note or applies the template, as long as Templater is enabled and its **Trigger Templater on new file creation** setting is on, the setting that lets Templater run the commands of new notes. With that setting off, the template goes in as written and a warning stays until you close it; its **Open settings** button shows you the setting.

Base the day on the note's name, `tp.file.title`, rather than on today's date (`tp.date.now()`, `tp.date.tomorrow()`, `moment()` without a date): a note created ahead of time, by **Plan tomorrow** for example, or for a day you missed, then gets that day's plan. Change `"YYYY-MM-DD"` below to your notes' date format.

<!-- prettier-ignore -->
```markdown
<%*
// 1 is Monday, 7 is Sunday
const day = moment(tp.file.title, "YYYY-MM-DD").isoWeekday()
const weekend = day >= 6
-%>
---
tag_goals:
<%* if (weekend) { -%>
  - '#work <1h'
<%* } else { -%>
  - '#work 7h'
  - '#work 35h @week'
<%* } -%>
  - '#screen <2h'
---

# <% moment(tp.file.title, "YYYY-MM-DD").format("dddd D MMMM") %>

<%* if (!weekend) { -%>
- [ ] Deep work #work
      goal: 3h
      estimate: <% day === 5 ? "3h" : "4h" %>
- [ ] Email #work
      goal: <30m
      estimate: 20m
<%* } -%>
- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
<%* if (day === 2 || day === 4) { -%>
- [ ] Climbing #sport
      goal: 2h
      estimate: 2h
<%* } -%>
<%* if (day === 6) { -%>
- [ ] Pottery class #hobby
      goal: 2h30m
      estimate: 2h30m
- [ ] Groceries #home
      estimate: 45m
<%* } -%>
<%* if (day === 7) { -%>
- [ ] Meal prep #home
      goal: 1h30m
      estimate: 1h30m
- [ ] Call the family
<%* } -%>
- [ ] Reading #leisure
      goal: pages /<% weekend ? 50 : 20 %>
      goal: pages /500 @month
      estimate: <% weekend ? "1h45m" : "45m" %>
```

On weekdays this plans seven hours of work; on weekends, work is a limit of one hour. Climbing comes on Tuesdays and Thursdays, the pottery class and groceries on Saturdays, meal prep and a call to the family on Sundays. Every day has its run and its reading, with a bigger reading goal at the weekend.

Estimates change with the day too: four hours of deep work, but three on Fridays, and a longer reading time at the weekend, to match its goal. The call to the family has none: the Plan tab suggests one.

A few things to know:

- **`-%>` at the end of a tag** removes the line break after it. Without it, every `<%* … %>` line would leave a blank line, and a blank line between a task and its goal or estimate lines ends the task. See Templater's [whitespace control](https://silentvoid13.github.io/Templater/commands/whitespace-control.html).
- **The first tag can come before the frontmatter:** with `-%>`, it leaves nothing, and `---` stays the note's first line.
- **`moment`** is available in Templater commands, as in the example; with the note's name given as its reference, `tp.date.now("dddd", 0, tp.file.title, "YYYY-MM-DD")` does the same through Templater's own functions. Without that reference, it gives the current date.
- **A template error** shows a notice, and the template's commands are not run.
- **With Templater off**, or its **Trigger Templater on new file creation** setting off, its commands stay in the note as written, and a notice says so.
