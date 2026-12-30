# Progression

Decided on 2026-11-18. Built in [Phase 13: Progression](../../PLAN.md#phase-13-progression).

- **Two baselines:** previous (the period of the same length right before) and usual (the average of the N previous periods that have data). Block options `compare: both | previous | usual | none` and `compareWith: 4`; the default is `both` for every range, year ranges included. Custom spans and rolling windows compare with the same number of days before. `all` shows "Nothing to compare all with", a first period "No earlier data".
- **A period still running compares like for like** (confirmed 2026-11-19): this week on a Wednesday is compared with Monday to Wednesday of earlier weeks, this month on the 19th with the 1st to the 19th, so a fresh period never shows a large ▼ against full ones.
- **Comparisons load after the main stats are drawn**, with a "Comparing…" placeholder.
- **One Trend column** with the delta against usual (`▲ 3h 20m · +18%`); its tooltip gives this period, last period and usual, each with its delta. The summary shows `Covered 31h · ▲ 4h 10m vs usual`, `Start of day 07:10 · 18 min earlier`.
- **Deltas are neutral** (muted, no color) unless a goal states a direction: an "at least" time goal makes ▲ green, an "at most" one makes ▼ green; if the direction changed within the range, the latest goal wins. No separate "less is better" flag.
- **What gets a delta:** covered time, each row's time, each goal's achieved value and days met, start and end of day (as a time shift), off time, unlogged. Not Share % or Overlap %. No chart change.

Changed 2026-12-30 ([Statistics blocks](2026-12-30-statistics-blocks.md)): a block compares with one baseline at most, `previous`, `usual` or `last-year`, and `compareWith` goes away, usual always averaging 4 periods. Charts can show the comparison too.
