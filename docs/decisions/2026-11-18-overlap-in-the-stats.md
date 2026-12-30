# Overlap in the stats

Decided on 2026-11-18. Built in [Phase 12: Overlap in the stats](../../PLAN.md#phase-12-overlap-in-the-stats).

Grilled on 2026-11-18; mockups and the reasoning behind each choice are on the design page ([Overlap, Goals, Progression](https://claude.ai/artifact/HzFaQChLbyyWJjEXHVsWJ2)).

- **One model for every number:** the range is cut into minutes, each recording the set of tasks active in it. A row's time, its overlap, its partners and the covered total all come from it. Two overlapping clocks of the same task count once (they count twice today). Computed by a sweep over clock start and end points, never minute arrays.
- **Covered is the headline:** the summary shows `Covered 8h · +1h concurrent`; the table footer reconciles rows, minus concurrent time, equals covered. Concurrency is always counted between tasks, after the block's filter, whatever the grouping (it describes the day, like Unlogged).
- **Share is a share of covered time** in every grouping. Shares may add up to more than 100% (concurrent tasks; multi-tag tasks in tag mode); the column header's tooltip says so. Split credit (`share: split`) is Later.
- **Overlap is for tasks only:** in task mode each row gets an Overlap % (minutes shared with another task ÷ the row's time), with a tooltip listing the partners (`with **Email** · 30m`; three-way overlaps appear under each partner; partners outside `top: N` show as Other). Tag and filter modes have no Overlap column. Overlapping tags were dropped.
- **Chart:** segments keep their full height, the shared part of each is hatched at its top (task mode only), and a tick across each bar marks covered time (every mode). No targets on this chart.
- No block option: the Overlap column and the hatching appear only when some task overlapped.
- **Restyled tables:** the block's tables (`KeyValueTable`) get a swatch per row matching its chart color, right-aligned tabular numbers, small muted headers, horizontal rules only, a muted footer, and a dotted underline on cells with a tooltip, all from Obsidian's CSS variables. Tooltip style: task names bold, `·` between a label and its amount.
- The plugin is unpublished, so the changed totals need no migration or announcement.

Changed 2026-12-30 ([Statistics blocks](2026-12-30-statistics-blocks.md)): Share and Overlap become columns to pick in a table, and overlapping time can be measured by itself (`when: shared`, `alone`, `with` a task).
