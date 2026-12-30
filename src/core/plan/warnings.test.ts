import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import { buildDayPlan } from './dayPlan'
import type { IgnoredFor } from './ignored'
import { describePlanWarning } from './warnings'

// Thursday 17 December 2026, 14:30; weeks start on Monday 14th.
const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14, 30)

const note = (day: number, lines: string[]) => {
	const date = new Date(2026, 11, day)
	return {
		date,
		tasks: parseTasks(lines, date),
		tagGoals: [],
		dayStart: null,
		dayEnd: null,
	}
}

type Day = {
	tagGoals?: string[]
	notes?: ReturnType<typeof note>[]
	ignored?: [string, IgnoredFor][]
}

/** The warnings as the tab shows them, on a day with ample time left. */
function warningsOf(
	lines: string[],
	{ tagGoals = [], notes = [], ignored = [] }: Day = {}
): string[] {
	return buildDayPlan({
		day: DAY,
		now: NOW,
		tasks: parseTasks(lines, DAY),
		tagGoals: readTagGoals(tagGoals),
		dayStart: new Date(2026, 11, 17, 8),
		dayEnd: new Date(2026, 11, 17, 23, 59),
		notes,
		rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
		ignored: new Map(ignored),
		ignoredWarnings: [],
		review: false,
	}).warnings.map((warning) => {
		const { text, detail, actions } = describePlanWarning(warning, DAY)
		return [text, detail, ...actions.map(({ label }) => label)].join(' | ')
	})
}

describe('tag goals the plan does not reach', () => {
	const sport = [
		'- [ ] Run #sport',
		'      estimate: 1h',
		'      clock: 09:00 - 09:30',
		'- [ ] Stretch #sport',
		'      estimate: 15m',
		'- [ ] Email #work',
		'      estimate: 1h',
	]

	it('counts the time tracked and what is left of the tag’s estimates', () => {
		expect(warningsOf(sport, { tagGoals: ['#sport 2h'] })).toEqual([
			'#sport: daily goal of 2h 00m won’t be reached | 30m tracked, 45m more estimated | Edit estimates',
		])
		expect(warningsOf(sport, { tagGoals: ['#sport 1h15m'] })).toEqual([])
	})

	it('says nothing of a limit', () => {
		expect(warningsOf(sport, { tagGoals: ['#sport <2h'] })).toEqual([])
	})

	it('leaves out what is left of a ticked task', () => {
		const ticked = ['- [x] Run #sport', '      estimate: 1h']
		expect(warningsOf(ticked, { tagGoals: ['#sport 1h'] })).toHaveLength(1)
	})

	it('spreads a period’s goal over the days the tag is usual on', () => {
		// 2h of 5h done on Monday; of Thursday to Sunday, the tag is usual on
		// Thursday (last week's Swim) and Saturday: 1h30m for each.
		const notes = [
			note(14, ['- [ ] Run #sport', '      clock: 09:00 - 11:00']),
			note(12, ['- [ ] Run #sport', '      clock: 09:00 - 10:00']),
			note(10, ['- [ ] Swim #sport', '      clock: 09:00 - 10:00']),
		]
		expect(warningsOf(sport, { tagGoals: ['#sport 5h @week'], notes })).toEqual(
			[
				'#sport: falling behind its weekly goal | Today’s share is 1h 30m: 30m tracked, 45m more estimated | Edit estimates',
			]
		)
		expect(warningsOf(sport, { tagGoals: ['#sport 4h @week'], notes })).toEqual(
			[]
		)
	})
})

describe('period goals of a number', () => {
	const cards = (estimate: string, achieved = '') => [
		'- [ ] Study cards',
		`      goal: cards ${achieved}/300 @week`,
		`      estimate: ${estimate}`,
	]
	// 60 cards/h on Thursdays; 100 of the 300 cards done on Monday. Of
	// Thursday to Sunday the task is usual on Thursday only.
	const notes = [
		note(14, ['- [ ] Study cards', '      goal: cards 100/300 @week']),
		note(10, [
			'- [ ] Study cards',
			'      goal: cards 60/300 @week',
			'      clock: 09:00 - 10:00',
		]),
	]

	it('warns when the share needs more than the estimate at the usual speed', () => {
		expect(warningsOf(cards('1h'), { notes })).toEqual([
			'Study cards: today’s 200 cards of its weekly goal needs about 3h 20m | 200 cards to go at your usual 60 cards/h on Thursdays | Top up to 3h 20m',
		])
		expect(warningsOf(cards('3h20m'), { notes })).toEqual([])
	})

	it('takes the day’s results off its share', () => {
		expect(warningsOf(cards('30m', '180'), { notes })).toEqual([])
		expect(warningsOf(cards('10m', '180'), { notes })).toHaveLength(1)
	})

	it('says nothing without a usual speed', () => {
		expect(warningsOf(cards('1h'))).toEqual([])
	})
})

