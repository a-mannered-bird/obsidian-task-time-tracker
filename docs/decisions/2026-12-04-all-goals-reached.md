# All goals reached

Decided on 2026-12-04. Built in [Phase 28: All goals reached](../../PLAN.md#phase-28-all-goals-reached).

Reaching the last goal of a day is celebrated, and the days in a row with every goal met are counted. Builds on [Goals](2026-11-18-goals.md).

- **Two moments:** an "at most" goal is only done once its day is over, so the celebration and the streak judge the day separately. The celebration comes as soon as every "at least" goal is reached and no limit is broken; the streak counts the day once it is over, if the limits held too. Left aside: waiting for every goal to be done (with a limit, the celebration would come at End day, or never without it, as the goal alerts stop watching a note after midnight unless a clock runs), and ignoring limits (a celebration next to a red ring).
- **Which goals count:** task and tag goals with a target, as in the stats. Suggestions count once accepted. A single goal is enough: a minimum would reward splitting a goal in two, and the celebration and the streak would disagree on what a day is.

  Changed 2026-12-09: a goal can be left out, from its card's ⋯ menu ("Leave out of all goals reached", a check mark while on), for a goal that should not hold the day back (a stretch target, a habit being tried). It is a setting keyed by the goal (task or tag, metric, unit), like "Skip days without goal in streaks", so it holds on every day, past ones included, and follows renames and merges. A goal left out keeps its own ring, badge, sound, notice and streak; it never triggers the celebration nor holds it back, and the banner, its emojis, the streak of all goals and the stats' "All goals" row leave it out, so they keep agreeing on what a day is. Leaving out the last goal not reached shows the banner without celebrating: it is a choice made in a menu, not a goal reached. Left aside: a per-note marker in the goal line (the note format stays about the goal, not how it is judged), and a setting listing the goals (the menu is where the goal's other choices are).

- **What triggers it:** an "at least" goal being reached, by the same rule as the chime (`cardsReached`), that leaves the day's goals all reached. So lowering a target until it is met celebrates, and so does a goal added and reached after a first celebration, or a result corrected and reached again; nothing is stored. Deleting the last open goal does not, nor does opening a note whose goals are already reached. Left aside: once per day, which ignores the extra goal and needs saved state.
- **Days with only limits** have nothing to reach: they celebrate at End day, if all the limits held. Without End day they count for the streak, uncelebrated. A day with "at least" goals does not celebrate again when End day confirms its limits.
- **Which notes:** those the goal alerts watch (today's, and the ones with a running clock). Editing a past note never celebrates, but the streak follows it.
- **The celebration:**
  - confetti in the goals' colors over the whole window for about 2 seconds, letting clicks through. Drawn on a canvas, without a library. None with reduced motion; while the window has no focus, it waits for it to come back, like the cards' pulse;
  - a fanfare instead of the chime, if "Play sounds" is on, played at once whether or not the window has the focus;
  - one notice, "🎉 All 4 goals reached.", instead of the last goal's own. The only goal reached is named ("Goal of the day reached: …"), open limits are recalled ("Stay under your limits."), and a day with only limits says "All 2 limits held." Left out when the Goals tab already shows that day, whose header says it;
  - a header above the cards of the Goals tab, for as long as the goals are all reached. A limit broken afterwards removes it and gives the usual warning. It sits beside the Group by menu, in a bar whose height is always reserved: a row of its own would push the cards from under the pointer of someone clicking a stepper past the target.

  Changed 2026-12-04: the text beside the Group by menu was too small a reward. It is now a banner at the top of the Goals tab: a big medal, the title, the goals' emojis, and "Just stay under your limit goals for the rest of the day" while a limit is open (nothing once the day is over, the medal says it).
  - Emojis: those of the goals' cards, in a ring of the goal's color. Goals sharing an emoji show it once, without a count, in the first one's color; each emoji's tooltip lists the goals it stands for, one per line.
  - The tab scrolls to it, the medal stamps in and the banner glows for 3 seconds. The keyboard focus stays where it is.
  - With the tab in view, all of it (fanfare and confetti included) waits for a second without a click or key there, as the banner moves the cards: someone stepping from 9 to 12 km passes the target of 10 on the way. When a goal opens again, the banner's space stays for as long, for the same reason.
  - It celebrates once: ending the day only updates the banner's texts, except on a day with only limits, whose celebration that is.
  - The notice has a See it button opening the banner. The tab is never switched on its own.

  - Streak (added 2026-12-04): under the emojis, the last seven days as circles (reached: filled green with a tick; missed: a cross in a ring filled by the share of goals reached, like the cards' rings; no goals: a full green ring, as nothing is missing; today dashed while a limit is open) and "🔥 5 days in a row", or "First day of a streak". A past day shows the streak as it was then. The notice tells it from the second day on, once the index is built. Left aside: a flame with the number on the medal, which reads like the cards' streak badge, and the line without the days.

  - Look (changed 2026-12-04): a champion's award, in colors of its own whatever the theme's: dark green and gold in dark mode, ivory and gold in light mode, where the dark green was too heavy a block (mint with white rays and plain white were left aside); the trophy (an icon, not an emoji) on a gold medal between laurels, rays turning slowly behind it, and a band of light sweeping across the medal every 5 seconds. Both stand still with reduced motion. Left aside: a gold plaque, a starry night, a holographic card tilting under the pointer (phones have none), and a plaque improving with the streak.

  Left aside: a ring with one segment per goal, and a big number on solid green.

  It can happen with the daily view closed (a command, a running clock), so it does not live in the Goals tab alone. Left aside: a modal, which would take the focus while the user types.

- **Setting:** "Celebrate when all goals are reached", on by default, for all four. Off, the last goal has its normal chime and notice. The streak in the stats does not depend on it. Left aside: a toggle for the confetti alone.
- **Streak:** the days in a row whose goals were all met. A missed goal or a broken limit ends it. Days without goals are skipped, as days off have nothing to judge (a single goal's streak does end on a day without it, unless told to skip it). A day still open never ends it. Always computed from the notes, so a setting for the days without goals can come later.
- **Where the streak shows:**
  - the header of the Goals tab: "🔥 5 days in a row", today included; while a limit is still open, "🔥 5 days if you stay under your limits". Changed 2026-12-04: the banner, with the last seven days; an open limit shows as today's dashed dot and in the sentence below, the streak's text staying the same;
  - an "All goals" row at the top of the Goals table in the stats, with its days met and one dot per day. A block filtered to some tasks or tags leaves it out, as it would not be about all goals. Changed 2026-12-04: a filtered block has the row too, judging only the goals it shows and named "All goals shown", so that nobody takes it for the banner's streak (judging every goal there was left aside: a goal not in the table would make a day missed). The row counts the goals reached of those set (`18 / 21`, 86%), its Trend comparing the goals reached, and only shows from two goals on, as it would repeat a single one.

  A calendar of the year, with the current and best streaks, is Later. It would use the same verdict per day.
