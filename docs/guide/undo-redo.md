# Undo and redo

Every change the plugin makes to a single note can be undone: starting and stopping clocks, edits in the timeline, goal results, start and end of day, End day, moving or deleting a task from the tracker. So can the start and end of day you set in the [Plan tab](plan.md), which are not written in the note. You can experiment freely.

## How to undo

- The **Undo** button on the notice that follows an action, when there is one: the Tracker tab goes without for what its rows [already show](tracking.md#times-typed-afterwards).
- The **Undo** and **Redo** buttons in the daily view's top row. Their tooltip names what they will undo or redo, and the note when it is not the one on screen.
- **⌘Z** and **⌘⇧Z** (Ctrl+Z and Ctrl+Shift+Z on Windows and Linux) while the daily view is active (you last clicked or worked in it), outside a text field. In the editor, these keys stay the editor's own undo.
- The commands **Undo last tracking change** and **Redo tracking change**, which you can bind to any hotkey.

The history goes back up to 100 actions, in the order they happened, across all notes. A new action clears what could be redone.

## What one undo reverts

One undo reverts one action, with everything it wrote: a switch stops one task and starts another, and one undo reverts both. Moving an estimate to tomorrow changes two notes, and one undo puts both back. Steps in quick succession on the same goal (− and + clicks) count as one action.

Undoing a stop makes the clock run again from its original start, as if it had never stopped.

## When an undo is refused

Undo works on the note as it is now, so edits made elsewhere in the note in the meantime are kept. When the very lines an action changed were edited since (by hand, by sync from another device, by another plugin), the plugin cannot undo it safely: it says so, removes that action from the history, and the next undo moves on to the one before. The same goes for a start or end of day of the Plan tab changed on another device since.

## What cannot be undone

- **Vault-wide operations** of [Task management](task-management.md): rename, merge, retag and delete across notes. They ask for confirmation instead; Obsidian's core File recovery plugin keeps snapshots if you need to go back.
- **Settings**, and moving tracking notes to another folder.
- **The history itself** is kept in memory only: it is empty again after Obsidian restarts or the plugin reloads.

Undo restores a note's text, never deletes a note: undoing the action that created today's note leaves the note in place, holding its template. The same goes for a day's note created by planning ahead.
