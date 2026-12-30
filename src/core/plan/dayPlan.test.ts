import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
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
		extendedEnd: null,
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
})

describe('what the days in between are planned to add to a goal', () => {
	const now = december(17, 12)

	/** A task's note of the week of the 14th to the 20th. */
	const taskNote = (day: number, goal: string, ...lines: string[]) =>
		note(day, [
			'- [ ] Read #study',
			`      goal: ${goal}`,
			...lines.map((line) => `      ${line}`),
		])
	const reading = (day: number, ...lines: string[]) =>
		taskNote(day, '6h @week', ...lines)

	const fixesOf = (shown: PlanNote, at: Date, notes: PlanNote[]) =>
		planOf(shown, at, [...notes, shown]).warnings.map((warning) =>
			warning.kind === 'period-behind' ? warning.fix : warning.kind
		)

	it('takes what is left of their estimates off the share of the day', () => {
		const wednesday = reading(16, 'clock: 09:00 - 11:00')
		const saturday = reading(19, 'estimate: 10m')
		// 6h less 2h done.
		expect(fixesOf(saturday, now, [wednesday])).toEqual([240])
		// Less the 2h left today of 3h, the hour done counting once, and 30m
		// on Friday.
		expect(
			fixesOf(saturday, now, [
				wednesday,
				reading(17, 'estimate: 3h', 'clock: 09:00 - 10:00'),
				reading(18, 'estimate: 30m'),
			])
		).toEqual([30])
	})

	it('leaves out estimates of days over, ticked tasks and other weeks', () => {
		const saturday = reading(19, 'estimate: 10m')
		expect(
			fixesOf(saturday, now, [
				reading(16, 'estimate: 3h'),
				{ ...reading(17, 'estimate: 3h'), dayEnd: december(17, 11) },
				note(18, ['- [x] Read', '      estimate: 3h']),
				reading(20, 'estimate: 3h'),
			])
		).toEqual([360])
		expect(
			fixesOf(reading(21, 'estimate: 10m'), now, [reading(18, 'estimate: 3h')])
		).toEqual([360])
	})

	it('counts yesterday’s while it goes on past midnight', () => {
		const wednesday = reading(16, 'estimate: 3h', 'clock: 22:00 - 23:00')
		const today = reading(17, 'estimate: 10m')
		expect(fixesOf(today, december(17, 0), [wednesday])).toEqual([180])
		// Today's first clock ends the day before.
		const begun = reading(17, 'estimate: 10m', 'clock: 00:10 - 00:15')
		expect(fixesOf(begun, december(17, 1), [wednesday])).toEqual([300])
	})

	it('puts a goal back on pace, in the note or not', () => {
		const behind = (friday: PlanNote, thursday: PlanNote) =>
			planOf(friday, now, [thursday, friday]).warnings.map(({ kind }) => kind)
		// Friday is the fifth day of the week: 4h17m of 6h expected.
		const enough = reading(17, 'estimate: 5h')
		const short = reading(17, 'estimate: 4h')
		expect(behind(reading(18), short)).toEqual(['no-estimate'])
		expect(behind(reading(18), enough)).toEqual([])
		const saturday = note(19, [])
		// Saturday: 5h09m expected.
		expect(behind(saturday, enough)).toEqual(['no-estimate'])
		expect(behind(saturday, reading(17, 'estimate: 5h30m'))).toEqual([])
	})

	it('turns the time planned into results at the usual speed', () => {
		const cards = (day: number, ...lines: string[]) =>
			taskNote(day, 'cards /300 @week', ...lines)
		const done = (day: number, count: number) =>
			taskNote(day, `cards ${count}/300 @week`, 'clock: 09:00 - 10:00')
		const saturday = cards(19, 'estimate: 10m')
		// 60 cards/h on Saturdays and 40 on Thursdays; without a speed on
		// Fridays, Saturday's counts: 80 cards today, 60 tomorrow.
		const { warnings } = planOf(saturday, now, [
			done(12, 60),
			done(10, 40),
			cards(17, 'estimate: 2h'),
			cards(18, 'estimate: 1h'),
		])
		expect(warnings).toMatchObject([
			{ kind: 'metric-short', need: { share: { target: 160 } }, fix: 160 },
		])
	})

	it('counts a day for a yes/no goal, unless it has its answer', () => {
		const stretch = (day: number, answer: string, ...lines: string[]) =>
			taskNote(day, `stretched ${answer}/yes 4x @week`, ...lines)
		// Friday to Sunday: 3 days for the 4 to do.
		const friday = stretch(18, '', 'estimate: 10m')
		const kinds = (thursday: PlanNote) =>
			planOf(friday, now, [thursday]).warnings.map(({ kind }) => kind)
		expect(kinds(stretch(17, ''))).toEqual(['check-behind'])
		expect(kinds(stretch(17, '', 'estimate: 10m'))).toEqual([])
		expect(kinds(stretch(17, 'no', 'estimate: 10m'))).toEqual(['check-behind'])
	})

	it('adds up the estimates of a tag’s tasks', () => {
		const friday = {
			...note(18, ['- [ ] Read #study', '      estimate: 1h']),
			tagGoals: readTagGoals(['#study 5h @week']),
		}
		const planned = note(17, [
			'- [ ] Read #study',
			'      estimate: 1h',
			'- [ ] Cards #study',
			'      estimate: 2h',
			'- [ ] Email #work',
			'      estimate: 2h',
		])
		expect(planOf(friday, now, [planned]).warnings).toMatchObject([
			{ kind: 'tag-short', need: { target: 120, planned: 60 } },
		])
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
