import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import type { GoalCard } from './goalCards'
import { noteGoalCards } from './goalCrossings'
import { DEFAULT_TYPE_SOUNDS } from './goalSounds'
import {
	cardThresholds,
	DEFAULT_TYPE_WARNINGS,
	describeThresholds,
	describeWarning,
	GoalWarningWatch,
	readGoalWarnings,
	readTypeWarnings,
	runningTaskNames,
	sortThresholds,
	stepThreshold,
	thresholdInUnit,
	warningMinutes,
	warningSound,
	type TypeWarnings,
} from './goalWarnings'

const date = new Date(2026, 7, 16)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 7, 16, hours, minutes, 0)

function note(lines: string[], tagGoals: string[] = []) {
	return {
		date,
		dayEnd: null,
		tasks: parseTasks(lines),
		tagGoals: readTagGoals(tagGoals),
	}
}

const socialRunning = note([
	'- [ ] Social media',
	'      [goal::<30m]',
	'      [clock::2026-08-16T09:00:00]',
])

const writeRunning = note([
	'- [ ] Write',
	'      [goal::1h]',
	'      [clock::2026-08-16T09:00:00]',
])

const bothKinds: TypeWarnings = {
	atMost: [{ unit: 'minutes', value: 5 }],
	atLeast: [{ unit: 'minutes', value: 10 }],
}

/** The plain notices of the warnings a watch gives at each step. */
function watching(warnings: TypeWarnings = DEFAULT_TYPE_WARNINGS) {
	const watch = new GoalWarningWatch()
	return (
		lines: ReturnType<typeof note>,
		now: Date,
		before: ReturnType<typeof note> | null = null
	) =>
		watch
			.observe(
				'2026-08-16.md',
				noteGoalCards(lines, now, NO_OTHER_NOTES),
				before && noteGoalCards(before, now, NO_OTHER_NOTES),
				(card) => cardThresholds(card, warnings)
			)
			.map((warning) => plainNoticeText(describeWarning(warning)))
}

describe('warningMinutes', () => {
	it('turns shares into minutes left, most first, one per minute', () => {
		expect(
			warningMinutes(
				[
					{ unit: 'minutes', value: 5 },
					{ unit: 'percent', value: 90 },
					{ unit: 'minutes', value: 10 },
				],
				50
			)
		).toEqual([10, 5])
	})

	it('skips thresholds leaving no room before the target', () => {
		expect(
			warningMinutes(
				[
					{ unit: 'minutes', value: 10 },
					{ unit: 'minutes', value: 5 },
				],
				10
			)
		).toEqual([5])
		// 99% of 30 minutes rounds to nothing left.
		expect(warningMinutes([{ unit: 'percent', value: 99 }], 30)).toEqual([])
	})
})

describe('sortThresholds', () => {
	it('puts shares first, then the most minutes left', () => {
		expect(
			sortThresholds([
				{ unit: 'minutes', value: 2 },
				{ unit: 'percent', value: 90 },
				{ unit: 'minutes', value: 10 },
				{ unit: 'percent', value: 50 },
			])
		).toEqual([
			{ unit: 'percent', value: 50 },
			{ unit: 'percent', value: 90 },
			{ unit: 'minutes', value: 10 },
			{ unit: 'minutes', value: 2 },
		])
	})
})

describe('stepThreshold', () => {
	it('steps minutes by one and shares onto multiples of 5', () => {
		expect(stepThreshold({ unit: 'minutes', value: 5 }, 1).value).toBe(6)
		expect(stepThreshold({ unit: 'percent', value: 82 }, 1).value).toBe(85)
		expect(stepThreshold({ unit: 'percent', value: 82 }, -1).value).toBe(80)
	})

	it('stays above 0, and a share under 100', () => {
		expect(stepThreshold({ unit: 'minutes', value: 1 }, -1).value).toBe(1)
		expect(stepThreshold({ unit: 'percent', value: 5 }, -1).value).toBe(1)
		expect(stepThreshold({ unit: 'percent', value: 95 }, 1).value).toBe(99)
	})
})

describe('thresholdInUnit', () => {
	it('keeps the number, a share under 100', () => {
		expect(thresholdInUnit({ unit: 'minutes', value: 10 }, 'percent')).toEqual({
			unit: 'percent',
			value: 10,
		})
		expect(
			thresholdInUnit({ unit: 'minutes', value: 120 }, 'percent').value
		).toBe(99)
	})
})

describe('readTypeWarnings', () => {
	it('starts with a warning 5m before a limit and none before a target', () => {
		expect(readTypeWarnings(undefined)).toEqual(DEFAULT_TYPE_WARNINGS)
	})

	it('keeps an emptied list and drops invalid thresholds', () => {
		expect(
			readTypeWarnings({
				atMost: [],
				atLeast: [
					{ unit: 'percent', value: 100 },
					{ unit: 'minutes', value: 1 },
					{ unit: 'minutes', value: 2 },
					{ unit: 'minutes', value: 3 },
					{ unit: 'minutes', value: 4 },
				],
			})
		).toEqual({
			atMost: [],
			atLeast: [
				{ unit: 'minutes', value: 4 },
				{ unit: 'minutes', value: 3 },
				{ unit: 'minutes', value: 2 },
				{ unit: 'minutes', value: 1 },
			],
		})
	})
})

