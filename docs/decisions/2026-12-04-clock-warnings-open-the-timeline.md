# Clock warnings open the timeline

Decided on 2026-12-04. Built in [Phase 26: Clock warnings open the timeline](../../PLAN.md#phase-26-clock-warnings-open-the-timeline).

Warnings about a clock used to open the daily note at its line, to be fixed by editing text. They now show the clock on the Timeline tab, where it is fixed by dragging.

- **Which warnings:** unusually long session, clock still running in a past note, clock outside the start and end of day. Overlapping clocks keep their one-click join. The goal warnings (line not understood, several units) are about goal lines, which the timeline does not show: they still open the note. Changed 2026-12-04: a clock ending before it starts (new warning) opens the timeline too. Such a clock counts 0 minutes instead of taking time away, and is drawn as an outlined line at its start; it raises no other clock warning, since its times cannot be trusted.
- **The day's note is opened too:** the daily view follows the active note, so there is no second way of choosing the day. Changed 2026-12-04: it opens at the clock's line, highlighted as "Go to clock line" does, and Settings is closed first when the managers were opened from it, since it covers both (every jump from a warning or a menu to a note line does).
- **Zoom** (`revealPlacement`): the default 60 px per hour, further out until the block takes at most 80% of the view (down to the minimum zoom, then it shows from its start), further in until a short block is 48 px high, enough for its name and times. The zoom the note had is not reused, as it can leave the block unreadable; nothing of the placement is saved as the note's view.
- **Highlight:** an outline flashing three times, kept until the next press on the timeline.
- **Fallbacks:** a clock wholly beyond what the axis stretches to (more than a day off its note, a mistyped date) cannot be drawn and opens at its line in the note, as before. One no longer in the note says so.
