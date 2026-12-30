import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { buildDayPlan, type PlanNote } from './dayPlan'
import { hourglassLayout } from './hourglass'

// December 2026: the 17th is a Thursday.
const december = (day: number, hours = 0) => new Date(2026, 11, day, hours)

const note = (day: number, lines: string[], end?: number): PlanNote => ({
	date: december(day),
	tasks: parseTasks(lines, december(day)),
	tagGoals: [],
	dayStart: null,
	dayEnd: end === undefined ? null : december(day, end),
})

function planOf(shown: PlanNote, now: Date, notes: PlanNote[]) {
	return buildDayPlan({
		...shown,
		day: shown.date,
		now,
		notes,
		rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
		startOverride: null,
		endOverride: null,
		ignored: new Map(),
		ignoredWarnings: [],
		review: false,
	})
}

const thursday = note(17, [
	'- [ ] Report',
	'      estimate: 3h',
	'      clock: 09:00 - 11:00',
])

describe('the plan of a day still to come', () => {
	const now = december(17, 12)

	it('has its whole time, with nothing gone nor falling', () => {
		const friday = note(18, ['- [ ] Email', '      estimate: 1h'])
		const plan = planOf(friday, now, [thursday, friday])
		// 09:00 to 18:00 without history.
		expect(plan.capacity).toMatchObject({ capacity: 540, gone: 0, left: 540 })
		expect(hourglassLayout(plan)).toMatchObject({ bottom: [], flow: [] })
	})

	it('learns nothing from days that are not over', () => {
		const spanish = ['- [ ] Spanish', '      clock: 18:00 - 18:30']
		const notes = [
			note(3, spanish, 20),
			note(10, spanish, 20),
			// Today so far, and a week planned ahead: Thursdays too.
			note(17, ['- [ ] Report', '      clock: 09:00 - 10:00'], 13),
			note(24, ['- [ ] Report', '      estimate: 1h'], 14),
		]
		const plan = planOf(note(31, []), now, notes)
		expect(plan.capacity.end.minutes).toBe(20 * 60)
		expect(plan.suggestions.map(({ name }) => name)).toEqual(['Spanish'])
	})

	it('counts the time tracked so far on a goal of the week, not the time planned', () => {
		const reading = (day: number, line: string) =>
			note(day, ['- [ ] Read', '      goal: 6h @week', `      ${line}`])
		const friday = reading(18, 'estimate: 1h')
		const { warnings } = planOf(friday, now, [
			reading(16, 'clock: 09:00 - 11:00'),
			reading(17, 'estimate: 3h'),
			friday,
		])
		// 4 hours to go for the last usual day, those planned today left out.
		expect(warnings).toMatchObject([{ kind: 'period-behind', fix: 240 }])
	})
})

describe('what is left of the day before', () => {
	const friday = note(18, [])
	const leftAt = (now: Date) =>
		planOf(friday, now, [thursday, friday]).suggestions.filter(
			({ source }) => source.kind === 'left'
		)

	it('is suggested until the day begins, past midnight too', () => {
		expect(leftAt(december(17, 12))).toHaveLength(1)
		expect(leftAt(december(18, 1))).toHaveLength(1)
		// The usual start of day.
		expect(leftAt(december(18, 9))).toEqual([])
	})

	it('is not looked for further back', () => {
		const saturday = note(19, [])
		expect(
			planOf(saturday, december(17, 12), [thursday, saturday]).suggestions
		).toEqual([])
	})
})
