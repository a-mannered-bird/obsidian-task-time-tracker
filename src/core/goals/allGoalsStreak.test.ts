import { describe, expect, it } from 'vitest'
import { MONDAY_WEEKS, NO_OTHER_NOTES } from 'test/periods'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import { allGoalsStreak, describeStreakDay } from './allGoalsStreak'
import { noteGoalCards } from './goalCrossings'

const now = new Date(2026, 7, 16, 12, 0, 0)

const note = (date: number, lines: string[], tagGoals: string[] = []) => ({
	date: new Date(2026, 7, date),
	tasks: parseTasks(lines, new Date(2026, 7, date)),
	tagGoals: readTagGoals(tagGoals),
})
const run = (date: number, distance: number) =>
	note(date, ['- [ ] Run', `      goal: distance ${distance}/10 km`])
const snacks = (date: number, cookies: number) =>
	note(date, ['- [ ] Snacks', `      goal: cookies ${cookies}/<2`])

/** The day a streak is looked at from, its note's goals as they stand. */
const asOf = (day: ReturnType<typeof note>, dayOver = false) => ({
	date: day.date,
	cards: noteGoalCards(
		{ ...day, dayEnd: dayOver ? day.date : null },
		now,
		NO_OTHER_NOTES
	),
	dayOver,
})
const today = asOf(run(16, 10))

describe('allGoalsStreak', () => {
	it('starts with the day itself', () => {
		expect(allGoalsStreak([], today, now, MONDAY_WEEKS).count).toBe(1)
	})

	it('counts back to the last day with a goal missed', () => {
		const notes = [run(12, 10), run(13, 8), run(14, 12), run(15, 10)]
		expect(allGoalsStreak(notes, today, now, MONDAY_WEEKS).count).toBe(3)
	})

	it('skips the days without goals, with or without a note', () => {
		const notes = [
			run(10, 10),
			note(12, ['- [ ] Email', '- [ ] Read', '      goal: pages 30']),
			run(14, 10),
		]
		expect(allGoalsStreak(notes, today, now, MONDAY_WEEKS).count).toBe(3)
	})

	it('ends on a broken limit, and counts the limits held', () => {
		expect(
			allGoalsStreak(
				[run(13, 10), snacks(14, 3), snacks(15, 2)],
				today,
				now,
				MONDAY_WEEKS
			).count
		).toBe(2)
	})

	it('finds the longest streak of perfect days before the current one', () => {
		// 10th to 12th perfect, the 13th missed, the 14th and 15th perfect.
		const notes = [
			run(10, 10),
			run(11, 10),
			run(12, 10),
			run(13, 8),
			run(14, 10),
			run(15, 10),
		]
		const { count, previousBest } = allGoalsStreak(
			notes,
			today,
			now,
			MONDAY_WEEKS
		)
		expect({ count, previousBest }).toEqual({ count: 3, previousBest: 3 })
	})

	it('judges tag goals too', () => {
		const work = (date: number, end: string) =>
			note(
				date,
				['- [ ] Write #work', `      clock: 09:00 - ${end}`],
				['#work 1h']
			)
		const notes = [work(14, '09:30'), work(15, '10:00')]
		expect(allGoalsStreak(notes, today, now, MONDAY_WEEKS).count).toBe(2)
	})

	it('leaves out the goals left out of all goals, on every day', () => {
		const day = (date: number, distance: number) =>
			note(date, [
				'- [ ] Run',
				`      goal: distance ${distance}/10 km`,
				'- [ ] Read',
				'      goal: pages 30/30',
			])
		const notes = [day(13, 10), day(14, 3), day(15, 10)]
		const leftOut = [{ taskName: 'Run', metric: 'distance', unit: 'km' }]
		const { count, week } = allGoalsStreak(
			notes,
			asOf(day(16, 3)),
			now,
			MONDAY_WEEKS,
			leftOut
		)
		expect(count).toBe(4)
		expect(week.slice(-4).map(({ status, total }) => [status, total])).toEqual([
			['met', 1],
			['met', 1],
			['met', 1],
			['met', 1],
		])
	})

	it('skips a day whose goals are all left out', () => {
		const notes = [run(14, 10), run(15, 3)]
		const leftOut = [{ taskName: 'Run', metric: 'distance', unit: 'km' }]
		const read = note(16, ['- [ ] Read', '      goal: pages 30/30'])
		expect(
			allGoalsStreak(notes, asOf(read), now, MONDAY_WEEKS, leftOut).week[5]
		).toMatchObject({ status: 'none' })
	})

	it('shows the streak as it was on a past day', () => {
		const notes = [run(13, 10), run(14, 10), run(15, 8), run(16, 10)]
		expect(
			allGoalsStreak(notes, asOf(run(14, 10), true), now, MONDAY_WEEKS).count
		).toBe(2)
	})

	it('gives the verdict of each of the last seven days', () => {
		const notes = [
			run(9, 10),
			note(11, [
				'- [ ] Run',
				'      goal: distance 8/10 km',
				'- [ ] Read',
				'      goal: pages 30/30',
				'- [ ] Snacks',
				'      goal: cookies 1/<2',
			]),
			note(12, ['- [x] Email']),
			run(14, 10),
			note(15, [
				'- [ ] Run',
				'      goal: distance 10/10 km',
				'- [ ] Read',
				'      goal: pages 30/30',
			]),
		]
		const day = note(16, [
			'- [ ] Run',
			'      goal: distance 10/10 km',
			'- [ ] Snacks',
			'      goal: cookies 1/<2',
		])
		const { week } = allGoalsStreak(notes, asOf(day), now, MONDAY_WEEKS)
		expect(
			week.map((shown) => describeStreakDay(shown).split(' · ')[1])
		).toEqual([
			'no goals',
			'2 of 3 goals reached',
			'no goals',
			'no goals',
			'1 goal reached',
			'2 goals reached',
			'limits still to hold',
		])
		expect(week[1]).toMatchObject({ reached: 2, total: 3 })
		expect(week.filter((shown) => shown.current)).toEqual([week[6]])
	})
})
