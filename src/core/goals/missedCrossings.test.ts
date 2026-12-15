import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import { describeCrossing, noteGoalCards } from './goalCrossings'
import { crossedAt, missedCrossings } from './missedCrossings'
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
	tagGoals: string[] = []
): string[] {
	const tasks = parseTasks(lines, NOTE_DAY)
	const cards = noteGoalCards(
		{ date, dayEnd: null, tasks, tagGoals: readTagGoals(tagGoals) },
		now,
		NO_OTHER_NOTES
	)
	return missedCrossings(cards, tasks, since, now).map((crossing) =>
		plainNoticeText(describeCrossing(crossing, crossing.at))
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

	it('tells nothing of targets reached', () => {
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

describe('crossedAt', () => {
	it('is null when the clocks never reach the minutes', () => {
		const interval = { start: at(9), end: at(9, 30) }
		expect(crossedAt([interval], 31)).toBeNull()
		expect(crossedAt([interval], 30)).toEqual(at(9, 30))
	})
})
