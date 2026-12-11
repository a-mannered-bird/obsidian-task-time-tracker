# New goal form

Decided on 2026-12-11. Built in [Phase 38: New goal form](../../PLAN.md#phase-38-new-goal-form).

Creating a goal of a new metric was spread over the metric picker and one or two prompts: the picker offered "New metric "…"" and "New yes/no goal "…"…" once a name was typed, then a target prompt (number) or the Do it / Avoid it and How often steps (yes/no), and "Total shows" could only be set afterwards in Manage goals. Changes [Goals](2026-11-18-goals.md) and [Yes/no goals](2026-12-09-yes-no-goals.md) ("Creating one").

- **The picker:** "New goal…" is its first row, before Time, even with nothing typed; with a name typed it reads `New goal "pages"…`. It is left out when the name typed is a known metric's exactly, so Enter then picks that metric. The kind is no longer chosen here.
- **The form,** "New goal for {task}": **Name** (prefilled with what was typed in the picker; the target field is focused when it is), **Type** (Number or Yes/no), then for a number goal **Target and unit**, **Per** and **Total shows**, for a yes/no goal **Goal** (Do it / Avoid it), **How often** (Every day, Times per week / month / year) and, for a period, **Days** or **Slips allowed**. The period is shared by both kinds' dropdowns. Errors show under their field, all at once.
- **Total shows** starts on "Default (sum)" or "Default (average)", named after the unit typed so far; its help, the same as Manage goals' column header, is an instant tooltip on its label. A rule other than the default is saved in the metric's settings once the goal is written; the note's Undo leaves that setting, like the color or icon of a metric whose goals are gone.
- **A name already in use** is refused ("pick it in the list"): the form creates a metric, and adding a number goal to a yes/no metric (or the reverse) would only create the mixed-kind warning. `yes` or `no` typed as a number goal's target still makes a yes/no goal, understood, not advertised.
- **Known metrics** keep their short prompts: a number metric's target prompt, a yes/no metric's Do it / Avoid it and How often steps.
- **Where it lives:** the form's reading (`newGoalFrom`, `newGoalRuleChoices`, the How often wording) in `core/goals/newGoal.ts` with unit tests; the modal (`app/goals/NewGoalModal.ts`) only renders it.
