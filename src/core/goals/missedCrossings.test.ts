import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import type { PeriodNotes } from './goalCards'
import { describeCrossing, noteGoalCards } from './goalCrossings'
import { crossedAt, missedCrossings, missedPerfectDay } from './missedCrossings'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'

const NOTE_DAY = new Date(2026, 7, 16)

const date = new Date(2026, 7, 16)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 7, 16, hours, minutes, 0)

function missed(
	lines: string[],
	since: Date,
	now: Date,
	tagGoals: string[] = [],
	periods: PeriodNotes = NO_OTHER_NOTES
): string[] {
	const tasks = parseTasks(lines, NOTE_DAY)
	const cards = noteGoalCards(
		{ date, dayEnd: null, tasks, tagGoals: readTagGoals(tagGoals) },
		now,
		periods
	)
	return missedCrossings(cards, { date, tasks }, since, now, periods).map(
		(crossing) => plainNoticeText(describeCrossing(crossing, crossing.when))
	)
}

describe('missedCrossings', () => {
	it('tells when a limit went over while the device slept', () => {
		const lines = [
			'- [ ] Social media',
			'      goal: <30m',
			'      clock: 13:00 - 13:20',
			'      clock: 14:00 - 14:25',
		]
		// 20m, then 10m more reaches the limit at 14:10; over at 14:11.
		expect(missed(lines, at(13, 30), at(15))).toEqual([
			'⚠️ Over the limit at 14:11: "Social media" · 45m for at most 30m.',
		])
	})

	it('tells a limit gone over by a clock still running', () => {
		const lines = ['- [ ] Games', '      goal: <2h', '      clock: 09:00 - now']
		expect(missed(lines, at(10), at(11, 30))).toEqual([
			'⚠️ Over the limit at 11:01: "Games" · 2h30m for at most 2h.',
		])
	})

	it('tells a target reached by a clock still running', () => {
		const lines = [
			'- [ ] Deep work #work',
			'      goal: 1h',
			'      clock: 09:00 - now',
		]
		expect(missed(lines, at(9, 30), at(12), ['#work 2h'])).toEqual([
			'🎯 Goal reached at 10:00: "Deep work" · 1h.',
			'🎯 Goal reached at 11:00: #work · 2h.',
		])
	})

	it('tells nothing of a target reached before a clock running now', () => {
		const lines = [
			'- [ ] Deep work',
			'      goal: 1h',
			'      clock: 09:00 - 10:30',
			'      clock: 11:00 - now',
		]
		expect(missed(lines, at(8), at(12))).toEqual([])
	})

	it('tells nothing of targets reached by a clock stopped since', () => {
		const lines = [
			'- [ ] Deep work #work',
			'      goal: 1h',
			'      clock: 09:00 - 10:30',
		]
		expect(missed(lines, at(8), at(12), ['#work 1h'])).toEqual([])
	})

	it('leaves out what crossed before the device was last awake', () => {
		const lines = [
			'- [ ] Games',
			'      goal: <1h',
			'      clock: 09:00 - 10:30',
		]
		expect(missed(lines, at(10, 1), at(12))).toEqual([])
		expect(missed(lines, at(10, 0), at(12))).toEqual([
			'⚠️ Over the limit at 10:01: "Games" · 1h30m for at most 1h.',
		])
	})

	it('counts the overlap of a tag goal once', () => {
		const lines = [
			'- [ ] Write #work',
			'      clock: 09:00 - 10:00',
			'- [ ] Review #work',
			'      clock: 09:30 - 10:30',
		]
		// The union runs 09:00–10:30: past 80 minutes at 10:21, not at 09:51.
		expect(missed(lines, at(9), at(11), ['#work <1h20m'])).toEqual([
			'⚠️ Over the limit at 10:21: #work · 1h30m for at most 1h20m.',
		])
	})

	it('tells nothing of goals open, or of limits still held', () => {
		const lines = [
			'- [ ] Deep work',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'- [ ] Social media',
			'      goal: <30m',
			'      clock: 09:00 - 09:10',
			'- [ ] Run',
			'      goal: distance 10/10 km',
		]
		expect(missed(lines, at(8), at(12))).toEqual([])
	})
})

