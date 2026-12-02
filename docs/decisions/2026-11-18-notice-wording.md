# Notice wording

Decided on 2026-11-18. Applies across the plugin; no phase of its own.

- Every notice starts with an emoji naming its kind (`NOTICE_ICON` in `core/noticeText.ts`: ▶️ start, ⏹️ stop, 🔀 switch, ✅ finished, ✏️ edit, ➕ add, 🗑️ delete, 🌅/🌇 start/end of day, 🌙 day ended, ↩️ undone, ⚠️ problems, ℹ️ nothing to do…); a notice of several lines has one per line.
- Task names show bold and in quotes. Texts stay plain strings built in core, the name wrapped in private-use characters (`noticeTask`) that `ui/notice.ts` renders as `<strong>`; `plainNoticeText` gives the quoted text for prompts and tests.
- A stopped clock says how long it ran, out of its task's total that day: `⏹️ Stopped "Chores" (25m of 1h 10m today) at 10:42`, also in switches, Set stop time, the overnight stop and End day. `yesterday` / `on Monday` for an earlier note. The engine's own clock notices use the same wording (HH:MM instead of seconds).
