# Settings

The plugin's settings are under Settings → Task Time Tracker, or one click away with **Open settings** in the gear menu of the daily view. Changes are saved as you make them, and the open daily views pick them up when the settings close.

Task colors, tag emojis and colors, and goal metrics are not in this tab: they are edited in [Manage tracking data](task-management.md), which the settings link to.

## Notes

### Where tracking goes

| Choice             | What happens                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Daily notes**    | Tracking goes into the notes of Obsidian's core **Daily notes** plugin, using its folder, date format and template. That plugin must stay enabled.                      |
| **Separate notes** | Tracking goes into notes of its own, one per day, which only hold your tracking. Set their **Folder** (default `Time tracking`), **Date format** and **Template** here. |

The plugin asks once, the first time you use it, when you already keep daily notes. Otherwise it uses separate notes and tells you where it created the first one.

- **Switching** only changes where new tracking goes: what you tracked before stays where it is, and no longer shows in the stats and pickers. The setting warns you before saving.
- **Changing the folder or date format** of separate notes offers to **move** the existing notes to the new location (links follow). The offer stays in the settings until the notes are moved. A note already present at the new place is skipped and listed, never overwritten. The window is blocked while the notes move, as for the [vault-wide operations](task-management.md#safety).
- **Templates** can use `{{title}}`, `{{date}}` and `{{time}}`, with an optional format such as `{{date:dddd D MMMM}}`, like Obsidian's core Templates plugin.
- **Daily notes turned off:** when you chose daily notes and the core plugin is off, tracking stops until you turn it back on or switch to separate notes; the daily view offers both.

## Goals

| Setting                                  | What it does                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Done badge                               | The badge stamped on a goal's card when it is reached: none, tick, gold star, rosette, rubber stamp, trophy, streak flame, random. |
| Stamp texts                              | The texts of the rubber stamp badge, one per line.                                                                                 |
| Play sounds                              | A chime when a goal is reached, a warning when an "at most" goal goes over its limit, while the daily view is open.                |
| Ask for goal results when ending a day   | End day asks for the result of each goal of the tasks it ticks that is not reached yet.                                            |
| Always delete unclocked tasks with goals | End day pre-selects the never-clocked tasks that have goals for removal, instead of keeping them.                                  |
| Manage goals                             | Opens the goals tab of [Manage tracking data](task-management.md#goals): color, emoji, unit and total of each metric.              |

## Task management

| Setting                                   | What it does                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Preview before joining overlapping clocks | Show the lines before and after before the one-click fix of overlapping clocks.                         |
| Manage tasks                              | Opens [Manage tracking data](task-management.md#tasks) on its Tasks tab: colors, hidden tasks, renames. |
| Manage tags                               | Opens it on its Tags tab: tag emojis and colors.                                                        |

## Warnings

One switch per kind of [warning](task-management.md#warnings), to stop flagging a whole kind, in the managers and in the daily view. **Dismissed warnings** counts the warnings you ignored one by one, and **Forget them** brings them all back.

## Hotkeys

Commands come without hotkeys, so they never clash with yours. Assign them under Settings → Hotkeys, searching for "Task Time Tracker". The buttons of the daily view tell you, in their tooltip, which command does the same thing and its hotkey once set.
