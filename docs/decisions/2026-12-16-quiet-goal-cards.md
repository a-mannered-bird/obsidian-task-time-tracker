# Quiet goal cards

Decided on 2026-12-16. Built in [Phase 50: Quiet goal cards](../../PLAN.md#phase-50-quiet-goal-cards).

Period totals, the pace, the day's result and the [speed](2026-12-07-goal-speed.md) had piled up on the goal cards, which showed how a goal stands and the controls to change it all at once.

- **At rest, a card answers one question, how far along the goal is:** title, ⋯, ring, pace arc, total and target (in the warning color when behind an even pace), done badge. The fields lose their box but stay where they are.
- **Under the mouse, or with the keyboard's focus in the card:** − and +, the fields' boxes, the speed, and on a period's card the day's result and the icons telling the two lines apart.
- **On touch screens** − and + always show, being the quickest way to record a result; a tap on the card shows the rest, until a tap elsewhere.
- **An unanswered yes/no goal keeps its ✕ and ✓:** answering is all its card is for.
- **Nothing changes the card's height,** so no card moves under the pointer: the speed takes the place of the unit, which its tooltip tells, and a period's second line keeps its place while hidden.
- Left aside: the number inside the ring (long values do not fit, and the icon, a button, has to go elsewhere), the day's stepper on a row under the total (tidier, as tall), one row per goal (loses the tints and the badges' place).

Changed 2026-12-16, after trying it:

- A period card always shows the day's result, after its sun: with the total alone, its second line was an empty space, and what was done today is worth seeing at a glance.
- The values of a card share one baseline on lines of whole pixels. The fields' half pixel (1.5 × 13px) was rounded otherwise than the text beside them, which sat a pixel off.

Changed 2026-12-16: **reverted.** A card shows everything at all times again: − and +, the fields' boxes, the period's icon and the speed, with a mouse or on a touch screen. The speed follows the unit instead of replacing it. The shared baseline of the values stays.
