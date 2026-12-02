# Clock lines stay in time order

Decided on 2026-11-13. Applies across the plugin; no phase of its own.

- **Every clock edit re-sorts the edited task's clock lines by start** (`chronologicalClockLines` in `core/note.ts`, applied by the `TaskNote` clock edits: retime, start, add, insert, stop, move last clock). One place covers the tracker tab (change start, set stop, set duration, migrate), the timeline (drag, keys, draw, Undo), the hand-off Change, the toggle engine, End day and lost-clock restores; consolidation already writes its union oldest first. Only the task an edit touched is sorted, other tasks stay as the user wrote them, and nothing is rewritten when the order is already right.
- A running clock is placed by its start like any other. It normally started last, so it stays at the bottom, and the last line stays the latest clock, which migrating the last clock relies on. Clocks starting at the same time keep their order.
