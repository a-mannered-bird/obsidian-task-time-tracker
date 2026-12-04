# Where colors come from

Decided on 2026-12-04. Built in [Phase 27: Where colors come from](../../PLAN.md#phase-27-where-colors-come-from).

A task without a color of its own takes its tag's, but nothing said so: its swatch in Manage tasks was empty while its timeline block was blue, and "Remove color" did not tell what would show instead.

- **The rule stays: tags color tasks, metrics color task goals.** Goals inheriting their task's color was rejected: the bars of a task's goals sit together under its row and would all look the same. A tag goal keeps its tag's color.
- **Swatches show the effective color** in the three managers: filled for an own color, a ring for an inherited or default one, dashed for none. The tooltip names the source ("Blue, from #work", "Own color, replaces #work's", "Red, by default").
- **Tags can differ between notes**, so an inherited color can too: Manage tasks goes by the task's most recent note, the one its Tags show.
- **The color menu starts with what shows without an own color**, checked when that is the case: "Use #work's color", "Use default color" or "No color". It replaces "Remove color". Over a selection, whose fallbacks may differ, it is "Remove own colors", only when one has a color.
- **Menus elsewhere name what they color:** "Color of Write report…", "Color of #work (all its tasks)…" (or "(this task keeps its own)") on a timeline block, "Color of distance goals…" on a goal card.
- **No page or diagram of the hierarchy in the settings:** the swatch and the menu explain it where the question comes up.