describe('GoalWarningWatch', () => {
	it('warns when a running clock reaches a threshold before a limit', () => {
		const observe = watching()
		expect(observe(socialRunning, at(9, 24))).toEqual([])
		expect(observe(socialRunning, at(9, 25))).toEqual([
			'⏳ 5m left: "Social media" · 25m of at most 30m.',
		])
		expect(observe(socialRunning, at(9, 26))).toEqual([])
	})

	it("warns on a week's time left, naming the week", () => {
		const weekly = note([
			'- [ ] Social media',
			'      [goal::<3h @week]',
			'      [clock::2026-08-16T09:00:00]',
		])
		// 2h25m on Monday, so 5m are left 30m into today's session.
		const monday = {
			date: new Date(2026, 7, 10),
			tasks: parseTasks([
				'- [ ] Social media',
				'      [clock::2026-08-10T20:00:00--2026-08-10T22:25:00]',
			]),
			tagGoals: [],
		}
		const watch = new GoalWarningWatch()
		const observe = (now: Date) =>
			watch
				.observe(
					'2026-08-16.md',
					noteGoalCards(weekly, now, { ...NO_OTHER_NOTES, notes: [monday] }),
					null,
					(card) => cardThresholds(card, DEFAULT_TYPE_WARNINGS)
				)
				.map((warning) => plainNoticeText(describeWarning(warning)))
		expect(observe(at(9, 29))).toEqual([])
		expect(observe(at(9, 30))).toEqual([
			'⏳ 5m left this week: "Social media" · 2h55m of at most 3h.',
		])
	})

	it("settles a week's time left moved by another note, without a warning", () => {
		const weekly = note([
			'- [ ] Social media',
			'      [goal::<3h @week]',
			'      [clock::2026-08-16T09:00:00]',
		])
		const path = '2026-08-16.md'
		const thresholds = (card: GoalCard) =>
			cardThresholds(card, DEFAULT_TYPE_WARNINGS)
		const read = (mondayEnd: string) =>
			noteGoalCards(weekly, at(9, 30), {
				...NO_OTHER_NOTES,
				notes: [
					{
						date: new Date(2026, 7, 10),
						tasks: parseTasks([
							'- [ ] Social media',
							`      [clock::2026-08-10T20:00:00--2026-08-10T${mondayEnd}:00]`,
						]),
						tagGoals: [],
					},
				],
			})
		const watch = new GoalWarningWatch()
		watch.observe(path, read('21:00'), null, thresholds)
		watch.settlePeriods(path, read('22:25'), thresholds)
		expect(watch.observe(path, read('22:25'), null, thresholds)).toEqual([])
	})

	it('leaves targets alone by default, and warns before them once asked', () => {
		expect(watching()(writeRunning, at(9, 50))).toEqual([])
		expect(watching(bothKinds)(writeRunning, at(9, 50))).toEqual([
			'⏳ 10m to go: "Write" · 50m of 1h.',
		])
	})

	it('warns once, as the nearest, for thresholds passed in one step', () => {
		const observe = watching({
			atMost: [
				{ unit: 'minutes', value: 10 },
				{ unit: 'minutes', value: 5 },
			],
			atLeast: [],
		})
		observe(socialRunning, at(9, 15))
		// Asleep from 15 to 27 minutes left: 10m and 5m both passed.
		expect(observe(socialRunning, at(9, 27))).toEqual([
			'⏳ 3m left: "Social media" · 27m of at most 30m.',
		])
	})

	it('warns at once for a clock started inside a threshold', () => {
		const stopped = note([
			'- [ ] Social media',
			'      [goal::<30m]',
			'      [clock::2026-08-16T08:00:00--2026-08-16T08:27:00]',
		])
		const restarted = note([
			'- [ ] Social media',
			'      [goal::<30m]',
			'      [clock::2026-08-16T08:00:00--2026-08-16T08:27:00]',
			'      [clock::2026-08-16T09:00:00]',
		])
		const observe = watching()
		expect(observe(stopped, at(9))).toEqual([])
		expect(observe(restarted, at(9), stopped)).toEqual([
			'⏳ 3m left: "Social media" · 27m of at most 30m.',
		])
	})

	it('stays silent for a target lowered by hand, then warns at the next threshold', () => {
		const lowered = note([
			'- [ ] Social media',
			'      [goal::<26m]',
			'      [clock::2026-08-16T09:00:00]',
		])
		const observe = watching({
			atMost: [
				{ unit: 'minutes', value: 5 },
				{ unit: 'minutes', value: 2 },
			],
			atLeast: [],
		})
		observe(socialRunning, at(9, 22))
		// 8m left of 30m, then 4m left of 26m: the change passed 5m.
		expect(observe(lowered, at(9, 22), socialRunning)).toEqual([])
		expect(observe(lowered, at(9, 24))).toEqual([
			'⏳ 2m left: "Social media" · 24m of at most 26m.',
		])
	})

	it('warns again once the time left went back above a threshold', () => {
		const raised = note([
			'- [ ] Social media',
			'      [goal::<40m]',
			'      [clock::2026-08-16T09:00:00]',
		])
		const observe = watching()
		observe(socialRunning, at(9, 25))
		observe(raised, at(9, 26), socialRunning)
		expect(observe(raised, at(9, 35))).toEqual([
			'⏳ 5m left: "Social media" · 35m of at most 40m.',
		])
	})

	it('never warns without a running clock, or once a goal is over', () => {
		const stopped = note([
			'- [ ] Social media',
			'      [goal::<30m]',
			'      [clock::2026-08-16T09:00:00--2026-08-16T09:27:00]',
		])
		expect(watching()(stopped, at(10))).toEqual([])
		const observe = watching()
		observe(socialRunning, at(9, 20))
		expect(observe(socialRunning, at(9, 31))).toEqual([])
	})

	it('warns before a tag goal through the tasks carrying the tag', () => {
		const leisure = note(
			['- [ ] Game #leisure', '      [clock::2026-08-16T09:00:00]'],
			['#leisure <1h']
		)
		expect(watching()(leisure, at(9, 56))).toEqual([
			'⏳ 4m left: #leisure · 56m of at most 1h.',
		])
	})
})

