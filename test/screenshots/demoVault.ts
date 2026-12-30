import * as fs from 'fs'
import * as path from 'path'

/**
 * The vault the documentation screenshots are taken in: two weeks of
 * realistic tracking ending today. It is written before each run rather
 * than committed, because the daily view always opens on today: fixed dates
 * would show an empty day. Today's clocks are placed relative to now, so the
 * running task and the goals' progress look the same at any time of day.
 */
export const DEMO_VAULT = path.resolve('test-results/demo-vault')

export const REVIEW_NOTE = 'Weekly review.md'

/** Days of tracking before today. */
const PAST_NOTES = 13

const pad = (n: number) => String(n).padStart(2, '0')

function day(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function stamp(date: Date): string {
	return `${day(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}

/** A past day's clock, from times of day: `clock('09:00', '10:30')`. */
function pastClock(date: Date, start: string, end: string): string {
	return `      clock: ${start} - ${end}`
}

/**
 * Past days, cycled from the oldest. Each line is a note line; `{c a b}`
 * stands for a clock from a to b on that day.
 */
const PAST_DAYS: { start: string; end: string; lines: string[] }[] = [
	{
		start: '07:05',
		end: '22:40',
		lines: [
			'- [x] Run #sport',
			'      goal: distance 8/10 km',
			'      goal: stretching yes/yes',
			'{c 07:20 08:10}',
			'- [x] Deep work #work',
			'      goal: 3h',
			'{c 08:45 10:30}',
			'{c 14:00 15:40}',
			'- [x] Email #work #admin',
			'      goal: <30m',
			'{c 10:30 10:55}',
			'- [x] Team meeting #work',
			'{c 11:00 12:00}',
			'- [x] Reading #leisure',
			'      goal: pages 30/30',
			'{c 21:00 21:50}',
		],
	},
	{
		start: '07:30',
		end: '23:10',
		lines: [
			'- [x] Deep work #work',
			'      goal: 3h',
			'{c 09:00 11:45}',
			'{c 13:30 14:15}',
			'- [x] Email #work #admin',
			'      goal: <30m',
			'{c 11:45 12:20}',
			'- [x] Spanish lesson #learning',
			'      goal: words 20/20',
			'{c 18:00 18:45}',
			'- [x] Cooking #home',
			'{c 19:00 19:50}',
		],
	},
	{
		start: '06:50',
		end: '22:15',
		lines: [
			'- [x] Run #sport',
			'      goal: distance 10/10 km',
			'      goal: stretching yes/yes',
			'{c 07:00 08:05}',
			'- [x] Deep work #work',
			'      goal: 3h',
			'{c 08:30 10:00}',
			'{c 15:00 16:45}',
			'- [x] Team meeting #work',
			'{c 10:00 11:15}',
			'- [x] Emial #work',
			'{c 11:15 11:30}',
			'- [x] Reading #leisure',
			'      goal: pages 30/30',
			'{c 21:15 21:55}',
		],
	},
	{
		start: '08:40',
		end: '23:30',
		lines: [
			'- [x] Cooking #home',
			'{c 11:30 13:00}',
			'- [x] Reading #leisure',
			'      goal: pages 22/30',
			'{c 15:00 16:30}',
			'- [x] Spanish lesson #learning',
			'      goal: words 15/20',
			'{c 17:00 17:40}',
			'- [x] Run #sport',
			'      goal: distance 12/10 km',
			'{c 09:10 10:20}',
		],
	},
]

function pastNote(date: Date, template: (typeof PAST_DAYS)[number]): string {
	const body = template.lines.map((line) => {
		const clock = /^\{c (\S+) (\S+)\}$/.exec(line)
		return clock ? pastClock(date, clock[1]!, clock[2]!) : line
	})
	return [
		'---',
		`day_start: ${day(date)}T${template.start}:00`,
		`day_end: ${day(date)}T${template.end}:00`,
		'---',
		'',
		...body,
		'',
	].join('\n')
}

function todayNote(now: Date): string {
	// Round times read better in the screenshots than 10:37.
	const anchor = Math.floor(now.getTime() / 300_000) * 300_000
	const ago = (minutes: number) => stamp(new Date(anchor - minutes * 60_000))
	const time = (minutes: number) => ago(minutes).slice(11, 16)
	const clock = (from: number, to: number) =>
		`      clock: ${time(from)} - ${time(to)}`
	return [
		'---',
		`day_start: ${ago(380)}`,
		'tag_goals:',
		'  - "#work 6h"',
		'  - "#leisure <2h"',
		'---',
		'',
		'- [x] Run #sport',
		'      goal: distance 10/10 km',
		'      goal: stretching yes/yes',
		// Its week adds up the runs of the past days.
		'      goal: distance /30 km @week',
		'      note: Felt light, new shoes',
		clock(365, 300),
		// No goal today: the one of its past days shows as a suggestion.
		'- [ ] Deep work #work',
		clock(285, 180),
		`      clock: ${time(40)} - now`,
		'- [x] Email #work #admin',
		'      goal: <30m',
		clock(180, 165),
		clock(140, 128),
		'- [x] Team meeting #work',
		clock(160, 110),
		'- [ ] Spanish lesson #learning',
		'      goal: words 12/20',
		clock(100, 70),
		'- [ ] Reading #leisure',
		'      goal: pages 18/30',
		'- [ ] Cooking #home',
		'      goal: takeaway /no',
		'',
	].join('\n')
}

/**
 * Today's note with its day planned, for the Plan tab's picture alone: the
 * estimates would crowd the other pictures showing the note.
 */
export function demoPlannedNote(note: string, now = new Date()): string {
	const anchor = Math.floor(now.getTime() / 300_000) * 300_000
	const at = (minutes: number) => stamp(new Date(anchor + minutes * 60_000))
	const time = (minutes: number) => at(minutes).slice(11, 16)
	return (
		note
			// Earlier than in the other pictures, so that the untracked time left
			// by the reading below still has room for its name.
			.replace(/day_start: .*/, `day_start: ${at(-420)}`)
			.replace('tag_goals:', `day_end: ${at(300)}\ntag_goals:`)
			.replace(/(- \[ \] Deep work.*)/, '$1\n      estimate: 4h30m')
			// Two tasks over their estimates, by 44% and 15%: the estimate line
			// stands clear of the edge. Their short names leave room for both.
			.replace('      note: Felt', '      estimate: 45m\n      note: Felt')
			.replace(
				'pages 18/30',
				`pages 18/30\n      estimate: 1h\n      clock: ${time(-109)} - ${time(-40)}`
			)
			// Its time goes to the reading.
			.replace(/words 12\/20\n.*clock: .*/, 'words 12/20\n      estimate: 45m')
			.replace('takeaway /no', 'takeaway /no\n      estimate: 1h15m')
	)
}

const REVIEW = [
	// Holds the editor's cursor: inside the code block, Live Preview would
	// show its source.
	'# Weekly review',
	'',
	'```task-stats',
	'chart: number',
	'range: this-week',
	'series:',
	'  - measure: time',
	'  - measure: time',
	"    of: '#work'",
	'  - measure: met',
	'    of: Reading / pages',
	'```',
	'',
	'```task-stats',
	'chart: column',
	'range: last-14-days',
	'measure: time',
	'of: each task',
	'```',
	'',
	'```task-stats',
	'chart: line',
	'title: How far I run each week',
	'range: last-8-weeks',
	'measure: result',
	'of: Run / distance',
	'lines: average',
	'```',
	'',
].join('\n')

/**
 * The six weeks before the demo's two, for the statistics' pictures alone:
 * elsewhere they would change streaks and the notes of a vault-wide run.
 */
export function demoEarlierNotes(now = new Date()) {
	const notes: { path: string; content: string }[] = []
	for (let back = PAST_NOTES + 1; back <= 60; back++) {
		const date = new Date(now)
		date.setDate(now.getDate() - back)
		// Some days off, so that weeks differ.
		if (back % 9 === 0) continue
		notes.push({
			path: `${day(date)}.md`,
			content: pastNote(date, PAST_DAYS[back % PAST_DAYS.length]!),
		})
	}
	return notes
}

/** Tomorrow's note, planned ahead. */
export function demoTomorrowNote(now = new Date()) {
	const date = new Date(now)
	date.setDate(date.getDate() + 1)
	return {
		path: `${day(date)}.md`,
		content: [
			'---',
			`day_start: ${day(date)}T09:00:00`,
			`day_end: ${day(date)}T19:00:00`,
			'---',
			'- [ ] Deep work #work',
			'      estimate: 3h',
			'- [ ] Reading #leisure',
			'      estimate: 1h',
			'- [ ] Email #work #admin',
			'      estimate: 45m',
			'- [ ] Cooking #home',
			'      estimate: 1h15m',
			'',
		].join('\n'),
	}
}

/** Today's note, as the screenshots open it. */
export function demoTodayNote(now = new Date()): string {
	return `${day(now)}.md`
}

/** Writes the demo vault, replacing any earlier one. */
export function writeDemoVault(now = new Date()) {
	fs.rmSync(DEMO_VAULT, { recursive: true, force: true })
	fs.mkdirSync(path.join(DEMO_VAULT, '.obsidian'), { recursive: true })
	const write = (file: string, content: string) =>
		fs.writeFileSync(path.join(DEMO_VAULT, file), content)

	write(
		'.obsidian/app.json',
		JSON.stringify({ nativeMenus: false }, null, '\t')
	)
	write(
		'.obsidian/appearance.json',
		JSON.stringify({ theme: 'moonstone' }, null, '\t')
	)

	for (let back = PAST_NOTES; back >= 1; back--) {
		const date = new Date(now)
		date.setDate(now.getDate() - back)
		write(
			`${day(date)}.md`,
			pastNote(date, PAST_DAYS[back % PAST_DAYS.length]!)
		)
	}
	write(demoTodayNote(now), todayNote(now))
	write(REVIEW_NOTE, REVIEW)
}
