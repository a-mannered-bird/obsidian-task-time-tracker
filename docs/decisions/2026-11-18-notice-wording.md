# Notice wording

Decided on 2026-11-18. Applies across the plugin; no phase of its own.

- Every notice starts with an emoji naming its kind (`NOTICE_ICON` in `core/noticeText.ts`: ▶️ start, ⏹️ stop, 🔀 switch, ✅ finished, ✏️ edit, ➕ add, 🗑️ delete, 🌅/🌇 start/end of day, 🌙 day ended, ↩️ undone, ⚠️ problems, ℹ️ nothing to do…); a notice of several lines has one per line. Changed 2026-12-10 ([Icons instead of emojis](2026-12-10-icons-instead-of-emojis.md)): the kind is an icon drawn in the notice, in its kind's color (green for done, the warning color for problems and time left…), written into the text as a mark; a system notification, text only, shows the kind's emoji in its place.
- Task names show bold and in quotes. Texts stay plain strings built in core, the name wrapped in private-use characters (`noticeTask`) that `ui/notice.ts` renders as `<strong>`; `plainNoticeText` gives the quoted text for prompts and tests.
- A stopped clock says how long it ran, out of its task's total that day: `⏹️ Stopped "Chores" (25m of 1h 10m today) at 10:42`, also in switches, Set stop time, the overnight stop and End day. `yesterday` / `on Monday` for an earlier note. The engine's own clock notices use the same wording (HH:MM instead of seconds).