describe('warningSound', () => {
	it('plays the limit sound over the target one', () => {
		const observe = new GoalWarningWatch()
		const both = note([
			'- [ ] Social media',
			'      [goal::<30m]',
			'      [clock::2026-08-16T09:00:00]',
			'- [ ] Write',
			'      [goal::35m]',
			'      [clock::2026-08-16T09:00:00]',
		])
		const warnings = observe.observe(
			'2026-08-16.md',
			noteGoalCards(both, at(9, 25), NO_OTHER_NOTES),
			null,
			(card) => cardThresholds(card, bothKinds)
		)
		expect(warnings).toHaveLength(2)
		expect(warningSound(warnings, DEFAULT_TYPE_SOUNDS)).toEqual(['double-tick'])
		// A muted limit leaves the target's warning heard.
		expect(
			warningSound(warnings, { ...DEFAULT_TYPE_SOUNDS, 'limit-near': 'none' })
		).toEqual(['rising-pip'])
		// A goal's own warning sound plays, its type's behind it.
		const social = { taskName: 'Social media', metric: null, unit: '' }
		expect(
			warningSound(warnings, DEFAULT_TYPE_SOUNDS, [
				{ key: social, sound: 'custom:tick' },
			])
		).toEqual(['custom:tick', 'double-tick'])
		// Muted on its own, it lets the other goal be heard.
		expect(
			warningSound(warnings, DEFAULT_TYPE_SOUNDS, [
				{ key: social, sound: 'none' },
			])
		).toEqual(['rising-pip'])
	})
})

describe("a goal's own warnings", () => {
	const social = { taskName: 'Social media', metric: null, unit: '' }
	const [card] = noteGoalCards(socialRunning, at(9), NO_OTHER_NOTES)

	it('replace the warnings of its kind, an empty list silencing it', () => {
		if (!card) throw new Error('No card')
		const own = [{ unit: 'percent' as const, value: 50 }]
		expect(
			cardThresholds(card, DEFAULT_TYPE_WARNINGS, [
				{ key: social, thresholds: own },
			])
		).toEqual(own)
		expect(
			cardThresholds(card, DEFAULT_TYPE_WARNINGS, [
				{ key: social, thresholds: [] },
			])
		).toEqual([])
		expect(cardThresholds(card, DEFAULT_TYPE_WARNINGS, [])).toEqual(
			DEFAULT_TYPE_WARNINGS.atMost
		)
	})

	it('are read back without the entries that cannot be', () => {
		expect(
			readGoalWarnings([
				{ key: social, thresholds: [] },
				{ key: { taskName: 'Write' }, thresholds: [] },
				{ key: social },
			])
		).toEqual([{ key: social, thresholds: [] }])
	})

	it('are named in the default choice of the dialog', () => {
		expect(
			describeThresholds([
				{ unit: 'minutes', value: 5 },
				{ unit: 'percent', value: 80 },
			])
		).toBe('at 80%, 5m before')
		expect(describeThresholds([])).toBe('No warnings')
	})
})

describe('runningTaskNames', () => {
	it('names the running tasks carrying the tag of a tag goal', () => {
		const leisure = note(
			[
				'- [ ] Game #leisure',
				'      [clock::2026-08-16T09:00:00]',
				'- [ ] Read #leisure',
				'      [clock::2026-08-16T08:00:00--2026-08-16T08:30:00]',
				'- [ ] Series #leisure',
				'      [clock::2026-08-16T09:10:00]',
				'- [ ] Write',
				'      [clock::2026-08-16T09:00:00]',
			],
			['#leisure <2h']
		)
		const [card] = noteGoalCards(leisure, at(10), NO_OTHER_NOTES)
		expect(card && runningTaskNames(card, leisure.tasks)).toEqual([
			'Game',
			'Series',
		])
	})
})
