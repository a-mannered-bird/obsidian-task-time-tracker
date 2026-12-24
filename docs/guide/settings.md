# Settings

The plugin's settings are under Settings → Task Time Tracker, or one click away with **Open settings** in the gear menu of the daily view. Changes are saved as you make them, and the open daily views pick them up when the settings close.

## Manage tracking data

Task colors, tag icons and colors, and goal metrics are not in this tab: they are edited in [Manage tracking data](task-management.md). The **Manage data** button at the top opens it.

## Notes

### Where tracking goes

| Choice             | What happens                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Daily notes**    | Tracking goes into the notes of Obsidian's core **Daily notes** plugin, using its folder, date format and template. That plugin must stay enabled.                      |
| **Separate notes** | Tracking goes into notes of its own, one per day, which only hold your tracking. Set their **Folder** (default `Time tracking`), **Date format** and **Template** here. |

The plugin asks once, the first time you use it, when you already keep daily notes. Otherwise it uses separate notes and tells you where it created the first one.

- **Switching** only changes where new tracking goes: what you tracked before stays where it is, and no longer shows in the stats and pickers. The setting warns you before saving.
- **Changing the folder or date format** of separate notes offers to **move** the existing notes to the new location (links follow). The offer stays in the settings until the notes are moved. A note already present at the new place is skipped and listed, never overwritten. The window is blocked while the notes move, as for the [vault-wide operations](task-management.md#safety).
- **Templates** can use `{{title}}`, `{{date}}` and `{{time}}`, with an optional format such as `{{date:dddd D MMMM}}`, like Obsidian's core Templates plugin, and [Templater](templates.md#with-templater) commands. [Templates](templates.md) shows how to build one.
- **Daily notes turned off:** when you chose daily notes and the core plugin is off, tracking stops until you turn it back on or switch to separate notes; the daily view offers both.

## Goals

| Setting                                           | What it does                                                                                                                                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First day of the week                             | Monday, Sunday or Saturday: where [weekly goals](goals.md#weekly-monthly-and-yearly-goals) start counting, and the weeks of the statistics. Changing it regroups the weeks already past. |
| Skip days without goal in streaks                 | On by default: a day without a goal does not end [its streak](goals.md#streaks-and-sounds), nor does a week without a weekly goal. Off, it does.                                         |
| Play sounds                                       | Sounds for goals reached, goals over or near their limit, goals near their target and all goals reached. Off, nothing plays and your choices are kept.                                   |
| Goal reached, Over the limit, All goals reached   | Under Play sounds: the [sound of each kind](goals.md#choosing-the-sounds), a [file of yours](goals.md#your-own-sounds), or no sound.                                                     |
| Warnings before a limit, Warnings before a target | [When a running time goal warns](goals.md#warnings-before-the-limit), in minutes before or a share of the goal, as many as you like, and their sound; the button opens them.             |
| Show system notifications                         | While Obsidian is in the background, goal and plan warnings and goals reached or over their limit also show as your system's notifications. Desktop only.                                |
| Volume                                            | Under Play sounds: the loudness of every sound.                                                                                                                                          |
| Celebrate when all goals are reached              | [Confetti, a fanfare and a notice](goals.md#all-goals-reached) when you reach the last goal of the day, and a banner in the Goals tab.                                                   |
| Ask for goal results and notes when ending a day  | End day asks for the result of each goal of the tasks it ticks that is not reached yet, and for the note of those set to always ask for one.                                             |
| Always delete unclocked tasks with goals          | End day pre-selects the never-clocked tasks that have goals for removal, instead of keeping them.                                                                                        |

## Plan

| Setting                              | What it does                                                                                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn when the day gets too short     | [A notice that stays](plan.md#notices-while-you-work), and a sound, once the time left in the day is less than what is left of your estimates.                                                        |
| Day too short                        | Under Warn when the day gets too short: its sound, or no sound. Shown while Play sounds is on.                                                                                                        |
| Warnings before an estimate runs out | [When a running task's estimate warns](plan.md#notices-while-you-work), in minutes before or a share of the estimate, as many as you like, and their sound; the button opens them. By default at 80%. |

## Warnings

One switch per kind of [warning](task-management.md#warnings), to stop flagging a whole kind, in the managers and in the daily view. **Dismissed warnings** counts the warnings you ignored one by one, and **Forget them** brings them all back.

## Hotkeys

Commands come without hotkeys, so they never clash with yours. Assign them under Settings → Hotkeys, searching for "Task Time Tracker". The buttons of the daily view tell you, in their tooltip, which command does the same thing and its hotkey once set.