describe('missedCrossings of period goals', () => {
	/** Friday and Saturday of the week ending on the note's Sunday. */
	const week = (fridayClock: string, saturdayClock: string): PeriodNotes => ({
		...NO_OTHER_NOTES,
		// Newest first: the clocks add up in time order all the same.
		notes: [
			{ day: 15, clock: saturdayClock },
			{ day: 14, clock: fridayClock },
		].map(({ day, clock }) => {
			const date = new Date(2026, 7, day)
			const lines = ['- [ ] Games #fun', `      clock: ${clock}`]
			return { date, tasks: parseTasks(lines, date), tagGoals: [] }
		}),
	})
	const friday = new Date(2026, 7, 14, 8)

	it("adds the week's other days to the note's clocks", () => {
		const lines = [
			'- [ ] Games #fun',
			'      goal: <10h @week',
			'      clock: 09:00 - 11:30',
		]
		// 9h before today: 10h at 10:00, over at 10:01.
		const periods = week('09:00 - 14:00', '09:00 - 13:00')
		expect(missed(lines, at(9), at(12), ['#fun <10h @week'], periods)).toEqual([
			'⚠️ Over this week\'s limit at 10:01: "Games" · 11h30m for at most 10h.',
			"⚠️ Over this week's limit at 10:01: #fun · 11h30m for at most 10h.",
		])
	})

	it('names the day a limit went over on, when not today', () => {
		const lines = ['- [ ] Games #fun', '      goal: <6h @week']
		const periods = week('09:00 - 14:00', '09:00 - 13:00')
		expect(missed(lines, friday, at(12), [], periods)).toEqual([
			'⚠️ Over this week\'s limit yesterday at 10:01: "Games" · 9h for at most 6h.',
		])
	})

	it("tells the week's target reached by a clock still running", () => {
		const lines = (end: string) => [
			'- [ ] Games #fun',
			'      goal: 10h @week',
			`      clock: 09:00 - ${end}`,
		]
		const periods = week('09:00 - 14:00', '09:00 - 13:00')
		expect(missed(lines('now'), at(9), at(12), [], periods)).toEqual([
			'🎯 Goal reached this week at 10:00: "Games" · 10h.',
		])
		expect(missed(lines('11:00'), at(9), at(12), [], periods)).toEqual([])
	})
})

describe('missedPerfectDay', () => {
	const nextDay = (hours: number, minutes = 0) =>
		new Date(2026, 7, 17, hours, minutes, 0)

	function completed(
		lines: string[],
		since: Date,
		now: Date,
		tagGoals: string[] = []
	): boolean {
		const tasks = parseTasks(lines, NOTE_DAY)
		const cards = noteGoalCards(
			{ date, dayEnd: null, tasks, tagGoals: readTagGoals(tagGoals) },
			now,
			NO_OTHER_NOTES
		)
		return missedPerfectDay(cards, { date, tasks }, since, now)
	}

	const running = [
		'- [ ] Run',
		'      goal: distance 10/10 km',
		'- [ ] Read',
		'      goal: 1h',
		'      clock: 22:00 - now',
	]

	it('tells a day completed by a clock still running past midnight', () => {
		expect(completed(running, at(22, 30), nextDay(0, 20))).toBe(true)
	})

	it('tells a day completed after midnight', () => {
		const lines = ['- [ ] Read', '      goal: 3h', '      clock: 22:00 - now']
		expect(completed(lines, at(22, 30), nextDay(1, 20))).toBe(true)
	})

	it('tells nothing of a day completed before the device was last awake', () => {
		expect(completed(running, at(23), nextDay(0, 20))).toBe(false)
	})

	it('tells nothing while a goal is open', () => {
		expect(completed(running, at(22, 30), at(22, 50))).toBe(false)
		expect(
			completed(
				[...running, '- [ ] Swim', '      goal: laps 3/20'],
				at(22, 30),
				nextDay(0, 20)
			)
		).toBe(false)
	})

	it('tells nothing of a day completed by a clock stopped since', () => {
		const stopped = [
			'- [ ] Read',
			'      goal: 1h',
			'      clock: 22:00 - 23:10',
		]
		expect(completed(stopped, at(22, 30), nextDay(0, 20))).toBe(false)
		const startedAgain = [...stopped, '      clock: 23:30 - now']
		expect(completed(startedAgain, at(22, 30), nextDay(0, 20))).toBe(false)
	})

	it('goes by the last target reached', () => {
		// Read reaches 1h at 23:00 with its clock running, Write at 23:20 with
		// one stopped since: another device may have celebrated at 23:20.
		const lines = [
			...running,
			'- [ ] Write',
			'      goal: 1h',
			'      clock: 22:20 - 23:25',
		]
		expect(completed(lines, at(22, 30), nextDay(0, 20))).toBe(false)
	})

	it('tells a day completed by a tag goal, unless a limit broke', () => {
		const lines = ['- [ ] Read #study', '      clock: 22:00 - now']
		const now = nextDay(0, 20)
		expect(completed(lines, at(22, 30), now, ['#study 1h'])).toBe(true)
		const limited = [...lines, '- [ ] Games', '      goal: <2h']
		expect(
			completed([...limited, '      clock: 18:00 - 19:00'], at(22, 30), now, [
				'#study 1h',
			])
		).toBe(true)
		expect(
			completed([...limited, '      clock: 18:00 - 21:00'], at(22, 30), now, [
				'#study 1h',
			])
		).toBe(false)
	})
})

describe('crossedAt', () => {
	it('is null when the clocks never reach the minutes', () => {
		const interval = { start: at(9), end: at(9, 30) }
		expect(crossedAt([interval], 31)).toBeNull()
		expect(crossedAt([interval], 30)).toEqual(at(9, 30))
	})
})
