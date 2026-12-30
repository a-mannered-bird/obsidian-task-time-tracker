import { describe, expect, it } from 'vitest'
import { CountdownWatch } from 'core/goals/countdownWatch'
import { DEFAULT_TYPE_SOUNDS } from 'core/goals/goalSounds'
import type { WarningThreshold } from 'core/goals/warningThresholds'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import {
	DEFAULT_ESTIMATE_WARNINGS,
	describeEstimateWarning,
	estimateCountdowns,
	estimateWarningSound,
	isEstimateNear,
	readEstimateWarnings,
	readTaskWarnings,
} from './estimateWarnings'

const date = new Date(2026, 11, 23)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 11, 23, hours, minutes)

const report = (estimate: string, clock = '09:00 - now', box = ' ') => [
	`- [${box}] Write report`,
	`      estimate: ${estimate}`,
	`      clock: ${clock}`,
]

/** The plain notices given at each look at the note. */
function watching(thresholds: WarningThreshold[] = DEFAULT_ESTIMATE_WARNINGS) {
	const watch = new CountdownWatch()
	return (lines: string[], now: Date, before: string[] | null = null) => {
		const items = (note: string[]) =>
			estimateCountdowns(parseTasks(note, date), now)
		return watch
			.observe(
				'today.md',
				items(lines),
				before && items(before),
				() => thresholds
			)
			.map(({ item }) => plainNoticeText(describeEstimateWarning(item)))
	}
}

describe('estimates running out', () => {
	it('warn once at 80% by default', () => {
		const look = watching()
		expect(look(report('2h30m'), at(10, 59))).toEqual([])
		expect(look(report('2h30m'), at(11, 0))).toEqual([
			'⏳ 30m left of your estimate: "Write report" · 2h of 2h30m.',
		])
		expect(look(report('2h30m'), at(11, 1))).toEqual([])
	})

	it('warn again once the estimate was raised', () => {
		const look = watching()
		look(report('1h'), at(9, 50))
		expect(look(report('1h30m'), at(9, 51), report('1h'))).toEqual([])
		expect(look(report('1h30m'), at(10, 12))).toEqual([
			'⏳ 18m left of your estimate: "Write report" · 1h12m of 1h30m.',
		])
	})

	it('say nothing of an estimate set or lowered by hand', () => {
		const look = watching()
		look(report('2h'), at(9, 50))
		expect(look(report('1h'), at(9, 50), report('2h'))).toEqual([])
		const added = watching()
		const without = ['- [ ] Write report', '      clock: 09:00 - now']
		added(without, at(9, 50))
		expect(added(report('1h'), at(9, 50), without)).toEqual([])
	})

	it('say nothing of a stopped, ticked or used up task', () => {
		expect(watching()(report('1h', '09:00 - 09:55'), at(10))).toEqual([])
		expect(watching()(report('1h', '09:00 - now', 'x'), at(9, 55))).toEqual([])
		expect(watching()(report('1h'), at(10, 5))).toEqual([])
	})

	it('count every line of the task', () => {
		const lines = [...report('30m', '08:00 - 08:30'), ...report('30m')]
		expect(watching()(lines, at(9, 20))).toEqual([
			'⏳ 10m left of your estimate: "Write report" · 50m of 1h.',
		])
	})
})

describe('describeEstimateWarning', () => {
	const textsAt = (now: Date) =>
		estimateCountdowns(parseTasks(report('1h30m'), date), now).map((item) =>
			plainNoticeText(describeEstimateWarning(item))
		)

	it('counts down, then tells the estimate is reached', () => {
		expect(textsAt(at(10, 29))).toEqual([
			'⏳ 1m left of your estimate: "Write report" · 1h29m of 1h30m.',
		])
		expect(textsAt(at(10, 30))).toEqual([
			'⏳ Estimate reached: "Write report" · 1h30m of 1h30m.',
		])
		expect(textsAt(at(10, 35))).toEqual([
			'⏳ Estimate reached: "Write report" · 1h35m of 1h30m.',
		])
	})
})

describe('isEstimateNear', () => {
	const near = (lines: string[], now: Date) =>
		estimateCountdowns(parseTasks(lines, date), now).map((item) =>
			isEstimateNear(item, DEFAULT_ESTIMATE_WARNINGS)
		)

	it('holds past the estimate, until the clock stops or it is raised', () => {
		expect(near(report('1h'), at(10, 30))).toEqual([true])
		expect(near(report('1h', '09:00 - 09:55'), at(10))).toEqual([false])
		expect(near(report('2h'), at(9, 55))).toEqual([false])
	})
})

describe('estimateWarningSound', () => {
	const own = [
		{ name: 'Email', sound: 'gong' as const },
		{ name: 'Read', sound: 'none' as const },
	]

	it("plays a task's own sound, else the general one", () => {
		const names = ['Write', 'Email']
		expect(estimateWarningSound(names, DEFAULT_TYPE_SOUNDS, own)).toEqual([
			'gong',
		])
		expect(estimateWarningSound(['Write'], DEFAULT_TYPE_SOUNDS, own)).toEqual([
			'pinch-of-sand',
		])
	})

	it('leaves the muted ones out', () => {
		expect(estimateWarningSound(['Read'], DEFAULT_TYPE_SOUNDS, own)).toEqual([])
		const muted = { ...DEFAULT_TYPE_SOUNDS, 'estimate-near': 'none' as const }
		expect(estimateWarningSound(['Write'], muted, own)).toEqual([])
		expect(estimateWarningSound(['Write', 'Email'], muted, own)).toEqual([
			'gong',
		])
	})
})

describe('saved estimate warnings', () => {
	it('fall back to the default when unreadable, not when empty', () => {
		expect(readEstimateWarnings(undefined)).toEqual(DEFAULT_ESTIMATE_WARNINGS)
		expect(readEstimateWarnings([])).toEqual([])
	})

	it("drop the tasks' unreadable ones", () => {
		expect(
			readTaskWarnings([
				{ name: 'Write', thresholds: [{ unit: 'minutes', value: 5 }] },
				{ name: 'Read', thresholds: [] },
				{ name: 'Email' },
				{ thresholds: [] },
				null,
			])
		).toEqual([
			{ name: 'Write', thresholds: [{ unit: 'minutes', value: 5 }] },
			{ name: 'Read', thresholds: [] },
		])
	})
})