describe('period goals of a yes or no', () => {
	const stretch = (goal: string) => [
		'- [ ] Stretch',
		`      goal: ${goal}`,
		'      estimate: 10m',
	]

	it('warns when more days are to do than usual days left', () => {
		// Usual on Saturdays only: with today, 2 days for the 3 to do.
		const notes = [note(12, ['- [ ] Stretch', '      clock: 09:00 - 09:10'])]
		expect(warningsOf(stretch('stretched /yes 3x @week'), { notes })).toEqual([
			'Stretch: falling behind its weekly goal | stretched: 3 days to go, 2 usual days left',
		])
		expect(warningsOf(stretch('stretched /yes 2x @week'), { notes })).toEqual(
			[]
		)
	})

	it('tells a goal the days left cannot reach any more', () => {
		// Thursday to Sunday: 4 days, one less once the day is answered no.
		expect(warningsOf(stretch('stretched /yes 5x @week'))).toEqual([
			'Stretch: weekly goal won’t be reached | stretched: 5 days to go, 4 days left',
		])
		expect(warningsOf(stretch('stretched /yes 4x @week'))).toEqual([])
		expect(warningsOf(stretch('stretched no/yes 4x @week'))).toEqual([
			'Stretch: weekly goal won’t be reached | stretched: 4 days to go, 3 days left',
		])
	})

	it('counts the days answered yes, the day’s own included', () => {
		const notes = [note(15, ['- [ ] Stretch', '      goal: stretched yes/yes'])]
		expect(
			warningsOf(stretch('stretched yes/yes 5x @week'), { notes })
		).toEqual([])
	})

	it('says nothing of an avoidance', () => {
		expect(warningsOf(stretch('snacks /no 2x @week'))).toEqual([])
	})
})

describe('a task without an estimate whose suggestion was ignored', () => {
	const ignoredTask = (
		goal: string,
		notes?: Day['notes'],
		until: IgnoredFor = 'day'
	) =>
		warningsOf(['- [ ] Run', `      goal: ${goal}`], {
			ignored: [['Run', until]],
			notes,
		})

	it('warns for a daily goal, or a period one on pace asking for time', () => {
		expect(ignoredTask('30m')).toEqual([
			'Run: daily goal with no estimate | Its suggestion was ignored | Add with 30m',
		])
		// 1h30m of 2h by Thursday: ahead of an even pace, 30m still to do.
		const ahead = [note(14, ['- [ ] Run', '      clock: 09:00 - 10:30'])]
		expect(ignoredTask('2h @week', ahead)).toEqual([
			expect.stringContaining('Run: weekly goal with no estimate'),
		])
	})

	it('says nothing once the period’s goal is reached, or can wait', () => {
		const done = [note(14, ['- [ ] Run', '      clock: 09:00 - 11:00'])]
		expect(ignoredTask('2h @week', done)).toEqual([])
		const twice = [14, 15].map((day) =>
			note(day, ['- [ ] Run', '      goal: done yes/yes'])
		)
		expect(ignoredTask('done /yes 3x @week', twice)).toEqual([])
		expect(ignoredTask('<2h @week')).toEqual([])
	})

	it('says nothing once the suggestion is always ignored', () => {
		expect(ignoredTask('2h', [], 'always')).toEqual([])
		expect(ignoredTask('2h @week', [], 'always')).toEqual([])
	})

	it('says nothing until the suggestion is ignored', () => {
		expect(warningsOf(['- [ ] Run', '      goal: 30m'])).toEqual([])
	})
})

describe('a period goal behind pace without an estimate', () => {
	const behind = 'Run: weekly goal behind pace'
	const run = (goal: string, notes?: Day['notes']) =>
		warningsOf(['- [ ] Run', `      goal: ${goal}`], { notes })

	it('warns whether or not the suggestion was ignored', () => {
		expect(run('2h @week')).toEqual([
			`${behind} | No estimate for the day | Add with 2h 00m`,
		])
		expect(run('distance /20 km @week')).toEqual([
			expect.stringContaining(behind),
		])
		expect(run('done /yes 4x @week')).toEqual([expect.stringContaining(behind)])
		expect(
			warningsOf(['- [ ] Run', '      goal: 2h @week'], {
				ignored: [['Run', 'day']],
			})
		).toEqual([expect.stringContaining(behind)])
	})

	it('goes by an even pace, the day’s own time included', () => {
		// Thursday is the fourth day of the week: 4h of 7h expected.
		const earlier = [note(14, ['- [ ] Run', '      clock: 06:00 - 09:30'])]
		expect(run('7h @week', earlier)).toEqual([expect.stringContaining(behind)])
		expect(
			warningsOf(
				['- [ ] Run', '      goal: 7h @week', '      clock: 09:00 - 09:30'],
				{ notes: earlier }
			)
		).toEqual([])
	})

	it('has no pace for a limit, or a value that does not add up', () => {
		expect(run('<2h @week')).toEqual([])
		expect(run('pace /5 km/h @week')).toEqual([])
	})

	it('warns once of a yes/no goal the days left cannot reach', () => {
		expect(run('done /yes 5x @week')).toEqual([
			expect.stringContaining('Run: weekly goal won’t be reached'),
		])
	})

	it('warns for a task missing from the note, unless always ignored', () => {
		const notes = [note(14, ['- [ ] Run', '      goal: 2h @week'])]
		expect(warningsOf([], { notes })).toEqual([
			`${behind} | No estimate for the day | Add with 2h 00m`,
		])
		expect(warningsOf([], { notes, ignored: [['Run', 'always']] })).toEqual([])
	})
})
