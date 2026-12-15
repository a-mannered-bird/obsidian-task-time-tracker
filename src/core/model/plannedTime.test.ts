import { describe, expect, it } from 'vitest'
import { parseTasks } from './parser'
import {
	dayPlan,
	describePlannedTotal,
	describeTaskPlan,
	describeTrackedTotal,
} from './plannedTime'

const NOTE_DAY = new Date(2026, 7, 16)
const now = new Date(2026, 7, 16, 18, 0)

const planOf = (...lines: string[]) => dayPlan(parseTasks(lines, NOTE_DAY), now)
/** Each slot's filled minutes and whether it is done, in order. */
const progress = (plan: ReturnType<typeof dayPlan>, name: string) =>
	plan.tasks
		.get(name)!
		.slots.map(({ filledMinutes, done }) => [filledMinutes, done])

describe('dayPlan', () => {
	it('fills the slots in order with the task’s total, whenever it was tracked', () => {
		const plan = planOf(
			'- [ ] Report',
			'      plan: 14:00 - 15:00',
			'      plan: 09:00 - 10:30',
			'      clock: 16:00 - 17:45'
		)
		// 1h 45m: the 1h 30m of the morning, then 15 minutes of the afternoon.
		expect(progress(plan, 'Report')).toEqual([
			[90, true],
			[15, false],
		])
		expect(describeTaskPlan(plan.tasks.get('Report')!)).toBe(
			'1h 45m of 2h 30m planned'
		)
	})

	it('counts a running clock up to now', () => {
		const plan = planOf(
			'- [ ] Report',
			'      plan: 09:00 - 10:00',
			'      clock: 17:30 - now'
		)
		expect(progress(plan, 'Report')).toEqual([[30, false]])
	})

	it('completes every slot of a ticked task, keeping what was tracked', () => {
		const plan = planOf(
			'- [x] Report',
			'      plan: 09:00 - 10:00',
			'      plan: 14:00 - 15:00',
			'      clock: 09:00 - 09:20'
		)
		expect(progress(plan, 'Report')).toEqual([
			[20, true],
			[0, true],
		])
		expect(plan.tasks.get('Report')!.trackedMinutes).toBe(20)
	})

	it('keeps the time over the plan on the task', () => {
		const plan = planOf(
			'- [ ] Report',
			'      plan: 09:00 - 10:00',
			'      clock: 09:00 - 11:00'
		)
		expect(progress(plan, 'Report')).toEqual([[60, true]])
		expect(describeTaskPlan(plan.tasks.get('Report')!)).toBe(
			'2h 00m of 1h 00m planned'
		)
	})

	it('reads the lines of one name as one task', () => {
		const plan = planOf(
			'- [ ] Report',
			'      plan: 09:00 - 10:00',
			'- [ ] Report',
			'      clock: 09:00 - 10:00'
		)
		expect(progress(plan, 'Report')).toEqual([[60, true]])
		expect(plan.unplannedMinutes).toBe(0)
	})

	it('counts the time of the tasks without a slot as unplanned', () => {
		const plan = planOf(
			'- [ ] Report',
			'      plan: 09:00 - 11:00',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'      clock: 10:00 - 10:40'
		)
		expect([...plan.tasks.keys()]).toEqual(['Report'])
		expect(describePlannedTotal(plan)).toBe('2h 00m planned')
		expect(describeTrackedTotal(plan)).toBe(
			'1h 40m tracked, 40m of it unplanned'
		)
	})

	it('calls nothing unplanned on a day without a plan', () => {
		const plan = planOf('- [ ] Email', '      clock: 10:00 - 10:40')
		expect(describePlannedTotal(plan)).toBeNull()
		expect(describeTrackedTotal(plan)).toBe('40m tracked')
	})
})
