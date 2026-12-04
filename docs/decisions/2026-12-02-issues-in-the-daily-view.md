# Issues in the daily view

Warnings used to show only in the managers, which nobody opens on an ordinary day of tracking. The daily view now points at them.

- **Two layers:** a dot on the gear button for the whole vault ("something is off somewhere"), and a warning button on what the note shown holds ("it is this task").
- **A dot, not a number, on the gear:** a number asks to be brought to zero, which leads to dismissing warnings just to clear it. The tooltip and the menu entries give the counts ("Manage tasks · 2 with issues"). They count tasks, tags and goals, not issues: two names a letter apart are one problem raised twice.
- **An entry with a count opens on its rows with issues** (Issues only pressed). The commands and the settings open the managers unfiltered, as before. Following a link from one manager tab to another turns the target's Issues only off, which would hide the rows the link is about.
- **Same rules as the managers:** the view and the managers share `core/manage/vaultIssues.ts`, so they cannot disagree. Kinds switched off and dismissed warnings count nowhere; no kind is left out of the dot alone.
- **On tracker rows:** issues of this note's lines, plus the two about the task itself (name close to another, tags differing between notes). Issues of its lines in other notes are left to the gear. So are the units of its goals, which their cards show.
- **On goal cards:** what the Goals tab of the managers flags for the metric.
- **On timeline blocks:** overlapping clocks and clocks outside the day, on the clock at fault (changed 2026-12-04: clocks ending before they start too). A block too short for the button says it in its tooltip and offers the manager in its menu.
- **Tags close to one another** show through the gear only: a row's tag slot already has a job.
- **Checked while a daily view is open, one second after the last change** (`IssueWatch`): the vault index stays unbuilt at startup without a view. Measured on a generated vault of 5 years and 400 tasks, a check takes about 150 ms with ordinary names, up to 400 ms when all look alike; hence the wait.
- **Left aside:** a notice at startup or on opening the view (noise people learn to ignore), a banner (that place means "act now"), the status bar (desktop only), an Issues tab in the daily view (it would duplicate the managers).
