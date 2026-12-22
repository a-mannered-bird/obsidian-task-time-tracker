import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { buildDayPlan } from './dayPlan'
import {
	bulbHeight,
	describeSpent,
	estimateForRemaining,
	hourglassLayout,
	maxZoom,
	resizedOffset,
	sliceContent,
	withEstimate,
} from './hourglass'

const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14, 30)

const planOf = (lines: string[]) =>
	buildDayPlan({
		day: DAY,
		now: NOW,
		tasks: parseTasks(lines, DAY),
		dayStart: new Date(2026, 11, 17, 9),
		dayEnd: new Date(2026, 11, 17, 18),
		notes: [],
		rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
		endOverride: null,
		ignored: new Set(),
		review: false,
	})

const plan = planOf([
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
])

describe('hourglassLayout', () => {
	const layout = hourglassLayout(plan, false)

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
			'Walk dog',
			'Write report',
		])
	})

	it('names the running task in the neck when it has no sand above', () => {
		expect(layout.inNeck).toBeNull()
		const unplanned = ['- [ ] Email', '      clock: 14:00 - now']
		expect(hourglassLayout(planOf(unplanned), false).inNeck).toBe('Email')
		const pastEstimate = [...unplanned, '      estimate: 10m']
		expect(hourglassLayout(planOf(pastEstimate), false).inNeck).toBe('Email')
		const stopped = ['- [ ] Email', '      clock: 14:00 - 14:20']
		expect(hourglassLayout(planOf(stopped), false).inNeck).toBeNull()
	})

	it('tells a task’s full time, whatever ran alongside', () => {
		// 12:15 to 12:30 is shared with Walk dog: half of it is its room.
		expect(layout.bottom[1]).toMatchObject({
			minutes: 22.5,
			amount: '30m of 1h',
		})
		expect(layout.top[2]).toMatchObject({
			minutes: 30,
			left: '30m',
			estimate: '1h',
		})
	})

	it('follows an estimate being changed, before it is written', () => {
		const changed = withEstimate(layout, 'Podcast', 75)
		expect(changed.top[2]).toMatchObject({
			minutes: 45,
			left: '45m',
			estimate: '1h15m',
		})
		expect(changed.top[1]).toEqual(layout.top[1])
		expect(changed.bottom[1]!.amount).toBe('30m of 1h15m')
	})

	it('gives back the estimate leaving a slice its minutes', () => {
		expect(estimateForRemaining(layout.top[2]!.task, 15)).toBe(45)
	})
})

describe('describeSpent', () => {
	it('tells how far over the estimate a task went, as soon as it does', () => {
		expect(describeSpent({ spent: 120, estimate: 90 }, false)).toBe(
			'2h 00m of 1h30m (+33%)'
		)
	})

	it('calls time left a miss only once the task is settled', () => {
		const task = { spent: 45, estimate: 60 }
		expect(describeSpent(task, false)).toBe('45m of 1h')
		expect(describeSpent(task, true)).toBe('45m of 1h (−25%)')
	})

	it('tells the time alone without an estimate, no miss when met', () => {
		expect(describeSpent({ spent: 45, estimate: null }, true)).toBe('45m')
		expect(describeSpent({ spent: 60, estimate: 60 }, true)).toBe(
			'1h 00m of 1h'
		)
	})
})

describe('sliceContent', () => {
	it('shows less as a slice gets thinner', () => {
		expect([40, 20, 10].map((height) => sliceContent(height).kind)).toEqual([
			'full',
			'small',
			'none',
		])
	})

	it('gives a name more lines in a taller slice', () => {
		expect(sliceContent(30)).toEqual({ kind: 'full', nameLines: 1 })
		expect(sliceContent(60)).toEqual({ kind: 'full', nameLines: 3 })
	})
})

describe('resizedOffset', () => {
	it('grows the bulbs only, the caps and the neck keeping their size', () => {
		// Bulbs of 100 doubled: cap 16, bulb to 116, neck to 220, bulb to 320.
		expect(resizedOffset(66, 100, 200)).toBe(116)
		expect(resizedOffset(168, 100, 200)).toBe(268)
		expect(resizedOffset(320, 100, 200)).toBe(520)
	})
})

describe('maxZoom', () => {
	it('lets a slice of a minute show its name on an 18-hour day', () => {
		const bulb = bulbHeight(500)
		const capacity = 18 * 60
		const zoomed = (bulb * maxZoom(bulb, capacity)) / capacity
		expect(sliceContent(zoomed).kind).toBe('small')
	})

	it('zooms at least 4 times on a short day', () => {
		expect(maxZoom(bulbHeight(900), 30)).toBe(4)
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
