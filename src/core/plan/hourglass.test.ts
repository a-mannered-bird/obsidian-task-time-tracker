import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { buildDayPlan } from './dayPlan'
import {
	bulbHeight,
	dayEnding,
	estimateForRemaining,
	estimateGap,
	estimateVerdict,
	hourglassLayout,
	litPart,
	maxZoom,
	resizedOffset,
	restoredOffset,
	savedOffset,
	sliceContent,
	withEstimate,
} from './hourglass'

const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14, 30)

const planOf = (
	lines: string[],
	now = NOW,
	dayEnd: Date | null = new Date(2026, 11, 17, 18)
) =>
	buildDayPlan({
		day: DAY,
		now,
		tasks: parseTasks(lines, DAY),
		tagGoals: [],
		dayStart: new Date(2026, 11, 17, 9),
		dayEnd,
		notes: [],
		rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
		endOverride: null,
		ignored: new Set(),
		ignoredWarnings: [],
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
	const layout = hourglassLayout(plan)

	it('lays the running task’s sand by the neck in both bulbs', () => {
		expect(layout.flow.map(({ task }) => task)).toEqual(['Write report'])
		expect(layout.top.map(({ task }) => task.name)).toEqual([
			'Write report',
			'Read papers',
			'Podcast',
		])
		expect(layout.bottom.map(({ label }) => label)).toEqual([
			'Untracked',
			'Walk dog',
			'Podcast',
			'Write report',
		])
	})

	it('names the running task in the neck when it has no sand above', () => {
		const neckLabel = (lines: string[]) =>
			hourglassLayout(planOf(lines)).flow[0]?.neckLabel
		expect(layout.flow[0]?.neckLabel).toBeNull()
		const unplanned = ['- [ ] Email', '      clock: 14:00 - now']
		expect(neckLabel(unplanned)).toBe('Email')
		const pastEstimate = [...unplanned, '      estimate: 10m']
		expect(neckLabel(pastEstimate)).toBe('Email')
	})

	describe('with several clocks running', () => {
		const several = hourglassLayout(
			planOf([
				'- [ ] Read papers',
				'      estimate: 2h',
				'      clock: 10:00 - 11:00',
				'- [ ] Podcast',
				'      clock: 13:30 - now',
				'- [ ] Write report',
				'      estimate: 2h',
				'      clock: 14:00 - now',
				'- [ ] Lunch',
				'      clock: 12:00 - 12:30',
				'- [ ] Laundry',
				'      estimate: 1h',
				'      clock: 14:10 - now',
				'- [x] Email',
				'      clock: 14:00 - now',
			])
		)

		it('flows a strand per running task, naming those without sand above', () => {
			expect(several.flow).toEqual([
				{ task: 'Podcast', neckLabel: 'Podcast' },
				{ task: 'Write report', neckLabel: null },
				{ task: 'Laundry', neckLabel: null },
			])
		})

		it('lays them all by the neck, the estimates staying together below', () => {
			expect(several.top.map(({ task }) => task.name)).toEqual([
				'Write report',
				'Laundry',
				'Read papers',
			])
			expect(several.bottom.map(({ label }) => label)).toEqual([
				'Untracked',
				'Email',
				'Lunch',
				'Read papers',
				'Laundry',
				'Write report',
				'Podcast',
			])
		})
	})

	it('lets untracked time flow, on top of the pile, while no clock runs', () => {
		const stopped = hourglassLayout(
			planOf(['- [ ] Email', '      clock: 14:00 - 14:20'])
		)
		expect(stopped.flow).toEqual([{ task: null, neckLabel: 'Untracked' }])
		expect(stopped.bottom.map(({ label }) => label)).toEqual([
			'Email',
			'Untracked',
		])
	})

	it('has nothing flow before the day starts or once it has ended', () => {
		const flowAt = (hours: number) =>
			hourglassLayout(planOf(['- [ ] Email'], new Date(2026, 11, 17, hours)))
				.flow
		expect(flowAt(8)).toEqual([])
		expect(flowAt(18)).toEqual([])
	})

	it('tells a task’s full time, whatever ran alongside', () => {
		// 12:15 to 12:30 is shared with Walk dog: half of it is its room.
		expect(layout.bottom[2]).toMatchObject({
			minutes: 22.5,
			amount: '30m of 1h',
		})
		expect(layout.top[2]).toMatchObject({
			minutes: 30,
			left: '30m',
			estimate: '1h',
		})
	})

	it('tells which tasks ran alongside, and the height it leaves', () => {
		expect(layout.bottom[2]!.shared).toMatchObject({
			drawn: 'drawn as 23m',
			title: 'Ran with 1 other task',
			partners: ['Walk dog 15m'],
		})
		expect(layout.bottom[3]!.shared).toBeNull()
	})

	it('keeps the tasks with an estimate together, under what flows', () => {
		const lines = [
			'- [ ] Email',
			'      estimate: 1h',
			'      clock: 09:00 - 09:30',
			'- [ ] Lunch',
			'      clock: 09:30 - 10:00',
			'- [ ] Cooking',
			'      estimate: 1h',
			'      clock: 10:00 - 10:30',
		]
		const order = (extra: string[] = []) =>
			hourglassLayout(planOf([...lines, ...extra])).bottom.map(
				({ label }) => label
			)
		expect(order()).toEqual(['Lunch', 'Cooking', 'Email', 'Untracked'])
		expect(order(['- [ ] Call', '      clock: 14:00 - now'])).toEqual([
			'Untracked',
			'Lunch',
			'Cooking',
			'Email',
			'Call',
		])
	})

	it('leaves the plan’s own tasks in their order', () => {
		const names = plan.tasks.map(({ name }) => name)
		hourglassLayout(plan)
		expect(plan.tasks.map(({ name }) => name)).toEqual(names)
		expect(names[0]).toBe('Read papers')
	})

	describe('the estimate line', () => {
		/** An hour of Email and one of Cooking, against these estimates. */
		const linesOf = (...estimates: (string | null)[]) => {
			const { bottom, estimateLine } = hourglassLayout(
				planOf(
					estimates.flatMap((estimate, i) => [
						`- [ ] ${['Email', 'Cooking'][i]}`,
						...(estimate ? [`      estimate: ${estimate}`] : []),
						`      clock: 1${i}:00 - 1${i + 1}:00`,
					])
				)
			)
			const litOf = (name: string) =>
				litPart(bottom.find(({ label }) => label === name)!, estimateLine)
			const gapOf = (name: string) =>
				estimateGap(bottom.find(({ label }) => label === name)!, estimateLine)
			return { estimateLine, litOf, gapOf }
		}

		it('stands at the edge while no estimate is exceeded', () => {
			const { estimateLine, litOf } = linesOf('1h', '2h')
			expect(estimateLine).toBe(1)
			expect(litOf('Email')).toBe(1)
			expect(litOf('Cooking')).toBe(0.5)
		})

		it('moves in by what the most exceeded one needs', () => {
			const { estimateLine, litOf } = linesOf('45m', '2h')
			expect(estimateLine).toBeCloseTo(0.75)
			expect(litOf('Email')).toBeCloseTo(1)
			expect(litOf('Cooking')).toBeCloseTo(0.375)
		})

		it('goes no further than halfway', () => {
			const { estimateLine, litOf } = linesOf('10m', '1h')
			expect(estimateLine).toBe(0.5)
			expect(litOf('Email')).toBe(1)
			expect(litOf('Cooking')).toBe(0.5)
		})

		it('has the time short of it on its left, the time over on its right', () => {
			const { gapOf } = linesOf('48m', '2h')
			// The line is at 48 of Email's 60 minutes.
			expect(gapOf('Email')).toEqual({ from: 0.8, to: 1, over: true })
			expect(gapOf('Cooking')).toEqual({ from: 0.4, to: 0.8, over: false })
		})

		it('has no gap for an estimate just met', () => {
			expect(linesOf('1h', '2h').gapOf('Email')).toBeNull()
		})

		it('is absent without estimates, the sand lit all over', () => {
			const { estimateLine, litOf, gapOf } = linesOf(null)
			expect(gapOf('Email')).toBeNull()
			expect(estimateLine).toBeNull()
			expect(litOf('Email')).toBe(1)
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
		expect(changed.bottom[2]!.amount).toBe('30m of 1h15m')
		expect(changed.estimateLine).toBe(1)
		expect(withEstimate(layout, 'Podcast', 20).estimateLine).toBeCloseTo(2 / 3)
		expect(changed.bottom[2]!.shared).toEqual(layout.bottom[2]!.shared)
	})

	it('gives back the estimate leaving a slice its minutes', () => {
		expect(estimateForRemaining(layout.top[2]!.task, 15)).toBe(45)
	})
})

describe('estimateVerdict', () => {
	it('tells the time over the estimate as soon as there is some', () => {
		expect(estimateVerdict({ spent: 155, estimate: 90 }, false)).toEqual({
			minutes: '+1h 05m',
			percent: '+72%',
		})
	})

	it('calls time left a miss only once the task is settled', () => {
		const task = { spent: 45, estimate: 60 }
		expect(estimateVerdict(task, false)).toBeNull()
		expect(estimateVerdict(task, true)).toEqual({
			minutes: '−15m',
			percent: '−25%',
		})
	})

	it('never rounds a miss down to 0%', () => {
		const minuteOver = { spent: 301, estimate: 300 }
		expect(estimateVerdict(minuteOver, true)).toMatchObject({
			percent: '+<1%',
		})
		const minuteShort = { spent: 299, estimate: 300 }
		expect(estimateVerdict(minuteShort, true)).toMatchObject({
			percent: '−<1%',
		})
	})

	it('calls an estimate met to the minute exact, once the task is settled', () => {
		const task = { spent: 60.3, estimate: 60 }
		expect(estimateVerdict(task, true)).toBe('exact')
		expect(estimateVerdict(task, false)).toBeNull()
	})

	it('has nothing to tell without an estimate', () => {
		expect(estimateVerdict({ spent: 45, estimate: null }, true)).toBeNull()
	})
})

describe('dayEnding', () => {
	const evening = new Date(2026, 11, 17, 18)
	const endingOf = (lines: string[]) => {
		const { capacity, fit } = planOf(lines, evening)
		return dayEnding(capacity, fit.need)
	}

	it('tells what was not done, ticked tasks left out', () => {
		const ending = endingOf([
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Write report',
			'      estimate: 1h',
			'      clock: 14:00 - 14:30',
			'- [x] Email',
			'      estimate: 1h',
		])
		expect(ending).toEqual({
			label: 'Day ended 18:00',
			notDone: '2h 30m not done',
		})
	})

	it('has nothing left once every estimate is used up or ticked', () => {
		const ending = endingOf([
			'- [ ] Write report',
			'      estimate: 1h',
			'      clock: 14:00 - 15:00',
			'- [x] Email',
			'      estimate: 1h',
		])
		expect(ending.notDone).toBeNull()
	})

	it('gives no time when the end is only the usual one', () => {
		const end = { minutes: 18 * 60, source: 'usual' as const }
		expect(dayEnding({ end }, 0).label).toBe('Day ended')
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

describe('savedOffset', () => {
	it('comes back to the same point of the hourglass at another size', () => {
		// Halfway down a top bulb of 100, under its cap of 16.
		const saved = savedOffset(66, 100)
		expect(restoredOffset(saved, 100)).toBeCloseTo(66)
		expect(restoredOffset(saved, 300)).toBeCloseTo(166)
	})

	it('keeps the top of the hourglass at the top', () => {
		expect(restoredOffset(savedOffset(0, 100), 300)).toBe(0)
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

describe('buildDayPlan once the end of day has come', () => {
	const lines = ['- [ ] Groceries', '      clock: 17:00 - now']

	it('is over, with nothing suggested or warned of', () => {
		const ended = planOf(lines, new Date(2026, 11, 17, 18))
		expect(ended.ended).toBe(true)
		expect(ended.capacity.left).toBe(0)
		expect([ended.suggestions, ended.warnings]).toEqual([[], []])
		expect(hourglassLayout(ended).flow).toEqual([])
	})

	it('still goes on a minute before', () => {
		const before = planOf(lines, new Date(2026, 11, 17, 17, 59))
		expect(before.ended).toBe(false)
		expect(before.suggestions).toHaveLength(1)
	})
})

describe('buildDayPlan past an estimated end of day', () => {
	it('keeps the time flowing and piling up', () => {
		// No end in the note: 18:00 is only the default, two hours ago.
		const lines = ['- [ ] Groceries', '      clock: 17:00 - 19:00']
		const late = planOf(lines, new Date(2026, 11, 17, 20), null)
		expect(late.ended).toBe(false)
		expect(late.spent).toMatchObject({ covered: 120, untracked: 540 })
		expect(hourglassLayout(late).flow[0]?.neckLabel).toBe('Untracked')
	})
})

describe('buildDayPlan under review', () => {
	const endless = (lines: string[]) =>
		buildDayPlan({
			day: DAY,
			now: new Date(2026, 11, 19),
			tasks: parseTasks(lines, DAY),
			tagGoals: [],
			dayStart: new Date(2026, 11, 17, 9),
			dayEnd: null,
			notes: [],
			rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
			endOverride: null,
			ignored: new Set(),
			ignoredWarnings: [],
			review: true,
		})

	it('runs until the last clock of a day without an end in its note', () => {
		const late = ['- [ ] Report', '      clock: 21:00 - 23:00', '- [ ] Email']
		// 09:00 to 23:00, past the default end of 18:00.
		expect(endless(late).capacity.gone).toBe(14 * 60)
		expect(endless(late).spent).toMatchObject({ covered: 120, untracked: 720 })
		const early = ['- [ ] Report', '      clock: 09:00 - 12:00']
		expect(endless(early).spent).toMatchObject({ covered: 180, untracked: 0 })
	})

	it('keeps the usual end without clocks, or with one never stopped', () => {
		expect(endless(['- [ ] Report']).spent.untracked).toBe(9 * 60)
		const forgotten = [
			'- [ ] Report',
			'      clock: 09:00 - 10:00',
			'      clock: 16:00 - now',
		]
		expect(endless(forgotten).capacity.gone).toBe(9 * 60)
	})

	it('has run out, with nothing suggested or warned of', () => {
		const review = buildDayPlan({
			day: DAY,
			now: new Date(2026, 11, 19),
			tasks: parseTasks(['- [ ] Groceries'], DAY),
			tagGoals: [],
			dayStart: new Date(2026, 11, 17, 9),
			dayEnd: new Date(2026, 11, 17, 17),
			notes: [],
			rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
			endOverride: null,
			ignored: new Set(),
			ignoredWarnings: [],
			review: true,
		})
		expect([review.capacity.gone, review.capacity.left]).toEqual([480, 0])
		expect(review.spent.untracked).toBe(480)
		expect([review.suggestions, review.warnings]).toEqual([[], []])
	})
})
