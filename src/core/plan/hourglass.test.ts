import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { buildDayPlan } from './dayPlan'
import { estimateForCost, hourglassLayout, sliceContent } from './hourglass'

const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14, 30)

const plan = buildDayPlan({
	day: DAY,
	now: NOW,
	tasks: parseTasks(
		[
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Walk dog',
			'      clock: 12:00 - 12:30',
			'- [ ] Podcast',
			'      estimate: 1h',
			'      clock: 12:15 - 12:45',
			'- [ ] Write report',
			'      estimate: 2h30m',
			'      clock: 14:00 - now',
		],
		DAY
	),
	dayStart: new Date(2026, 11, 17, 9),
	dayEnd: new Date(2026, 11, 17, 18),
	notes: [
		{
			date: new Date(2026, 11, 10),
			tasks: parseTasks(
				[
					'- [ ] Podcast',
					'      clock: 09:00 - 10:00',
					'- [ ] Walk dog',
					'      clock: 09:00 - 09:45',
				],
				new Date(2026, 11, 10)
			),
			tagGoals: [],
			dayStart: null,
			dayEnd: null,
		},
	],
	rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
	endOverride: null,
	ignored: new Set(),
	review: false,
})

describe('hourglassLayout', () => {
	const layout = hourglassLayout(plan)

	it('lays the running task’s sand by the neck in both bulbs', () => {
		expect(layout.falling).toBe('Write report')
		expect(layout.top.map(({ task }) => task.name)).toEqual([
			'Write report',
			'Read papers',
			'Podcast',
		])
		expect(layout.bottom.map(({ label }) => label)).toEqual([
			'Untracked',
			'Podcast',
			'Walk dog + Podcast',
			'Walk dog',
			'Write report',
		])
	})

	it('stripes the sand of a task usually run alongside others', () => {
		// Podcast ran alone 15m of 60m last Thursday: 30m left counts 8m.
		expect(layout.top[2]).toMatchObject({
			minutes: 8,
			striped: true,
			amount: 'counts 8m of 30m',
		})
	})

	it('gives back the estimate leaving a slice its cost', () => {
		expect(estimateForCost(layout.top[2]!.task, 15)).toBe(90)
	})
})

describe('sliceContent', () => {
	it('shows less as a slice gets thinner', () => {
		expect([40, 20, 10].map(sliceContent)).toEqual(['full', 'small', 'none'])
	})
})

describe('buildDayPlan under review', () => {
	it('has run out, with nothing suggested or warned of', () => {
		const review = buildDayPlan({
			day: DAY,
			now: new Date(2026, 11, 19),
			tasks: parseTasks(['- [ ] Groceries'], DAY),
			dayStart: new Date(2026, 11, 17, 9),
			dayEnd: new Date(2026, 11, 17, 17),
			notes: [],
			rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
			endOverride: null,
			ignored: new Set(),
			review: true,
		})
		expect([review.capacity.gone, review.capacity.left]).toEqual([480, 0])
		expect(review.spent.untracked).toBe(480)
		expect([review.suggestions, review.warnings]).toEqual([[], []])
	})
})
