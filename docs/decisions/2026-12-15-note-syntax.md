# Note syntax

Decided on 2026-12-15. Built in [Phase 42: New note syntax](../../PLAN.md#phase-42-new-note-syntax) and [Phase 43: Light styling of the plugin's lines](../../PLAN.md#phase-43-light-styling-of-the-plugins-lines).

The `[clock::…]`, `[goal::…]` and `[note::…]` lines came from Dataview's inline fields, through the Day Planner plugin. Compatibility with Dataview was never a goal ([Goals](2026-11-18-goals.md)), so the syntax is chosen again for its own merits, before the first release makes changing it costly.

```markdown
- [x] Run #sport
      goal: distance 8/10 km
      goal: distance /30 km @week
      note: Knee hurt after 8 km
      note: See [[Race plan]]
      clock: 08:00 - 08:55
      clock: 23:30 - 00:15
- [ ] Write obsidian plugin #project
      goal: 3h
      clock: 16:05 - now
```

- **Criteria:** easy to read and understand; short; unlikely to conflict with what people write; readable without the plugin (Source mode, other editors, after uninstalling), styling being a bonus and not a fix; safe to edit by hand, a typo being flagged; native to Obsidian (links, search, list indentation); room for a new kind of line without another migration; one look for clocks, goals and notes.
- **Day Planner's YAML** (its 0.29.0, May 2026) was looked at and left aside. It moved when it stopped depending on Dataview, choosing the format of Obsidian's properties. A code block under each task takes 6 lines for one session, and a user reports clocks lost on indented tasks (its issue 865).
- **Daily notes only.** Clocks, goals and notes stay in the tracking notes. Left aside: data in any note. The same name would no longer mean the same task, the day (its start and end, goals, results, plan) would lose its one file, every vault-wide run could rewrite any note, and long-lived tasks would pile up clocks. Starting a clock from any note, written in today's with a link to that note, would bring most of the benefit: a separate feature, not designed here.
- **Indented text under the task, no bullet.** Sub-bullets are how people add details to a task, so they stay the user's. Left aside: sub-bullets for the plugin's lines (native folding, but likely conflicts, and Day Planner reads `- 09:00 - 10:15` as a planned event). Known limit: with Obsidian's "Strict line breaks" on, the lines merge into one paragraph in Reading view.
- **A plain word on every line:** `clock:`, `goal:`, `note:`, read in any case and written lowercase. Left aside: bare clocks (`09:00 - 10:15` does not say tracked or planned, and a typo would look like ordinary text), emojis (hard to type, drawn differently on each system), brackets without `::` (noise, and they clash with `[[links]]`).
- **Clocks:**
  - `clock: 09:00 - 10:15`, 24-hour local times, without the note's date, which the note's name already gives.
  - **Seconds only when needed.** Durations already count whole minutes between truncated ends, so no total changes. A time without seconds reads as `:00`. The plugin writes them in two cases:
    - an end in the same minute as its start: `clock: 09:00 - 09:00:40`, which still counts 0m;
    - a start in the same minute as the start of another clock of the same task: `clock: 09:00:45 - 09:20`. The clock already there is left alone, and a clock is still recognized by its start.

    The start of a running clock is written before anyone knows it will stop within the minute, so only the end gets its seconds then. Left aside: seconds on every running clock, removed when it stops (noise on the line seen most). `day_start` and `day_end` keep their format, Obsidian's "Date & time" property.

  - **A date only when needed:** a clock starting on another day than the note's carries it, `clock: 2026-08-17 00:30 - 01:15`. An end without a date is on the start's day, or the next day when its time is earlier, compared by the minute (`09:00:45 - 09:00` is not a day long). Any other end carries its date, `clock: 09:00 - 2026-08-18 10:00`.
  - **Accepted cost:** a clock no longer stands on its own. Renaming a note to another date moves its clocks, and a clock pasted into another note becomes that day's.
  - **Reversed clocks:** an end typed before its start now reads as the next day, so `10:15 - 09:00` is a session of 22h 45m, not a "Clock ending before it starts". Only an end with a date, or with seconds in its start's minute, can still be reversed. The long session warning is enough to catch the typo, its threshold unchanged: a mistyped end giving less than 16 hours can pass unnoticed.
  - **`now` for a running clock:** `clock: 09:00 - now`. Left aside: a trailing hyphen or no end at all, as deleting an end to retype it would restart the clock without a word. Both are flagged as incomplete.
  - **Separator:** written as a plain hyphen with a space on each side. Also read: no spaces, a one-digit hour (`9:00`) and the long dash `–` that keyboards insert.
  - **One line per session.** Left aside: every session on one line (shorter, but a typo puts the whole line in doubt, undo refuses a line edited since, and two devices change the same line).

- **Goals** keep their grammar, `result/target` included ([Goals](2026-11-18-goals.md), [Yes/no goals](2026-12-09-yes-no-goals.md), [Period goals](2026-12-10-period-goals.md)); only the wrapper changes. Left aside: target then result (`distance 10 km -> 8`, `snacks no -> yes`), clearer for a goal without a result and for yes/no goals, but `8/10 km` is the familiar way to write progress. `tag_goals` does not change.
- **Notes: one `note:` per line of text,** an empty `note:` for a blank line. This replaces `<br>` ([Task notes](2026-12-14-task-notes.md)); a `<br>` typed by the user stays as typed. Left aside: `note:` once followed by plain lines (where the note ends would be a guess).
- **Lines the plugin cannot read:**
  1. An indented line under a task starting with one of the three words is always the plugin's. When it cannot be read it is an issue showing the line, counts for nothing, and no edit changes it or removes it, short of deleting its task. End day keeps a task holding such a clock, as it would a clocked one. Until now a malformed clock was ignored without a word, with every clock below it.
  2. Any other indented line is the user's: skipped, left where it is, and it no longer ends the task. Blank lines too.
  3. A task ends at the first line not indented, or at the next checkbox. A nested checkbox is a task of its own.
- **The user's lines when a task line goes:** a merge moves them with the task, under the line that survives. A delete removes the plugin's lines, and the task line too when nothing of the user's is under it; otherwise the task line becomes a plain bullet (`- Run #sport`), so the text under it keeps its context. The same goes for every action that removes a task line.
- **The plugin tidies a line only when it edits it,** never on its own.
- **Migration: a one-off script, then gone.** The plugin only ever knows the new format. It converts a folder of tracking notes and the note templates. A dry run lists every change first; each note is compared before and after (tasks, goals, notes, minutes per task) and left untouched on any difference; what cannot be converted is reported, never guessed; running it again changes nothing. Left aside: a command in the plugin, or reading both formats, as both would ship code for a format no user has seen.
- **Styling is light, and later:** outside the line being edited, the three words become their icons in a softer color, and repeated `note:` labels are hidden. Nothing written in the note depends on it. Left aside: goals as progress chips and sessions folded into a summary, which would build the daily view a second time and hide the text. Added while building it (2026-12-15): a line the plugin cannot read keeps its word, as an icon would say it was understood; the line under the cursor keeps its text while the editor has the focus, whatever window is in front; where Reading view does not tell which lines of the note it shows (some embeds and exports), the words stay. Changed 2026-12-16: the tags beside a task's name also show their icon and color, in both views, the line being edited included, as nothing of their text is replaced. Tags elsewhere in the note keep the theme's look.
